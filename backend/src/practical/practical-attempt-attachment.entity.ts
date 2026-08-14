import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// ไฟล์แนบของ 1 submission — same storage convention as DiscussionAttachment
// (MinioStorageClient, storageKey = `${attemptId}/${uuid}-${originalname}`),
// kept as its own entity rather than reusing DiscussionAttachment since the
// two have unrelated parents and lifecycle (a practical attempt is never a
// forum post).
@Entity("practical_attempt_attachments")
export class PracticalAttemptAttachment {
  @PrimaryGeneratedColumn("uuid")
  attachmentId: string;

  @Column()
  attemptId: string;

  @Column()
  storageKey: string;

  @Column()
  fileName: string;

  @Column({ nullable: true })
  mimeType?: string;

  @Column({ nullable: true })
  fileSizeBytes?: number;

  @Column()
  uploadedBy: string;

  @CreateDateColumn()
  createdAt: Date;
}
