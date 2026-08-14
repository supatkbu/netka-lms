import { Column, CreateDateColumn, Entity, PrimaryColumn } from "typeorm";

// "Program" (Workflow 8 ข้อ 1-2) — ปิด gap ที่เดิมมีแต่ "tag" เป็น string
// อิสระติดในแต่ละรายวิชา ไม่มีตารางกลางให้ตั้งชื่อ/วัตถุประสงค์ Program ครั้ง
// เดียวแล้วใช้ซ้ำ programId เป็น slug (เช่น "ndpp") — คงรูปแบบเดียวกับ
// course_meta.tag เดิม (ที่เก็บ "NDPP"/"NLG"/"NSDX") เพื่อไม่ต้อง migrate
// ข้อมูลรายวิชาเก่า — รายวิชาที่มี tag ตรงกับ programId ถือว่าอยู่ใน Program นี้
@Entity("programs")
export class Program {
  @PrimaryColumn()
  programId: string;

  @Column()
  name: string;

  @Column({ type: "text", nullable: true })
  objectives?: string;

  @Column({ nullable: true })
  createdBy?: string;

  @CreateDateColumn()
  createdAt: Date;
}
