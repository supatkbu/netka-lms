import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from "typeorm";

export type ContentType = "Video" | "Document" | "Slide" | "Lab" | "H5P";
export type ContentLanguage = "TH" | "EN" | "TH+EN";
// Workflow 13 (การอัปโหลดเอกสาร) — ประเภทย่อยของเอกสาร ใช้เมื่อ contentType
// เป็น "Document" (หรือ "Slide" สำหรับ Course Slide) เป็น field แยกจาก
// contentType เดิมโดยตั้งใจ (contentType คือ "ชนิดสื่อ" ที่มีมาก่อน — Video/
// Document/Slide/Lab/H5P — ส่วนนี้คือ "หมวดเอกสาร" ซึ่งเป็นรายละเอียดที่ลึก
// กว่า) nullable เพราะไฟล์เก่าทั้งหมดที่มีอยู่แล้วไม่เคยมีค่านี้
export type DocumentType =
  | "Manual"
  | "Guide"
  | "Worksheet"
  | "Reference"
  | "Policy"
  | "Installation Guide"
  | "Lab Document"
  | "Course Slide";
// No fake "Processing" state — this backend has no real transcoding
// pipeline, so a file is either stored successfully ("ready"), flagged by
// an admin for a second look ("need_review", set manually, mirrors
// CourseMeta's status workflow), or failed to store ("error").
export type ContentStatus = "ready" | "need_review" | "error";

// Real blocker (2026-09-25, NDPP courseId 115 "NDPP2000 Workshop"): before
// this, `published` was the ONLY access-control axis on a ContentFile —
// once published, EVERY enrolled learner saw it, full stop. That's wrong
// for Facilitator Guide material (debrief notes/model answers explicitly
// marked "ไม่ใช่คำตอบสำเร็จรูปให้แจกผู้เรียน" — not meant to be handed to
// learners): publishing it under the old model would hand grading keys to
// every enrolled employee. `visibility` is a second, independent gate:
// "learner" (default) behaves exactly like every row before this column
// existed; "facilitator_only" additionally hides the row from ordinary
// enrolled learners regardless of `published`/`isFreePreview` — see
// ContentController.assertContentAccess.
//
// Who else can see "facilitator_only" content, decided here (2026-09-25):
// admin ONLY, not manager. This project's "manager" role means "has real
// direct reports via TeamMembership" (see team-membership.entity.ts) — a
// completely different population from "is running this NDPP workshop as
// a facilitator." Granting facilitator_only visibility to every manager
// would over-expose grading keys to managers with no connection to the
// course; there is also no dedicated "facilitator"/"trainer" Keycloak role
// today (see auth/roles.guard.ts's real role set). Admin-only reuses the
// exact bypass this module already grants for `published` (same guard,
// same precedent), rather than inventing a new role or a per-file ACL
// this system has nowhere else to manage. Human sanity-check flagged in
// this change's PR/report before shipping — revisit if a real "who
// actually facilitates this workshop" identity gets modeled later.
export type ContentVisibility = "learner" | "facilitator_only";

// Video only — Document/Slide legitimately allow multiple rows per lesson
// (e.g. Manual + Guide via documentType). See
// migrations/add_unique_video_per_lesson.sql for why this exists (a real
// concurrent-dispatch race during NDPP video production, 2026-08-12).
@Index("UQ_content_files_video_per_lesson", ["lessonId"], {
  unique: true,
  where: `"contentType" = 'Video'`,
})
@Entity("content_files")
export class ContentFile {
  @PrimaryGeneratedColumn("uuid")
  contentFileId: string;

  @Column()
  lessonId: string;

  @Column()
  fileName: string;

  @Column({ type: "enum", enum: ["Video", "Document", "Slide", "Lab", "H5P"] })
  contentType: ContentType;

  @Column({
    type: "enum",
    enum: ["Manual", "Guide", "Worksheet", "Reference", "Policy", "Installation Guide", "Lab Document", "Course Slide"],
    nullable: true,
  })
  documentType?: DocumentType;

  @Column({ type: "enum", enum: ["TH", "EN", "TH+EN"], default: "TH" })
  language: ContentLanguage;

  // ---- Content details (Section 3) ----
  @Column()
  title: string;

  @Column({ nullable: true })
  description?: string;

  // Admin-entered character count of a Document/Slide file's actual reading
  // material (there's no text-extraction pipeline here to derive this from
  // the uploaded PDF/DOCX automatically) — used only to compute the reading
  // countdown timer in the learner-facing document popup (see
  // learning/[id]/page.tsx's READING_CHARS_PER_MINUTE). Irrelevant for
  // Video/Lab/H5P, so left unset there.
  @Column({ nullable: true })
  characterCount?: number;

  @Column({ nullable: true })
  product?: string;

  @Column({ nullable: true })
  category?: string;

  @Column({ type: "enum", enum: ["101", "201", "301", "401", "501"], nullable: true })
  level?: "101" | "201" | "301" | "401" | "501";

  @Column({ type: "simple-array", nullable: true })
  targetAudience?: string[];

  @Column({ type: "simple-array", nullable: true })
  tags?: string[];

  @Column({ default: "v1.0" })
  version: string;

  // Raw Keycloak user ids — no user directory exists, same limitation
  // already accepted for CourseMeta's ownerUserId/reviewerUserId.
  @Column({ nullable: true })
  ownerUserId?: string;

  @Column({ nullable: true })
  reviewerUserId?: string;

  @Column({ type: "date", nullable: true })
  contentExpiresAt?: string;

  // ---- Storage (Section 2) — exactly one of storageKey or externalLink
  // is set, depending on whether the admin uploaded a file or attached a
  // link instead. ----
  @Column({ nullable: true })
  storageKey?: string;

  @Column({ nullable: true })
  fileSizeBytes?: number;

  @Column({ nullable: true })
  mimeType?: string;

  @Column({ nullable: true })
  externalLink?: string;

  @Column({ type: "enum", enum: ["ready", "need_review", "error"], default: "ready" })
  status: ContentStatus;

  // ---- Video-specific metadata (Workflow 12: การอัปโหลดวิดีโอ) — only ever
  // set when contentType is "Video"; nullable so every Document/Slide/Lab/H5P
  // row (and every Video uploaded before this existed) is unaffected.
  // Duration/resolution are read off the browser's own <video> element at
  // upload time (real, ffprobe-less extraction of the actual file the admin
  // picked) — not admin-typed guesses and not a fake transcoding pipeline.
  @Column({ nullable: true })
  videoDurationSeconds?: number;

  @Column({ nullable: true })
  videoResolution?: string; // e.g. "1920x1080"

  // Thumbnail/subtitle are separate small files stored the same way as the
  // main file (own storageKey under the same lessonId prefix) — no derived-
  // from-video thumbnail generation exists here (that would need real
  // transcoding), so the admin supplies (or, for the thumbnail, captures
  // client-side from the video's own current frame) the image directly.
  @Column({ nullable: true })
  thumbnailStorageKey?: string;

  @Column({ nullable: true })
  thumbnailMimeType?: string;

  @Column({ nullable: true })
  subtitleStorageKey?: string;

  @Column({ nullable: true })
  subtitleFileName?: string;

  // ---- Display/learning settings (Section 4) — kept only the ones an
  // actual learner-facing page reads: requireSequential (learning/[id]
  // page's chapter-lock check), isFreePreview (assertContentAccess's
  // enrollment bypass), requireReadAcknowledgment (ContentAcknowledgment
  // flow below), and published (admin visibility toggle). The other six
  // that used to live here (isMandatory, minWatchPercent, allowDownload,
  // showInCatalog, allowComments, requireQuizAfter) were write-only —
  // captured on upload but never read back anywhere — so removed rather
  // than kept as decorative admin-form fields.
  @Column({ default: false })
  requireSequential: boolean;

  @Column({ default: false })
  isFreePreview: boolean;

  // Workflow 13 ข้อ 8 "กำหนดให้กดยืนยันว่าอ่านแล้วหรือไม่" — default false
  // ไม่กระทบไฟล์เดิมที่มีอยู่แล้ว (ไม่บังคับย้อนหลัง) ดูการกดยืนยันจริงที่
  // ContentAcknowledgment ด้านล่าง
  @Column({ default: false })
  requireReadAcknowledgment: boolean;

  // Workflow 13 ข้อ 11 "Publish เอกสาร" — default true เพราะไฟล์เดิมทุกไฟล์
  // ที่เคยอัปโหลดไปแล้วถือว่าเผยแพร่อยู่แล้วในทางปฏิบัติ (ผู้เรียนเห็นได้
  // ทันทีที่อัปโหลดมาตลอด) ตั้ง false ได้เฉพาะไฟล์ใหม่ที่แอดมินเลือกเอง
  @Column({ default: true })
  published: boolean;

  // See ContentVisibility's comment above for the full reasoning (why
  // admin-only, why not a new "facilitator" role). Default "learner" so
  // every row that existed before this column was added — every file ever
  // uploaded so far — behaves identically to today: nothing already live
  // is retroactively hidden from anyone by this migration.
  @Column({ type: "enum", enum: ["learner", "facilitator_only"], default: "learner" })
  visibility: ContentVisibility;

  @Column({ nullable: true })
  uploadedBy?: string;

  @CreateDateColumn()
  uploadedAt: Date;
}
