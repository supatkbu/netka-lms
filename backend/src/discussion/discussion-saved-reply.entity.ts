import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from "typeorm";

// Backs the header's "คำตอบที่บันทึกไว้" button.
@Entity("discussion_saved_replies")
@Index(["userId", "replyId"], { unique: true })
export class DiscussionSavedReply {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column()
  userId: string;

  @Column()
  replyId: string;

  @CreateDateColumn()
  createdAt: Date;
}
