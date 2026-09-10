import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from "typeorm";

export type UserDeletionStatus = "pending" | "processing" | "completed" | "cancelled";

@Entity("user_deletion_requests")
@Index("IDX_user_deletion_requests_status_scheduled", ["status", "scheduledFor"])
export class UserDeletionRequest {
  @PrimaryColumn()
  userId: string;

  @Column({ nullable: true })
  targetUserDisplayName?: string;

  @Column({ type: "enum", enum: ["pending", "processing", "completed", "cancelled"], default: "pending" })
  status: UserDeletionStatus;

  @Column({ default: true })
  wasEnabled: boolean;

  @Column()
  requestedBy: string;

  @Column({ nullable: true })
  requestedByDisplayName?: string;

  @CreateDateColumn({ type: "timestamptz" })
  requestedAt: Date;

  @Column({ type: "timestamptz" })
  scheduledFor: Date;

  @Column({ type: "timestamptz", nullable: true })
  processingStartedAt: Date | null;

  @Column({ type: "timestamptz", nullable: true })
  completedAt: Date | null;

  @Column({ type: "timestamptz", nullable: true })
  cancelledAt: Date | null;

  @Column({ default: 0 })
  attemptCount: number;

  @Column({ type: "text", nullable: true })
  lastError: string | null;
}
