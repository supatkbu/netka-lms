import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// Append-only audit trail for admin edits to a user's org/HR attributes
// (department, position, manager, mentor, role tier) — modeled directly on
// discussion/discussion-moderation-log.entity.ts (this app's existing audit
// precedent): one row per field changed, never mutated, oldValue/newValue
// captured as plain strings since the fields involved (department enum,
// free-text position, userId, role name) are all naturally string-shaped.
@Entity("org_audit_logs")
export class OrgAuditLog {
  @PrimaryGeneratedColumn("uuid")
  logId: string;

  @Column()
  targetUserId: string;

  @Column({ nullable: true })
  targetUserDisplayName?: string;

  @Column({ type: "enum", enum: ["department", "position", "managerId", "mentorId", "role", "accountStatus"] })
  field: "department" | "position" | "managerId" | "mentorId" | "role" | "accountStatus";

  @Column({ nullable: true })
  oldValue?: string;

  @Column({ nullable: true })
  newValue?: string;

  @Column()
  changedBy: string;

  @Column({ nullable: true })
  changedByDisplayName?: string;

  @CreateDateColumn()
  createdAt: Date;
}
