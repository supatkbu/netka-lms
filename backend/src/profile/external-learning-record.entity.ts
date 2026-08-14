import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// พนักงานบันทึกการเรียนที่ไปเรียนมาจากภายนอกบริษัทเอง (สถาบัน/วิชา/ช่วงเวลาที่
// เรียน) พร้อมแนบไฟล์ใบประกาศได้ถ้ามี — เป็นข้อมูลที่กรอกเอง ไม่ผูกกับ
// Enrollment/Certificate ภายในระบบ เพราะเป็นการเรียนรู้จากภายนอกที่ระบบไม่มี
// ทางตรวจสอบหรือออกใบประกาศเองได้ (ต่างจาก certificates.entity.ts ที่ระบบ
// เป็นผู้ออกให้เอง)
@Entity("external_learning_records")
export class ExternalLearningRecord {
  @PrimaryGeneratedColumn("uuid")
  recordId: string;

  @Column()
  userId: string;

  @Column()
  institution: string;

  @Column()
  subject: string;

  @Column({ type: "date" })
  startDate: string;

  // Nullable — บางคอร์สยังเรียนไม่จบ หรือเป็นคอร์สแบบวันเดียว
  @Column({ type: "date", nullable: true })
  endDate?: string;

  @Column({ nullable: true })
  notes?: string;

  // ไฟล์ใบประกาศที่แนบมา (ถ้ามี) — เก็บตรงบน record เดียวกันแทนที่จะแยก
  // attachment entity แบบกระทู้สนทนา เพราะมีได้ไฟล์เดียวต่อ 1 รายการเท่านั้น
  @Column({ nullable: true })
  certificateStorageKey?: string;

  @Column({ nullable: true })
  certificateFileName?: string;

  @Column({ nullable: true })
  certificateMimeType?: string;

  @CreateDateColumn()
  createdAt: Date;
}
