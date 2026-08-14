import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// Append-only audit trail for the admin "view as employee" feature
// (frontend/lib/useEffectiveUserId.ts + components/ui/EmployeePreviewBanner.tsx).
// Separate table from OrgAuditLog on purpose — that one records field CHANGES
// (oldValue -> newValue on a person's org/HR attributes); this one records an
// ACCESS event (admin X started viewing employee Y's data at time T). Logged
// once per employee switch (see useEffectiveUserId.ts), not once per API call
// made while previewing — the meaningful audit event is "who did an admin
// look at and when", not every GET request during that session.
@Entity("impersonation_audit_logs")
export class ImpersonationAuditLog {
  @PrimaryGeneratedColumn("uuid")
  logId: string;

  @Column()
  adminUserId: string;

  @Column({ nullable: true })
  adminDisplayName?: string;

  @Column()
  targetUserId: string;

  @Column({ nullable: true })
  targetDisplayName?: string;

  // Which page the admin was on when the switch happened (e.g. "/dashboard",
  // "/certificates") — best-effort context, not a full request log.
  @Column({ nullable: true })
  route?: string;

  @CreateDateColumn()
  createdAt: Date;
}
