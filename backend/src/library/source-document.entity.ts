import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";
import { ContentLanguage } from "../content/content-file.entity";

// Real categories observed across the actual document set (see the
// existing curated NDPP/NLG/NSDX folders under D:\LMS\lesson:
// 01_Manuals, 02_Slides/Methodology, 03_CertifiedTraining/Troubleshooting,
// 04_Exams/Datasheet/API, 05_Prerequisites/UAT, 06_SaaS/LegalReference) —
// not invented ahead of the data.
export type DocumentCategory =
  | "Manual"
  | "InstallationGuide"
  | "ReleaseNote"
  | "Slide"
  | "Datasheet"
  | "Troubleshooting"
  | "Certification"
  | "Exam"
  | "UAT"
  | "LegalReference"
  | "API"
  | "Methodology"
  | "SaaS"
  | "Prerequisite"
  | "Other";

// "cataloged" = row exists, file still only lives on the host filesystem
// (sourcePath). "uploaded" = pulled into MinIO for real (storageKey set),
// same storage layer ContentFile already uses. "archived" = superseded/no
// longer relevant but kept for traceability.
export type SourceDocumentStatus = "cataloged" | "uploaded" | "archived";

// The raw-material library — one row per source file under D:\LMS\lesson
// (manuals, slides, release notes, ...), separate from ContentFile (which
// is content already placed into a real published lesson). This is the
// catalog course authors browse to find material before/while building a
// course; CourseSourceLink records which of these fed which actual
// Chapter/Lesson/ContentFile once authoring happens.
@Entity("source_documents")
export class SourceDocument {
  @PrimaryGeneratedColumn("uuid")
  sourceDocumentId: string;

  // No FK constraint — same convention as every other userId/tag string in
  // this codebase (see CourseMeta.tag, ContentFile.product) since Product
  // rows are managed by the same admin flow, not a separate directory.
  @Column()
  productId: string;

  @Column({
    type: "enum",
    enum: [
      "Manual", "InstallationGuide", "ReleaseNote", "Slide", "Datasheet",
      "Troubleshooting", "Certification", "Exam", "UAT", "LegalReference",
      "API", "Methodology", "SaaS", "Prerequisite", "Other",
    ],
  })
  category: DocumentCategory;

  @Column()
  title: string;

  @Column()
  fileName: string;

  // Extracted from the filename where the naming convention makes it
  // unambiguous (e.g. "NLG_Manual_v2.6.0.pdf" -> "2.6.0") — left blank
  // rather than guessed when it isn't.
  @Column({ nullable: true })
  version?: string;

  @Column({ type: "enum", enum: ["TH", "EN", "TH+EN"], default: "EN" })
  language: ContentLanguage;

  @Column({ nullable: true })
  fileType?: string; // pdf/docx/pptx/xlsx, from the file extension

  @Column({ nullable: true })
  fileSizeBytes?: number;

  // Pre-migration reference — relative path under D:\LMS\lesson while the
  // file still lives on the host filesystem, not yet in MinIO. Exactly one
  // of sourcePath/storageKey is meaningful depending on `status`, same
  // "one of two storage references" convention as ContentFile's
  // storageKey/externalLink pair.
  @Column({ nullable: true })
  sourcePath?: string;

  @Column({ nullable: true })
  storageKey?: string;

  @Column({ type: "enum", enum: ["cataloged", "uploaded", "archived"], default: "cataloged" })
  status: SourceDocumentStatus;

  // Many products have several superseded manual versions sitting side by
  // side (e.g. NLG_Manual_v2.4.0.pdf ... v2.6.0.pdf) — this flag is what
  // lets a course author filter straight to the current one instead of
  // re-discovering the version history by filename every time.
  @Column({ default: true })
  isLatestVersion: boolean;

  @Column({ nullable: true })
  supersededBySourceDocumentId?: string;

  // Real, repeated finding from the existing course-authoring notes (e.g.
  // NDPP_การสร้างรายวิชา_Netka_Academy.md: "ห้ามใช้ไฟล์ Pretest/Postest .xlsx
  // เดิมตรงๆ เพราะมีชื่อ-อีเมลพนักงานจริงปนอยู่", "ลบ URL/API key จริงออกก่อน")
  // — flags a source file that needs redaction before reuse in a real
  // course, so that warning survives as data instead of living only in a
  // markdown note someone has to remember to re-read.
  @Column({ default: false })
  containsSensitiveData: boolean;

  @Column({ type: "text", nullable: true })
  sensitiveDataNote?: string;

  @Column({ nullable: true })
  addedBy?: string;

  @CreateDateColumn()
  createdAt: Date;
}
