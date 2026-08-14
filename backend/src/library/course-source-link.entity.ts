import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

export type SourceLinkType = "primary_reference" | "supplementary" | "quiz_source" | "template";

// Traceability between the raw-material library (SourceDocument) and real
// course content — answers "which source file did this lesson/section
// actually come from" after the fact, which today only exists as
// hand-written notes (e.g. NDPP_โครงสร้างรายวิชาแบบมาตรฐาน.md's "ไฟล์อ้างอิง"
// column). chapterId/lessonId/contentFileId are nullable and filled in as
// authoring progresses — a link can point at just the course level before
// a chapter exists yet, then get more specific once the real Chapter/
// Lesson/ContentFile rows are created.
@Entity("course_source_links")
export class CourseSourceLink {
  @PrimaryGeneratedColumn("uuid")
  linkId: string;

  @Column()
  sourceDocumentId: string;

  // Moodle's course id — same join key CourseMeta.courseId already uses.
  @Column()
  courseId: string;

  @Column({ nullable: true })
  chapterId?: string;

  @Column({ nullable: true })
  lessonId?: string;

  @Column({ nullable: true })
  contentFileId?: string;

  @Column({ type: "enum", enum: ["primary_reference", "supplementary", "quiz_source", "template"], default: "primary_reference" })
  linkType: SourceLinkType;

  // e.g. "ใช้ Appendix A เป็นฐานข้อสอบ ห้ามใช้ตรงๆ" — carries forward the
  // same kind of caveat SourceDocument.sensitiveDataNote does, but scoped
  // to this specific reuse instead of the source file in general.
  @Column({ type: "text", nullable: true })
  notes?: string;

  @CreateDateColumn()
  createdAt: Date;
}
