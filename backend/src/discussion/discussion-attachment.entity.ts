import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

export type DiscussionAttachmentType = "screenshot" | "log" | "config" | "diagram" | "repro_steps_doc" | "video" | "other";

// Deliberately its own entity, not a reuse of ContentFile — ContentFile is
// tightly coupled to lesson-authoring fields (isMandatory/level/product
// etc.) that make no sense for a forum attachment. Storage mechanism is
// identical though: MinioStorageClient, storageKey = `${parentId}/${uuid}-
// ${originalname}`, same convention as ContentService.upload().
@Entity("discussion_attachments")
export class DiscussionAttachment {
  @PrimaryGeneratedColumn("uuid")
  attachmentId: string;

  // Exactly one of these two is set — enforced in the service, not the DB
  // (no CHECK constraint support needed for this app's scale).
  @Column({ nullable: true })
  topicId?: string;

  @Column({ nullable: true })
  replyId?: string;

  @Column()
  storageKey: string;

  @Column()
  fileName: string;

  @Column({ nullable: true })
  mimeType?: string;

  @Column({ nullable: true })
  fileSizeBytes?: number;

  @Column({ type: "enum", enum: ["screenshot", "log", "config", "diagram", "repro_steps_doc", "video", "other"], default: "other" })
  attachmentType: DiscussionAttachmentType;

  @Column()
  uploadedBy: string;

  @Column({ nullable: true })
  uploadedByDisplayName?: string;

  // Rule 4 — set when the filename itself matches a sensitive-looking
  // pattern (e.g. "password", "private-key"); does not block upload on its
  // own (no OCR/DLP exists to inspect file contents), just surfaces a real
  // warning flag in the UI.
  @Column({ default: false })
  flaggedForSensitiveInfo: boolean;

  @CreateDateColumn()
  createdAt: Date;
}
