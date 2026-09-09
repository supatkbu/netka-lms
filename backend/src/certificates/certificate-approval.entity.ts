import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

export type CertificateApprovalStatus = "pending" | "approved" | "revoked";

// Confirmed engineering decision (2026-08-26): certificate issuance is no
// longer automatic the instant a learner passes — it now requires an
// explicit admin approval step first (see CertificatesService.approve()).
//
// This is a SEPARATE table from Certificate rather than a `status` column
// added to Certificate itself, deliberately: Certificate.certificateNumber/
// verificationCode are NOT NULL + UNIQUE, and certificateNumber is only
// meaningful once actually issued (CertificatesService.issue() derives it
// from the highest existing number already in sequence — see that method's
// own comment on why a plain COUNT() there is unsafe). A "pending"
// Certificate row would need both of those columns made nullable and would
// consume/pollute the numbering sequence's assumptions for no benefit.
//
// Keeping pending items in their own table instead means
// CertificatesService.issue() and every existing consumer of the
// Certificate entity (findForUser/"my certificates", the for-user preview,
// the PDF download route, the public /verify/:code page, the Executive
// Dashboard's certificates-issued KPI) needed ZERO changes: a real
// Certificate row now simply never exists until an admin approves, so "not
// visible/downloadable until approved" was already true for free, with no
// new status filtering required anywhere those are read.
@Entity("certificate_approvals")
export class CertificateApproval {
  @PrimaryGeneratedColumn("uuid")
  approvalId: string;

  @Column()
  userId: string;

  @Column()
  userDisplayName: string;

  @Column()
  courseId: string;

  @Column()
  courseTitle: string;

  // When the learner actually became eligible (quiz passed / final required
  // practical approved) — distinct from the eventual Certificate row's own
  // issuedAt, which is stamped fresh at approval time instead.
  @CreateDateColumn()
  eligibleAt: Date;

  @Column({ type: "enum", enum: ["pending", "approved", "revoked"], default: "pending" })
  status: CertificateApprovalStatus;

  @Column({ nullable: true })
  approvedBy?: string;

  @Column({ type: "timestamp", nullable: true })
  approvedAt?: Date | null;

  // Set once approved — the real Certificate row this approval produced via
  // the existing, unmodified CertificatesService.issue() path.
  @Column({ nullable: true })
  certificateId?: string;
}
