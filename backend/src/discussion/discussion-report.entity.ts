import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

export type DiscussionReportReason =
  | "off_topic"
  | "personal_data_leak"
  | "secret_leak"
  | "harassment"
  | "spam"
  | "duplicate"
  | "other";

@Entity("discussion_reports")
export class DiscussionReport {
  @PrimaryGeneratedColumn("uuid")
  reportId: string;

  @Column({ nullable: true })
  topicId?: string;

  @Column({ nullable: true })
  replyId?: string;

  @Column()
  reportedBy: string;

  @Column({ nullable: true })
  reportedByDisplayName?: string;

  @Column({
    type: "enum",
    enum: ["off_topic", "personal_data_leak", "secret_leak", "harassment", "spam", "duplicate", "other"],
  })
  reason: DiscussionReportReason;

  @Column({ type: "text", nullable: true })
  details?: string;

  @Column({ type: "enum", enum: ["open", "actioned", "dismissed"], default: "open" })
  status: "open" | "actioned" | "dismissed";

  @Column({ nullable: true })
  resolvedBy?: string;

  @Column({ nullable: true })
  resolvedByDisplayName?: string;

  @Column({ type: "timestamp", nullable: true })
  resolvedAt?: Date;

  @Column({ type: "text", nullable: true })
  resolutionNote?: string;

  @CreateDateColumn()
  createdAt: Date;
}
