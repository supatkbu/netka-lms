import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from "typeorm";

// Skill Workspace — จุดบันทึกคะแนนทักษะ ณ เวลาหนึ่ง (append-only log) สำหรับวาด
// เส้นแนวโน้มในอนาคต แยกจาก skill_evidence (หลักฐานดิบทีละแหล่ง) — แถวนี้คือ
// "คะแนนรวม ณ เวลานั้น" หลัง blend แล้ว เขียนผ่าน SkillWorkspaceService.
// recordHistory (เรียกจาก POST /skill-workspace/:id/assessments เท่านั้น) —
// ผลประเมินที่บันทึกผ่าน /manager/members (POST /skill-evaluations เดิม) ไม่เขียน
// เข้าตารางนี้ตรง แต่ SkillWorkspaceService.listHistory จะผสม
// manager_skill_evaluations เข้ามาให้ตอนอ่านแทน (ดูคอมเมนต์ที่ listHistory)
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
