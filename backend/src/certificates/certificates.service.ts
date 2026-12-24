import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { join } from "path";
import { randomInt } from "crypto";
// pdfkit's type declarations use `export =` (CommonJS), and this backend's
// tsconfig doesn't have esModuleInterop (see keycloak.guard.ts's JwksClient
// fix earlier this session for the same class of issue) — `import ... =
// require(...)` is the interop-safe way to bring in a CommonJS default
// export under those settings.
import PDFDocument = require("pdfkit");
import { Certificate } from "./certificate.entity";
import { CertificateApproval } from "./certificate-approval.entity";
import { CoursesService } from "../courses/courses.module";


// NDPP's 5-tier certification ladder (see course-meta.entity.ts's level
// enum) — only applied to real NDPP courses (code prefix "NDPP"); any other
// product line falls back to the generic "CERTIFICATE OF COMPLETION" title
// since this specific naming ladder is NDPP-branded, not a general scheme.
const NDPP_CERT_TITLE_BY_LEVEL: Record<string, string> = {
  "101": "NDPP FOUNDATION CERTIFICATE",
  "201": "NDPP CERTIFIED PRACTITIONER",
  "301": "NDPP CERTIFIED SPECIALIST",
  "401": "NDPP CERTIFIED PROFESSIONAL",
  "501": "NDPP CERTIFIED EXPERT / SOLUTION LEAD",
};

// Word printed on the round seal, per NDPP tier. Non-NDPP certificates
// use "COMPLETED" because the tier ladder is NDPP-specific.
const NDPP_SEAL_BY_LEVEL: Record<string, string> = {
  "101": "FOUNDATION",
  "201": "PRACTITIONER",
  "301": "SPECIALIST",
  "401": "PROFESSIONAL",
  "501": "EXPERT",
};

// PDFKit's built-in "Helvetica" is one of the 14 base PDF fonts and has no
// Thai glyphs at all — course titles and labels in Thai rendered as mojibake
// until this was embedded. IBM Plex Sans Thai is the same family the
// frontend already loads (see frontend/app/layout.tsx), copied into
// dist/assets by nest-cli.json's `assets` glob, and covers Latin glyphs too,
// so it's used for every string on the certificate rather than switching
// fonts per language.
const FONT_DIR = join(__dirname, "..", "assets", "fonts");
const THAI_REGULAR = join(FONT_DIR, "IBMPlexSansThai-Regular.ttf");
const THAI_BOLD = join(FONT_DIR, "IBMPlexSansThai-Bold.ttf");

export type CertificateStatus = "active" | "expiring" | "expired";
export type CertificateWithStatus = Certificate & { courseCode?: string; status: CertificateStatus };

// Days-remaining cutoff for "expiring" — matches the catalog's own
// due-soon convention, not a magic number invented just for this card.
const EXPIRING_SOON_DAYS = 30;

@Injectable()
export class CertificatesService {
  constructor(
    @InjectRepository(Certificate) private repo: Repository<Certificate>,
    @InjectRepository(CertificateApproval) private approvalRepo: Repository<CertificateApproval>,
    private courses: CoursesService
  ) {}

  private statusOf(expiresAt: Date): CertificateStatus {
    const daysLeft = (expiresAt.getTime() - Date.now()) / 86_400_000;
    if (daysLeft <= 0) return "expired";
    if (daysLeft <= EXPIRING_SOON_DAYS) return "expiring";
    return "active";
  }

  // Workflow 29 ขั้นตอน "สร้าง Verification Code" — 10 chars from an
  // unambiguous charset (no 0/O/1/I/L, so a human reading the printed
  // certificate aloud or retyping it can't confuse look-alike characters).
  // Collision-checked against the unique column rather than trusted blind —
  // astronomically unlikely at this scale, but the check is nearly free.
  private async generateVerificationCode(): Promise<string> {
    const charset = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    for (;;) {
      let code = "";
      for (let i = 0; i < 10; i++) code += charset[randomInt(charset.length)];
      if (!(await this.repo.findOneBy({ verificationCode: code }))) return code;
    }
  }

  async issue(userId: string, userDisplayName: string, courseId: string, courseTitle: string): Promise<Certificate> {
    const year = new Date().getFullYear();
    // Derived from the highest existing number rather than a row COUNT —
    // COUNT drifts out of sync with the real max the moment any row in the
    // sequence is deleted (happened once already, see git history), which
    // then collides with certificateNumber's unique constraint on reissue.
    const prefix = `NETKA-${year}-`;
    const last = await this.repo
      .createQueryBuilder("c")
      .where("c.certificateNumber LIKE :prefix", { prefix: `${prefix}%` })
      .orderBy("c.certificateNumber", "DESC")
      .getOne();
    const lastSeq = last ? parseInt(last.certificateNumber.slice(prefix.length), 10) : 0;
    const certificateNumber = `${prefix}${String(lastSeq + 1).padStart(5, "0")}`;
    const verificationCode = await this.generateVerificationCode();

    const issuedAt = new Date();
    const expiresAt = new Date(issuedAt);
    expiresAt.setFullYear(expiresAt.getFullYear() + 1);

    return this.repo.save(
      this.repo.create({ userId, userDisplayName, courseId, courseTitle, certificateNumber, verificationCode, expiresAt })
    );
  }

  // True when this (userId, courseId) already has either a real, non-revoked
  // Certificate OR an open ("pending") CertificateApproval row. Callers
  // (QuizService.submit()/correctAttempt(), PracticalService's
  // maybeIssueCertificate) use this in place of the old "does
  // findForUser() already contain this course" check, so a learner who
  // re-passes/gets re-corrected after already having a pending-or-issued
  // item doesn't get a second duplicate pending row queued up. issue()
  // itself still has no dedupe of its own (see its own comment) — this is
  // the caller-side guard, same division of responsibility as before.
  async hasPendingOrIssued(userId: string, courseId: string): Promise<boolean> {
    const [existingCert, existingApproval] = await Promise.all([
      this.repo.findOneBy({ userId, courseId, revoked: false }),
      this.approvalRepo.findOneBy({ userId, courseId, status: "pending" }),
    ]);
    return Boolean(existingCert || existingApproval);
  }

  // Confirmed engineering decision (2026-08-26): a learner passing no longer
  // issues a real certificate on the spot — it records that they're
  // eligible and waiting on admin approval instead (see
  // certificate-approval.entity.ts's header comment for why this is a
  // separate table). Safe to call repeatedly/racily: hasPendingOrIssued
  // should normally be checked by the caller first, but this re-checks
  // right before insert too so a duplicate pending row is never created
  // even under a rare double-submit.
  async recordPendingApproval(
    userId: string,
    userDisplayName: string,
    courseId: string,
    courseTitle: string
  ): Promise<CertificateApproval> {
    if (await this.hasPendingOrIssued(userId, courseId)) {
      const existingPending = await this.approvalRepo.findOneBy({ userId, courseId, status: "pending" });
      if (existingPending) return existingPending;
    }
    return this.approvalRepo.save(
      this.approvalRepo.create({ userId, userDisplayName, courseId, courseTitle, status: "pending" })
    );
  }

  // Admin-only queue for one employee's profile page (Roles("admin") is
  // enforced at the controller) — oldest-eligible-first so nobody's
  // certificate sits waiting longer than necessary unnoticed.
  listPendingApprovalsForUser(userId: string): Promise<CertificateApproval[]> {
    return this.approvalRepo.find({ where: { userId, status: "pending" }, order: { eligibleAt: "ASC" } });
  }

  listPendingApprovals(): Promise<CertificateApproval[]> {
    return this.approvalRepo.find({ where: { status: "pending" }, order: { eligibleAt: "ASC" } });
  }

  // The actual approval action — the ONLY place issue() is called from now.
  // Reuses issue() exactly as-is (cert numbering/verification code/PDF
  // generation are all untouched), then marks this approval row as
  // consumed. Does NOT fire a "certificate issued" notification (see this
  // module's own header comment for why — a real module-load cycle through
  // content/team, out of this change's scope to fully unwind). The learner
  // sees it show up for real on their own "My Certificates" list
  // (GET /certificates/mine) the next time they check.
  async approve(approvalId: string, adminUserId: string): Promise<Certificate> {
    const approval = await this.approvalRepo.findOneBy({ approvalId });
    if (!approval) throw new NotFoundException("ไม่พบรายการรออนุมัติใบประกาศนียบัตรนี้");
    if (approval.status !== "pending") {
      throw new BadRequestException("รายการนี้ไม่ได้อยู่ในสถานะรออนุมัติแล้ว");
    }
    const cert = await this.issue(approval.userId, approval.userDisplayName, approval.courseId, approval.courseTitle);
    approval.status = "approved";
    approval.approvedBy = adminUserId;
    approval.approvedAt = new Date();
    approval.certificateId = cert.certificateId;
    await this.approvalRepo.save(approval);
    return cert;
  }

  // Enriches each row with the real course code and a server-computed
  // status (see statusOf) instead of leaving that guesswork to the
  // frontend — courseCode comes from a single listAll() rather than one
  // Moodle lookup per certificate.
  async findForUser(userId: string): Promise<CertificateWithStatus[]> {
    // revoked:false — a revoked certificate (see revokeForCourseReset) is
    // never shown on the learner's own "My Certificates" list, and this is
    // also what QuizService's "already has a certificate for this course"
    // dedupe check reads (via this same method), so a revoked cert doesn't
    // block a fresh one from being issued once the learner actually passes
    // the course again.
    const [certs, allCourses] = await Promise.all([
      this.repo.find({ where: { userId, revoked: false }, order: { issuedAt: "DESC" } }),
      this.courses.listAll().catch(() => []),
    ]);
    const codeByCourseId = new Map<string, string>(allCourses.map((c: any): [string, string] => [c.courseId, c.code]));
    return certs.map((cert) => ({
      ...cert,
      courseCode: codeByCourseId.get(cert.courseId),
      status: this.statusOf(cert.expiresAt),
    }));
  }

  // True when this user has EVER been issued a certificate for the course —
  // revoked rows count (revokeForCourseReset only soft-flags them), which is
  // exactly what lets a round-2 learner be recognised as "completed this
  // course before" after a reset has wiped their lesson progress.
  async hasEverCertified(userId: string, courseId: string): Promise<boolean> {
    return (await this.repo.count({ where: { userId, courseId } })) > 0;
  }

  async findOne(certificateId: string): Promise<Certificate> {
    const cert = await this.repo.findOneBy({ certificateId });
    if (!cert) throw new NotFoundException("Certificate not found");
    return cert;
  }

  // Called from ContentService.resetChapterProgressAndLog — every reset
  // (admin or self-service) puts chapter progress and the enrollment itself
  // back to "in-progress", so a certificate that's still marked valid for
  // this (userId, courseId) would be lying about what the learner actually
  // has left in the system. Soft-revoke, not delete (see the entity's own
  // comment on revoked/revokedAt) — silently no-ops when there's nothing to
  // revoke, which is the common case (most resets happen before a
  // certificate was ever issued, e.g. a quiz-fail reset before passing).
  async revokeForCourseReset(userId: string, courseId: string): Promise<void> {
    await this.repo.update({ userId, courseId, revoked: false }, { revoked: true, revokedAt: new Date() });
    // A pending-but-not-yet-approved item is just as stale as an
    // already-issued certificate once progress for this course gets reset —
    // the learner no longer shows as having passed, so there's nothing left
    // for an admin to legitimately approve. Same soft-clear philosophy as
    // the Certificate row above (status flips to "revoked", row stays for
    // the audit trail) rather than a hard delete.
    await this.approvalRepo.update(
      { userId, courseId, status: "pending" },
      { status: "revoked" }
    );
  }

  // Public verification (Workflow 29) — deliberately returns only what's
  // already printed in plain sight on the physical/PDF certificate itself
  // (name, course, number, dates), nothing else about the user, so exposing
  // this without auth (see CertificatesController.verify's @Public()) adds
  // no new information disclosure beyond what holding the paper already does.
  async findByVerificationCode(code: string): Promise<Certificate> {
    const cert = await this.repo.findOneBy({ verificationCode: code.toUpperCase() });
    if (!cert) throw new NotFoundException("ไม่พบใบประกาศนียบัตรนี้ในระบบ — กรุณาตรวจสอบรหัสอีกครั้ง");
    return cert;
  }

  // Manual day/month/year formatting instead of toLocaleDateString — the
  // backend's node:20-alpine image ships with small-icu (en-US locale data
  // only), so a 'th-TH' locale call would silently fall back to en-US
  // anyway. Spelling it out here keeps the output identical regardless of
  // the image's ICU build.
  private formatDate(d: Date): string {
    const months = [
      "Jan", "Feb", "Mar", "Apr", "May", "Jun",
      "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ];
    return `${String(d.getDate()).padStart(2, "0")} ${months[d.getMonth()]} ${d.getFullYear()}`;
  }

  // Renders a landscape, single-page certificate matching the app's own
  // ink/amber palette. Regenerated on every download rather than stored as
  // a blob — deterministic from the saved fields, so there's nothing extra
  // to keep in sync. Looks the course up fresh (by the courseId already
  // saved on the certificate) rather than storing code/Thai title on
  // Certificate itself — those live on CourseMeta/Moodle already, and this
  // way every certificate (including ones issued before this existed) picks
  // them up automatically instead of needing a backfill migration.
  async generatePdf(cert: Certificate): Promise<PDFKit.PDFDocument> {
    const course = await this.courses.get(cert.courseId).catch(() => null);
    const displayCode = course?.code;
    const displayTitle = course?.title ?? cert.courseTitle;
    const displayTitleTh = course?.titleTh && course.titleTh !== displayTitle ? course.titleTh : undefined;

    const isNdpp = displayCode?.startsWith("NDPP");
    const certTitle = (isNdpp && course?.level && NDPP_CERT_TITLE_BY_LEVEL[course.level]) || "CERTIFICATE OF COMPLETION";

    const doc = new PDFDocument({ layout: "landscape", size: "A4", margin: 0 });
    doc.registerFont("Thai", THAI_REGULAR);
    doc.registerFont("ThaiBold", THAI_BOLD);
    const { width, height } = doc.page;
    const expiresAt = cert.expiresAt;

    // Layout follows the approved "Red template": every coordinate below is
    // in that template's own 1308 x 924 px space, scaled once to A4 landscape.
    const S = width / 1308;
    doc.scale(S);
    const W = 1308;
    const H = height / S;
    const CX = 816; // centre line of the text column to the right of the dark band
    const RED = "#E52630";
    const GRAY = "#6D6E70";
    const TEXT = "#1F1F1F";

    // Fits a single line into maxWidth by shrinking the font, then centres it.
    const centered = (
      text: string,
      y: number,
      font: "Thai" | "ThaiBold",
      maxSize: number,
      maxWidth: number,
      color: string,
      cx = CX
    ) => {
      let size = maxSize;
      doc.font(font).fontSize(size);
      while (size > 10 && doc.widthOfString(text) > maxWidth) {
        size -= 1;
        doc.fontSize(size);
      }
      const w = doc.widthOfString(text);
      doc.fillColor(color).text(text, cx - w / 2, y, { lineBreak: false });
      return size;
    };

    // Slanted text (the template's "Netka Academy" / "Software Specialist").
    const slanted = (text: string, x: number, y: number, size: number, color: string, right = false) => {
      doc.font("Thai").fontSize(size);
      const w = doc.widthOfString(text);
      doc.save();
      doc.translate(right ? x - w : x, y);
      doc.transform(1, 0, -0.2, 1, 0, 0);
      doc.fillColor(color).text(text, 0, 0, { lineBreak: false });
      doc.restore();
    };

    // --- background -------------------------------------------------------
    doc.rect(0, 0, W, H).fill("#F3F6EF");

    // --- left dark band with red diagonal stripes --------------------------
    const bandGrad = doc.linearGradient(0, 0, 0, H);
    bandGrad.stop(0, "#000000").stop(0.5, "#2a0303").stop(1, "#6b0a0c");
    doc.polygon([0, 0], [415, 0], [150, 598], [0, 470]).fill(bandGrad);

    doc.polygon([330, 0], [415, 0], [150, 598], [65, 598]).fill(RED);
    doc.fillOpacity(0.55).polygon([300, 0], [338, 0], [72, 598], [36, 598]).fill("#7A0E13");
    doc.fillOpacity(0.8).polygon([415, 0], [448, 0], [182, 598], [150, 598]).fill("#F6D9CD");
    doc.fillOpacity(1);

    const lowerGrad = doc.linearGradient(260, 480, 0, H);
    lowerGrad.stop(0, "#2a0303").stop(0.55, "#6b0a0c").stop(1, "#C8161D");
    doc.polygon([0, 470], [150, 598], [525, H], [0, H]).fill(lowerGrad);
    doc.fillOpacity(0.22).polygon([0, 470], [150, 598], [210, 660], [0, 530]).fill("#FFFFFF");
    doc.fillOpacity(1);

    // --- logo (same triangle-and-ring mark as the app's NetkaLogo) ----------
    doc.polygon([62, 40], [42, 76], [82, 76]).fill(RED);
    doc.circle(60, 66, 7).fill("#000000");
    doc.font("ThaiBold").fontSize(46).fillColor("#FFFFFF").text("netka", 92, 30, { lineBreak: false });
    doc.moveTo(44, 94).lineTo(188, 94).lineWidth(1.5).stroke("#FFFFFF");
    doc
      .font("ThaiBold")
      .fontSize(19)
      .fillColor("#FFFFFF")
      .text("CERTIFIED", 44, 102, { lineBreak: false, characterSpacing: 5 });
    slanted("Software Specialist", 44, 128, 18, "#FFFFFF");

    slanted("Netka Academy", 1263, 46, 26, TEXT, true);

    // --- title + course ----------------------------------------------------
    centered(certTitle, 112, "ThaiBold", 66, 773, TEXT);

    // Course title: up to two lines at 36px; the Thai title is added only when
    // the English one fits on a single line, so nothing runs into the ribbon.
    doc.font("Thai").fontSize(36).fillColor(GRAY);
    const titleBoxW = 820;
    const oneLineH = doc.currentLineHeight(true);
    const titleH = doc.heightOfString(displayTitle, { width: titleBoxW, align: "center" });
    doc.text(displayTitle, CX - titleBoxW / 2, 192, { width: titleBoxW, align: "center", height: oneLineH * 2 + 4, ellipsis: true });
    if (displayTitleTh && titleH <= oneLineH + 1) {
      doc.font("Thai").fontSize(26).fillColor(GRAY);
      doc.text(displayTitleTh, CX - titleBoxW / 2, 192 + oneLineH + 6, { width: titleBoxW, align: "center", height: 40, ellipsis: true });
    }

    // --- red ribbon ----------------------------------------------------------
    doc.polygon([543, 329], [562, 312], [1068, 312], [1087, 329], [1068, 346], [562, 346]).fill(RED);
    centered("This certificate is proudly presented to", 313, "ThaiBold", 22, 470, "#FFFFFF");

    // --- recipient -----------------------------------------------------------
    centered(cert.userDisplayName, 384, "ThaiBold", 58, 720, "#222222");

    centered("Has successfully passed the assessment for", 498, "Thai", 31, 800, "#7C7C7C");
    if (displayCode) centered(displayCode, 536, "ThaiBold", 31, 800, "#7C7C7C");

    // --- signature -----------------------------------------------------------
    doc.moveTo(660, 746).lineTo(975, 746).lineWidth(1.5).stroke("#222222");
    centered("Charnchai Jiamchoatpattanakul", 756, "Thai", 22, 330, TEXT, 817);
    centered("CEO", 784, "ThaiBold", 22, 330, TEXT, 817);

    // --- seal ------------------------------------------------------------------
    const sx = 1152;
    const sy = 733;
    const sealGrad = doc.linearGradient(sx - 110, sy - 110, sx + 110, sy + 110);
    sealGrad.stop(0, "#E52630").stop(1, "#A50F16");
    const lobes = 18;
    doc.moveTo(sx + 118, sy);
    for (let i = 1; i <= 360; i++) {
      const a = (i * 2 * Math.PI) / 360;
      const r = 112 + 6 * Math.cos(lobes * a);
      doc.lineTo(sx + r * Math.cos(a), sy + r * Math.sin(a));
    }
    doc.closePath().fill(sealGrad);
    doc.circle(sx, sy, 92).lineWidth(4).fillAndStroke("#404040", "#FFFFFF");

    const sealWord = (isNdpp && course?.level && NDPP_SEAL_BY_LEVEL[course.level]) || "COMPLETED";
    centered("CERTIFIED", sy - 42, "ThaiBold", 26, 140, "#FFFFFF", sx);
    centered(sealWord, sy - 14, "ThaiBold", 26, 140, "#FFFFFF", sx);
    for (let i = 0; i < 5; i++) {
      const cxs = sx - 44 + i * 22;
      const cys = sy + 38;
      const pts: [number, number][] = [];
      for (let k = 0; k < 10; k++) {
        const ang = -Math.PI / 2 + (k * Math.PI) / 5;
        const rr = k % 2 === 0 ? 9 : 3.6;
        pts.push([cxs + rr * Math.cos(ang), cys + rr * Math.sin(ang)]);
      }
      doc.polygon(...pts).fill("#FFFFFF");
    }

    // --- bottom-left details, on the dark band ---------------------------------
    const info = (label: string, value: string, y: number) => {
      doc.font("ThaiBold").fontSize(18).fillColor("#FFFFFF").text(label, 44, y, { lineBreak: false, continued: true });
      doc.font("Thai").text(value, { lineBreak: false });
    };
    info("Certificate No. : ", cert.certificateNumber, 828);
    info("Date : ", this.formatDate(cert.issuedAt), 855);
    info("Valid until : ", this.formatDate(expiresAt), 882);

    // Workflow 29 ขั้นตอน "สร้าง Verification Code" — printed with the URL a
    // verifier actually needs (FRONTEND_URL, same env var main.ts's CORS
    // origin already uses), not just the bare code, so this is checkable
    // without already knowing this deployment's address.
    const verifyUrl = `${process.env.FRONTEND_URL || "http://localhost:3000"}/verify/${cert.verificationCode}`;
    doc.font("Thai").fontSize(15).fillColor("#8A8A8A").text(`Verify at ${verifyUrl}`, 560, 892, { lineBreak: false });

    doc.end();
    return doc;
  }
}
