import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// "Learning Track" (Workflow 8 ข้อ 4) — ปิด gap เดิมที่ course_meta.learningTrack
// เป็นแค่ช่องข้อความอิสระ พิมพ์ซ้ำเองทุกรายวิชา ไม่มีตารางกลาง ตารางนี้ให้
// สร้าง/ตั้งชื่อ Track ครั้งเดียวแล้วเลือกใช้ซ้ำได้จริง — course_meta.learningTrack
// ยังคงเก็บเป็นชื่อ (string) เหมือนเดิมเพื่อไม่ต้อง migrate ข้อมูลเก่า แค่ให้
// wizard ดึงตัวเลือกจากตารางนี้แทนการพิมพ์เอง
@Entity("learning_tracks")
export class LearningTrack {
  @PrimaryGeneratedColumn("uuid")
  trackId: string;

  @Column()
  name: string;

  @Column({ type: "text", nullable: true })
  objectives?: string;

  // Program ที่ Track นี้สังกัด (ถ้ามี) — เก็บเป็น programId string เดียวกับ
  // course_meta.tag/Program.programId ไม่ใช่ FK บังคับ เพราะ Track ข้าม
  // Program ได้จริง (เช่น "Leadership Track" ไม่ได้ผูกกับ Program เดียว)
  @Column({ nullable: true })
  programId?: string;

  // Workflow 9 ("Program, Level และ Track") — Level ที่ Track นี้แตกแขนงออก
  // มา (เช่น "Privacy Track"/"Technical Track" ทั้งคู่สังกัด Level 2 ของ
  // NDPP) ใช้ 5-tier มาตรฐานเดียวกับ CourseMeta.level (ไม่สร้าง Level เป็น
  // entity แยก ตามที่ยืนยันกับผู้ใช้แล้ว) — nullable เพราะ track ข้าม level
  // ได้เหมือนที่ข้าม program ได้ (ด้านบน), ไม่ใช่ทุก track ต้องผูก level เจาะจง
  @Column({ type: "enum", enum: ["101", "201", "301", "401", "501"], nullable: true })
  level?: "101" | "201" | "301" | "401" | "501";

  @Column({ nullable: true })
  createdBy?: string;

  @CreateDateColumn()
  createdAt: Date;
}
