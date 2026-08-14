import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from "typeorm";

// Workflow 26 (การอ่านเอกสาร) ข้อ "ระบบบันทึกเวลาเปิด" + "บันทึก Progress
// การอ่าน" — same reasoning as VideoWatchProgress (LessonProgress alone is
// a binary marker, no trace of a document someone opened but never
// finished). Keyed per (userId, contentFileId) rather than lessonId — a
// Lesson can hold several Document files, unlike the one-video-per-lesson
// assumption VideoWatchProgress makes.
//
// readPercent is a TIME-based proxy (readSeconds ÷ Lesson.durationMinutes),
// not real scroll/page position — a browser's native PDF viewer (embedded
// via iframe/blob URL) doesn't expose scroll or page state to the parent
// page's JS, so there's no honest way to measure "how much was actually
// read" short of building a custom PDF renderer. Time-open-and-focused is
// the real, measurable signal used instead (see ContentService.
// recordReadProgress).
@Entity("document_read_progress")
export class DocumentReadProgress {
  @PrimaryColumn()
  userId: string;

  @PrimaryColumn()
  contentFileId: string;

  @Column()
  lessonId: string;

  @Column()
  courseId: string;

  @Column({ type: "int", default: 0 })
  openCount: number;

  // เวลาที่เอกสารเปิดอยู่และแท็บ/หน้าต่างอยู่ในโฟกัสจริง (วินาที) — สะสมทีละ
  // ช่วงสั้นๆ เหมือน VideoWatchProgress.watchedSeconds ไม่นับตอนสลับแท็บ/ย่อ
  // หน้าต่างไปทำอย่างอื่น
  @Column({ type: "float", default: 0 })
  readSeconds: number;

  // readSeconds ÷ (Lesson.durationMinutes * 60) คูณ 100 — 0 ถ้า Lesson ยังไม่
  // ได้ตั้ง durationMinutes ไว้ (ไม่มีฐานให้เทียบ)
  @Column({ type: "float", default: 0 })
  readPercent: number;

  @Column({ type: "enum", enum: ["in_progress", "completed"], default: "in_progress" })
  status: "in_progress" | "completed";

  @CreateDateColumn()
  firstOpenedAt: Date;

  @UpdateDateColumn()
  lastOpenedAt: Date;
}
