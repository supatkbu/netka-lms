import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from "typeorm";

// Skill Workspace — จุดบันทึกคะแนนทักษะ ณ เวลาหนึ่ง (append-only log) สำหรับวาด
// เส้นแนวโน้มในอนาคต แยกจาก skill_evidence (หลักฐานดิบทีละแหล่ง) — แถวนี้คือ
// "คะแนนรวม ณ เวลานั้น" หลัง blend แล้ว ยังไม่มีจุดใดในระบบเขียนแถวเข้าตารางนี้จริง
// (ว่างเปล่าตอนสร้างเช่นเดียวกับ skill_evidence — ดูคอมเมนต์ที่นั่น)
@Entity("skill_history")
@Index(["employeeId", "skillName"])
export class SkillHistory {
  @PrimaryGeneratedColumn("uuid")
  historyId: string;

  @Column()
  employeeId: string;

  @Column()
  skillName: string;

  @Column({ type: "smallint" })
  score: number;

  // เหตุผลของการเปลี่ยนแปลง เช่น "manager_assessment" | "evidence_recalc" |
  // "target_changed" — free-form สั้นๆ ไม่ใช่ enum ปิด เพราะแหล่งที่มาของการ
  // เปลี่ยนคะแนนจะเพิ่มขึ้นเรื่อยๆ ตามฟีเจอร์ที่มาต่อยอด
  @Column({ length: 64, nullable: true })
  reason?: string;

  @CreateDateColumn()
  changedAt: Date;
}
