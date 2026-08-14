import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// One row per uploaded version of a ContentFile — the file's full edit
// history (Workflow 14). ContentFile itself always mirrors whichever row
// here has isCurrent=true, so existing readers of ContentFile (download
// endpoint, lesson player, course file lists) keep working unchanged; this
// table only adds the version/review/history layer on top.
export type ContentFileReviewStatus = "pending" | "passed" | "needs_minor_fix" | "needs_fix" | "rejected";

@Entity("content_file_versions")
export class ContentFileVersion {
  @PrimaryGeneratedColumn("uuid")
  versionId: string;

  @Column()
  contentFileId: string;

  @Column()
  versionNumber: string;

  @Column({ type: "text", nullable: true })
  changeSummary?: string;

  @Column()
  fileName: string;

  @Column()
  storageKey: string;

  @Column({ nullable: true })
  fileSizeBytes?: number;

  @Column({ nullable: true })
  mimeType?: string;

  @Column({ default: false })
  isCurrent: boolean;

  @Column({ type: "timestamp", nullable: true })
  supersededAt?: Date;

  @Column({
    type: "enum",
    enum: ["pending", "passed", "needs_minor_fix", "needs_fix", "rejected"],
    default: "pending",
  })
  reviewStatus: ContentFileReviewStatus;

  @Column({ type: "text", nullable: true })
  reviewComment?: string;

  @Column({ nullable: true })
  reviewedBy?: string;

  @Column({ type: "timestamp", nullable: true })
  reviewedAt?: Date;

  @Column({ nullable: true })
  uploadedBy?: string;

  @CreateDateColumn()
  createdAt: Date;
}
