import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// Rule 10's real automatic escalation: a 3rd real "hide" moderation-log row
// against the same user inserts one of these automatically (see
// DiscussionModerationService.hideContent); severe violations let an admin
// create one directly with suspendedUntil left null (indefinite).
@Entity("discussion_user_suspensions")
export class DiscussionUserSuspension {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column()
  userId: string;

  @Column({ type: "timestamp", nullable: true })
  suspendedUntil?: Date;

  @Column({ type: "text" })
  reason: string;

  @Column()
  suspendedBy: string;

  @Column({ nullable: true })
  suspendedByDisplayName?: string;

  @CreateDateColumn()
  createdAt: Date;
}
