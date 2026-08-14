import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from "typeorm";

// Workflow 13 ข้อ 8 — บันทึกจริงว่าใครกดยืนยัน "อ่านแล้ว" เอกสารไหนเมื่อไหร่
// (append-only, ไม่มี "ยกเลิกการยืนยัน" — สอดคล้องกับ ChapterProgress ที่เก็บ
// สถานะแบบถาวรเหมือนกัน) unique index กันกดซ้ำสร้างหลายแถว
@Entity("content_acknowledgments")
@Index(["contentFileId", "userId"], { unique: true })
export class ContentAcknowledgment {
  @PrimaryGeneratedColumn("uuid")
  ackId: string;

  @Column()
  contentFileId: string;

  @Column()
  userId: string;

  @CreateDateColumn()
  acknowledgedAt: Date;
}
