import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// The CERTIFICATE entity from the ER Diagram (see CLAUDE.md). A row here
// only ever exists once CertificatesService.issue() has actually run — as
// of 2026-08-26, that's ONLY from CertificatesService.approve() (an
// admin-only action). A learner passing a course's quiz (quiz/quiz.
// service.ts's submit()/correctAttempt()) or clearing their last required
// practical (practical/practical.module.ts's maybeIssueCertificate) no
// longer issues a row here directly — it records a pending
// CertificateApproval instead (see certificate-approval.entity.ts) and
// waits for an admin to approve it.
@Entity("certificates")
export class Certificate {
  @PrimaryGeneratedColumn("uuid")
  certificateId: string;

  @Column()
  userId: string;

  @Column()
  userDisplayName: string;

  @Column()
  courseId: string;

  @Column()
  courseTitle: string;

  // Human-readable, e.g. "NETKA-2026-00001" — what actually appears on the
  // printed certificate, distinct from the internal uuid.
  @Column({ unique: true })
  certificateNumber: string;

  // Workflow 29 (การออก Certificate) ขั้นตอน "สร้าง Verification Code" —
  // short, random, unambiguous-charset code (see CertificatesService.issue,
  // which always sets this explicitly on every new row) printed on the PDF
  // so a third party (not just the certificate holder) can verify
  // authenticity via the public GET /certificates/verify/:code endpoint,
  // without needing the internal certificateId uuid or any login. The raw-
  // SQL `default` below only exists so adding this NOT NULL+UNIQUE column to
  // an already-populated table doesn't fail on existing rows — the app never
  // relies on it (issue() always supplies its own code), so those handful of
  // pre-existing certificates simply end up with a less-pretty (but still
  // valid, unique) fallback code instead of a real backfill migration.
  @Column({ unique: true, default: () => "upper(substr(md5(random()::text), 1, 10))" })
  verificationCode: string;

  @CreateDateColumn()
  issuedAt: Date;

  // Fixed at issuance (issuedAt + 6 months) rather than computed fresh on
  // every render — if the validity period rule ever changes later, already-
  // issued certificates keep the expiry they were actually granted instead
  // of silently shifting.
  @Column({ type: "timestamp" })
  expiresAt: Date;

  // Set when an admin/self-service reset sends this learner's chapter
  // progress back to zero for the course this was issued for (see
  // ContentService.resetChapterProgressAndLog and
  // CertificatesService.revokeForCourseReset) — a learner who no longer
  // shows the course as "passed" shouldn't still hold a certificate that
  // verifies as valid. Deliberately a soft flag, not a hard delete: the row
  // (and its verificationCode) stays put so the public /verify/[code] page
  // can say "revoked" instead of "no such certificate", which would read as
  // a fake/mistyped code rather than a real one that was pulled back. Also
  // keeps the audit trail — certificateNumber sequencing (see
  // CertificatesService.issue) never reuses a revoked row's number.
  @Column({ default: false })
  revoked: boolean;

  @Column({ type: "timestamp", nullable: true })
  revokedAt: Date | null;
}
