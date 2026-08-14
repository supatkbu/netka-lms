import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// Workflow 31 ("Publish หลักสูตร") ขั้นตอน "บันทึก Publication History" —
// หนึ่งแถวต่อการกด Publish จริงหนึ่งครั้ง (mirrors ContentReview/QuizAttempt's
// "every real event is its own row" convention) — ก่อนหน้านี้การเผยแพร่คือแค่
// PATCH /courses/:id/status ตั้ง CourseMeta.status = "published" เฉยๆ ไม่มี
// การบันทึกว่า "เผยแพร่เมื่อไหร่ โดยใคร เวอร์ชันอะไร" เก็บไว้เลย.
@Entity("publication_history")
export class PublicationHistory {
  @PrimaryGeneratedColumn("uuid")
  publicationId: string;

  @Column()
  courseId: string;

  // Workflow 31 ขั้นตอน "สร้าง Course Version" — เวอร์ชันที่ publish รอบนี้
  // จริง (bump จากเวอร์ชันก่อนหน้าถ้าเคย publish มาแล้ว, ดู
  // CoursesService.publish's bumpMinorVersion)
  @Column()
  version: string;

  @Column({ nullable: true })
  publishedBy?: string;

  @Column({ nullable: true })
  publishedByDisplayName?: string;

  // สถานะก่อนหน้าที่ publish รอบนี้เปลี่ยนมาจาก (ควรเป็น "ready" เสมอถ้าผ่าน
  // gate จริง — เก็บไว้เป็นค่าจริงเพื่อ audit ไม่ใช่ assume)
  @Column()
  previousStatus: string;

  @CreateDateColumn()
  publishedAt: Date;
}
