import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// Workflow 32 ("การแก้ไขหลักสูตรที่ Publish แล้ว") — "change-management
// wrapper" ตามที่ยืนยันกับผู้ใช้แล้ว: ไม่ fork เนื้อหาจริงเป็น draft/live
// คนละชุด (Chapter/Lesson/Quiz ยังแก้ผ่านหน้าจัดการเนื้อหาเดิมตรงๆ) แต่ห่อ
// การแก้ไขรายวิชาที่เผยแพร่แล้วด้วยขั้นตอนจริง — เขียน Change Summary, ส่ง
// Review, อนุมัติ, กำหนด Effective Date, Publish, แจ้งผู้เรียนที่ได้รับ
// ผลกระทบ — โดยแต่ละขั้นตอน "ส่ง Review"/"อนุมัติ" และ "Publish"/"เก็บ
// Version เดิมใน History" ไม่สร้างระบบใหม่ซ้ำซ้อน แต่เรียกใช้ระบบจริงที่มี
// อยู่แล้ว: ContentReview (Workflow 30) และ CoursesService.publish
// (Workflow 31) ตามลำดับ — ดู CourseRevisionService.
@Entity("course_revisions")
export class CourseRevision {
  @PrimaryGeneratedColumn("uuid")
  revisionId: string;

  @Column()
  courseId: string;

  // Workflow 32 ขั้นตอน "เขียน Change Summary" — ต้องกรอกก่อนส่ง Review
  // (validate ใน CourseRevisionService.submitForReview)
  @Column({ type: "text", nullable: true })
  changeSummary?: string;

  @Column()
  createdBy: string;

  @Column({ nullable: true })
  createdByDisplayName?: string;

  @CreateDateColumn()
  createdAt: Date;

  // "ส่ง Review" -> "อนุมัติ Version ใหม่" — ผูกกับรอบ ContentReview จริง
  // (content-review/content-review.entity.ts) ไม่สร้างระบบ review คู่ขนาน
  @Column({ nullable: true })
  contentReviewId?: string;

  // "กำหนด Effective Date" — วันปัจจุบัน/ย้อนหลังเท่านั้น (validate ใน
  // CourseRevisionService.publishRevision) เพราะระบบนี้ไม่มี cron/scheduler
  // ให้ auto-cutover วันในอนาคตได้จริง ตามที่ยืนยันกับผู้ใช้แล้ว
  @Column({ type: "date", nullable: true })
  effectiveDate?: string;

  // "Publish Version ใหม่" — ผูกกับแถวจริงใน PublicationHistory
  // (courses/publication-history.entity.ts, Workflow 31) ที่ publish() สร้าง
  // ให้ตอนนี้ — "เก็บ Version เดิมใน History" คือพฤติกรรมที่มีอยู่แล้วของ
  // PublicationHistory (ไม่เคยลบแถวเก่า) ไม่ต้องสร้างกลไกใหม่
  @Column({ nullable: true })
  publicationId?: string;

  @Column({ type: "timestamp", nullable: true })
  publishedAt?: Date;

  // "แจ้งผู้เรียนที่ได้รับผลกระทบ" — audit ว่าแจ้งไปกี่คนเมื่อไหร่ (ดู
  // NotificationsService.notifyCourseContentUpdated)
  @Column({ type: "timestamp", nullable: true })
  notifiedAt?: Date;

  @Column({ type: "int", nullable: true })
  notifiedLearnerCount?: number;
}
