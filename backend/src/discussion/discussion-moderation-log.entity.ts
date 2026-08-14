import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// Append-only audit trail — modeled directly on
// content/learning-reset-log.entity.ts (this app's one real audit-log
// precedent): closed reason/action enum, @CreateDateColumn, never mutated.
// A user's live "strike count" (rule 10) is COUNT(*) of rows here with
// targetType="user" and action="hide" — no separate counter column.
@Entity("discussion_moderation_logs")
export class DiscussionModerationLog {
  @PrimaryGeneratedColumn("uuid")
  logId: string;

  @Column({ type: "enum", enum: ["topic", "reply", "user"] })
  targetType: "topic" | "reply" | "user";

  @Column({ nullable: true })
  topicId?: string;

  @Column({ nullable: true })
  replyId?: string;

  @Column({ nullable: true })
  targetUserId?: string;

  @Column({
    type: "enum",
    enum: ["hide", "restore", "edit", "suspend_user", "reopen", "close", "delete_attachment", "redact"],
  })
  action: "hide" | "restore" | "edit" | "suspend_user" | "reopen" | "close" | "delete_attachment" | "redact";

  // Required — same forced-real-explanation precedent as
  // team/enrollment-request.entity.ts's rejectReason.
  @Column({ type: "text" })
  reason: string;

  @Column()
  actedBy: string;

  @Column({ nullable: true })
  actedByDisplayName?: string;

  @CreateDateColumn()
  createdAt: Date;
}
