import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

// ผู้เรียนให้คะแนน/feedback หลักสูตรหลังเรียนจบ — ปิด gap ที่ระบบเก็บผลสอบ/Skill
// ได้ครบแต่ไม่เคยมีช่องทางให้ผู้เรียนประเมินคุณภาพหลักสูตรกลับมา (ไม่มี CSAT/NPS
// loop ให้ทีมพัฒนาเนื้อหาใช้). unique index ต่อ (userId, courseId) เพราะให้คะแนน
// ซ้ำได้แค่แก้ของเดิม ไม่ใช่สร้างแถวใหม่ทุกครั้ง (upsert semantics)
@Entity("course_ratings")
@Index(["userId", "courseId"], { unique: true })
export class CourseRating {
  @PrimaryGeneratedColumn("uuid")
  ratingId: string;

  @Column()
  userId: string;

  @Column()
  courseId: string;

  @Column({ type: "int" })
  rating: number;

  @Column({ type: "text", nullable: true })
  comment?: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
