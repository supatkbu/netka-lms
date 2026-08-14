import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// Rule 9 — every edit to a topic/reply writes one of these rows alongside
// the update, so "no deleting conversation history without reason" has a
// real trail behind it. previousSnapshot is a genuine jsonb use (unlike
// DiscussionTopic's own fixed 6-part schema): which subset of fields
// changed is different on every edit, so a variable shape is the honest
// modeling choice here.
@Entity("discussion_edit_histories")
export class DiscussionEditHistory {
  @PrimaryGeneratedColumn("uuid")
  historyId: string;

  @Column({ nullable: true })
  topicId?: string;

  @Column({ nullable: true })
  replyId?: string;

  @Column()
  editedBy: string;

  @Column({ nullable: true })
  editedByDisplayName?: string;

  @Column({ type: "jsonb" })
  previousSnapshot: Record<string, any>;

  @CreateDateColumn()
  editedAt: Date;
}
