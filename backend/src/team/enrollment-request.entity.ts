import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

export type EnrollmentRequestStatus = "pending" | "approved" | "rejected";

// Real self-enroll-needs-approval workflow for a manager's "รออนุมัติ" queue.
// Separate from the existing instant self-enroll (courses/[id]/page.tsx's
// handleEnroll, still real and unchanged) — this is an additional path an
// employee can take when they want their manager to sign off first. Only
// becomes a real Enrollment row once approved (see TeamService.approve).
@Entity("enrollment_requests")
export class EnrollmentRequest {
  @PrimaryGeneratedColumn("uuid")
  requestId: string;

  @Column()
  userId: string;

  @Column({ nullable: true })
  userDisplayName?: string;

  @Column()
  courseId: string;

  // Resolved from the requester's TeamMembership at request time — not
  // re-resolved later, so a manager change doesn't retroactively move an
  // already-submitted request.
  @Column()
  managerId: string;

  // Real, requester-supplied text — not an AI/system-generated field.
  @Column({ type: "text", nullable: true })
  reason?: string;

  @Column({ type: "enum", enum: ["pending", "approved", "rejected"], default: "pending" })
  status: EnrollmentRequestStatus;

  // Required on reject (see TeamService.reject) — forces the manager to
  // leave the employee an actual reason, not a silent no.
  @Column({ type: "text", nullable: true })
  rejectReason?: string;

  @CreateDateColumn()
  requestedAt: Date;

  @Column({ type: "timestamp", nullable: true })
  decidedAt?: Date;
}
