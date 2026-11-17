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

const INK = "#14213D";
const AMBER = "#C88A00";
const MUTED = "#6B7280";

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
    expiresAt.setMonth(expiresAt.getMonth() + 6);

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
    // Longer tier titles ("NDPP CERTIFIED EXPERT / SOLUTION LEAD") need a
    // smaller size than the short original to keep a comfortable margin at
    // this page width — same 28pt only fits titles up to ~28 characters.
    const certTitleFontSize = certTitle.length > 28 ? 22 : 28;

    const doc = new PDFDocument({ layout: "landscape", size: "A4", margin: 0 });
    doc.registerFont("Thai", THAI_REGULAR);
    doc.registerFont("ThaiBold", THAI_BOLD);
    const { width, height } = doc.page;
    const expiresAt = cert.expiresAt;

    doc.rect(0, 0, width, height).fill(INK);

    // Double-rule frame — a plain single stroke read as a placeholder box;
    // an outer thin line + inset thicker line is what makes it read as an
    // actual certificate border.
    const outerMargin = 24;
    doc.rect(outerMargin, outerMargin, width - outerMargin * 2, height - outerMargin * 2).lineWidth(1).stroke(AMBER);
    const innerMargin = 32;
    doc.rect(innerMargin, innerMargin, width - innerMargin * 2, height - innerMargin * 2).lineWidth(2).stroke(AMBER);

    // Brand mark: the same faceted-triangle + circle icon used in the app's
    // topbar (frontend/components/ui/NetkaLogo.tsx), redrawn here in
    // PDFKit's vector primitives since that component is React/SVG-only.
    // The circle is filled with the page's own ink color rather than white
    // to "cut" the hole against this dark background. Stacked above the
    // "NETKA ACADEMY" wordmark (rather than beside it) so the two never
    // overlap regardless of text width.
    const markCx = width / 2;
    const markTop = 46;
    doc
      .polygon([markCx, markTop], [markCx - 13, markTop + 22], [markCx + 13, markTop + 22])
      .fill(AMBER);
    doc.circle(markCx - 4.5, markTop + 15, 4.5).fill(INK);

    doc
      .fillColor(AMBER)
      .fontSize(13)
      .font("ThaiBold")
      .text("NETKA ACADEMY", 0, markTop + 32, { align: "center", characterSpacing: 1.5 });

    doc
      .fillColor("#fff")
      .fontSize(certTitleFontSize)
      .font("ThaiBold")
      .text(certTitle, 0, 118, { align: "center" });

    // Small centered divider between the title and the recipient block —
    // separates the two visually without another full rule across the page.
    doc
      .moveTo(width / 2 - 60, 160)
      .lineTo(width / 2 + 60, 160)
      .lineWidth(1)
      .stroke(AMBER);

    doc
      .fillColor("#B8C0D4")
      .fontSize(12)
      .font("Thai")
      .text("This certifies that", 0, 178, { align: "center" });

    doc
      .fillColor(AMBER)
      .fontSize(26)
      .font("ThaiBold")
      .text(cert.userDisplayName, 0, 206, { align: "center" });

    doc
      .fillColor("#B8C0D4")
      .fontSize(12)
      .font("Thai")
      .text("has successfully passed the assessment for", 0, 256, { align: "center" });

    if (displayCode) {
      doc
        .fillColor(AMBER)
        .fontSize(11)
        .font("ThaiBold")
        .text(displayCode, 0, 282, { align: "center", characterSpacing: 1 });
    }

    doc
      .fillColor("#fff")
      .fontSize(18)
      .font("ThaiBold")
      .text(displayTitle, 60, 304, { align: "center", width: width - 120 });

    if (displayTitleTh) {
      doc
        .fillColor("#B8C0D4")
        .fontSize(13)
        .font("Thai")
        .text(displayTitleTh, 60, 334, { align: "center", width: width - 120 });
    }

    // Two-column date block (Date Passed / Valid Until) — the two dates the
    // user specifically asked to see on the certificate, not just buried in
    // the API response.
    const colWidth = 200;
    const leftColX = width / 2 - colWidth - 20;
    const rightColX = width / 2 + 20;
    const dateY = height - 130;

    doc.moveTo(width / 2, dateY - 6).lineTo(width / 2, dateY + 46).lineWidth(1).stroke("#3A4668");

    doc
      .fillColor("#8792AC")
      .fontSize(9.5)
      .font("ThaiBold")
      .text("วันที่ผ่านการทดสอบ / DATE PASSED", leftColX, dateY, { width: colWidth, align: "center" });
    doc
      .fillColor("#fff")
      .fontSize(14)
      .font("ThaiBold")
      .text(this.formatDate(cert.issuedAt), leftColX, dateY + 16, { width: colWidth, align: "center" });

    doc
      .fillColor("#8792AC")
      .fontSize(9.5)
      .font("ThaiBold")
      .text("ใช้ได้ถึง / VALID UNTIL", rightColX, dateY, { width: colWidth, align: "center" });
    doc
      .fillColor(AMBER)
      .fontSize(14)
      .font("ThaiBold")
      .text(this.formatDate(expiresAt), rightColX, dateY + 16, { width: colWidth, align: "center" });

    doc
      .fillColor("#B8C0D4")
      .fontSize(10)
      .font("Thai")
      .text(`Certificate No. ${cert.certificateNumber}`, 0, height - 62, { align: "center" });

    // Workflow 29 ขั้นตอน "สร้าง Verification Code" — printed with the URL a
    // verifier actually needs (FRONTEND_URL, same env var main.ts's CORS
    // origin already uses), not just the bare code, so this is checkable
    // without already knowing this deployment's address.
    const verifyUrl = `${process.env.FRONTEND_URL || "http://localhost:3000"}/verify/${cert.verificationCode}`;
    doc
      .fillColor("#8792AC")
      .fontSize(9)
      .font("Thai")
      .text(`Verify at ${verifyUrl}`, 0, height - 44, { align: "center" });

    doc.end();
    return doc;
  }
}
