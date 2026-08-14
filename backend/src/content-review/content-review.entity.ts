import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

export type ContentReviewStatus = "pending" | "passed" | "needs_minor_fix" | "needs_fix" | "rejected";

// Workflow 30 ("Content Review") — หนึ่งแถวต่อหนึ่งรอบการตรวจจริง (mirrors
// QuizAttempt/PracticalAttempt's "every real attempt/round is its own row,
// never overwritten" convention). แทนที่ CourseMeta.reviewChecklist/
// reviewComment/reviewStatus/reviewedBy/reviewedAt เดิม ซึ่งเป็นแค่ field
// เดียวถูกเขียนทับทุกครั้งที่บันทึก ไม่มีประวัติย้อนหลัง — ทำให้ทำตามลูป
// "แก้ไข -> ส่ง Review ใหม่" ของ workflow นี้ไม่ได้จริง (รอบก่อนหน้าหายไป
// ทันทีที่ resubmit) ฟิลด์เดิมบน CourseMeta ยังคงอยู่เพื่อไม่กระทบข้อมูลเก่า
// แต่ ContentReviewStep.tsx เปลี่ยนมาใช้ตารางนี้แทนแล้ว.
@Entity("content_reviews")
export class ContentReview {
  @PrimaryGeneratedColumn("uuid")
  reviewId: string;

  @Column()
  courseId: string;

  // รอบที่เท่าไหร่ของวิชานี้ (1, 2, 3...) — เพิ่มทุกครั้งที่ "ส่ง Review ใหม่"
  // (Workflow 30 ขั้นตอนสุดท้าย) ทำให้เห็นประวัติทั้งหมดว่าเคยถูกตีกลับกี่ครั้ง
  @Column({ type: "int" })
  roundNumber: number;

  // "Course Owner สร้างเนื้อหา" -> "ส่ง Review" (ขั้นตอน 1-3)
  @Column()
  submittedBy: string;

  @Column({ nullable: true })
  submittedByDisplayName?: string;

  @CreateDateColumn()
  submittedAt: Date;

  // "เลือก Reviewer" (ขั้นตอน 4) — เป็นเป้าหมายการแจ้งเตือน/label เท่านั้น
  // ไม่ได้บังคับสิทธิ์: admin คนไหนก็ยังกดผลตรวจแทนกันได้ (ตามที่ยืนยันกับ
  // ผู้ใช้แล้ว) เดียวกับ convention ของ LearningAssignment.assignedBy ที่
  // capture "ใครควรทำ" โดยไม่ enforce ว่าต้องเป็นคนนั้นทำจริง
  @Column({ nullable: true })
  reviewerId?: string;

  @Column({ nullable: true })
  reviewerDisplayName?: string;

  // "ตรวจเนื้อหา" (ขั้นตอน 5) — ตรวจ Product/Technical/Legal(หากเกี่ยวข้อง)/
  // Quality ตาม CONTENT_REVIEW_CHECKLIST กลุ่มต่างๆ (frontend/lib/api.ts) —
  // self-attestation checklist เหมือนระบบเดิม ไม่มีการ verify อัตโนมัติ
  @Column({ type: "jsonb", nullable: true })
  checklist?: Record<string, boolean>;

  @Column({ type: "text", nullable: true })
  comment?: string;

  // "ผล Review" (ขั้นตอน 6): passed = Approved -> พร้อม Publish;
  // needs_minor_fix/needs_fix/rejected = Revision Required -> ส่งกลับผู้สร้าง
  // (ดู ContentReviewService.submitResult ที่ sync สถานะนี้ไปที่
  // CourseMeta.status ต่อ)
  @Column({ type: "enum", enum: ["pending", "passed", "needs_minor_fix", "needs_fix", "rejected"], default: "pending" })
  status: ContentReviewStatus;

  @Column({ nullable: true })
  reviewedBy?: string;

  @Column({ nullable: true })
  reviewedByDisplayName?: string;

  @Column({ type: "timestamp", nullable: true })
  reviewedAt?: Date;
}
