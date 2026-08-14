import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// "submitted" = ส่งงานแล้ว รอหัวหน้า/แอดมินตรวจ; "passed"/"failed" = ผลตรวจ
// จริงจากคนตรวจ (ไม่มีการ auto-grade — งานปฏิบัติต้องมีคนดูของจริงเสมอ)
export type PracticalAttemptStatus = "submitted" | "passed" | "failed";

// การส่งงานปฏิบัติ 1 ครั้งของพนักงาน 1 คน — mirror of QuizAttempt but for
// hands-on work: kept forever as history (a failed attempt stays a failed
// attempt; the learner submits a new row to try again, same convention as
// quiz retakes).
@Entity("practical_attempts")
export class PracticalAttempt {
  @PrimaryGeneratedColumn("uuid")
  attemptId: string;

  @Column()
  assessmentId: string;

  // Denormalized from the assessment so per-course queries (certificate
  // gating, manager dashboards) don't need a join — same duplication
  // QuizAttempt.courseId already carries alongside enrollmentId.
  @Column()
  courseId: string;

  @Column()
  userId: string;

  // อธิบายสิ่งที่ทำ/ผลลัพธ์ที่ได้ — at least one of submissionText or
  // submissionLink must be present (validated in the controller).
  @Column({ type: "text", nullable: true })
  submissionText?: string;

  // ลิงก์หลักฐาน (screenshot ที่อัปโหลดไว้, repo, ไฟล์ใน share drive)
  @Column({ nullable: true })
  submissionLink?: string;

  @Column({ type: "enum", enum: ["submitted", "passed", "failed"], default: "submitted" })
  status: PracticalAttemptStatus;

  // คะแนนที่ผู้ตรวจให้ — "อัปเดต Practical Score" ในขั้นตอน review(). เมื่อ
  // assessment มี rubric คะแนนนี้คือผลรวมของ rubricScores; ถ้าไม่มี rubric
  // ผู้ตรวจกรอกคะแนนรวมตรงๆ (ดู PracticalService.review). Null จนกว่าจะถูกตรวจ.
  @Column({ type: "float", nullable: true })
  score?: number | null;

  // คะแนนแยกตามหัวข้อ rubric ของ assessment ณ เวลาที่ตรวจ — snapshot ไว้ที่
  // attempt เอง (ไม่ join กับ assessment.rubric) เพราะ rubric อาจถูกแก้ไข
  // ภายหลังได้ และประวัติการให้คะแนนไม่ควรเปลี่ยนตามไปด้วย.
  @Column({ type: "jsonb", nullable: true })
  rubricScores?: { criterion: string; points: number; maxPoints: number }[] | null;

  @Column({ type: "text", nullable: true })
  reviewerComment?: string;

  @Column({ nullable: true })
  reviewedBy?: string;

  @Column({ type: "timestamp", nullable: true })
  reviewedAt?: Date;

  @CreateDateColumn()
  submittedAt: Date;
}
