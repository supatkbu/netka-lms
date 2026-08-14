import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from "typeorm";

// Workflow 21 ("การคำนวณ Skill Gap") ขั้นตอน "เปรียบเทียบกับ Target Level" — ก่อนหน้า
// นี้ SkillGapService.calculateGapScore เทียบแค่ "จำนวนคอร์สที่ผ่าน" กับ "จำนวนคอร์ส
// ที่ต้อง tag skill นั้น" ไม่มีเป้าหมายระดับทักษะจริงต่อตำแหน่งให้เทียบเลย (ยอมรับ
// ตรงๆ ในคอมเมนต์เดิมว่าเป็น placeholder). ตารางนี้ให้ admin ตั้ง target ต่อคู่
// (position, skillName) — position มาจากชุดเดียวกับ RoleTierDefinition.positions
// ที่ TeamMembership.position/UserOrgUnit.position ใช้อยู่แล้ว ไม่ใช่ taxonomy ใหม่
@Entity("skill_target_levels")
@Index(["position", "skillName"], { unique: true })
export class SkillTargetLevel {
  @PrimaryGeneratedColumn("uuid")
  targetId: string;

  @Column()
  position: string;

  @Column()
  skillName: string;

  // 0-100 — scale เดียวกับ proficiencyScore ที่คำนวณได้จริง ("ตำแหน่งนี้ต้องได้
  // อย่างน้อยเท่านี้ถึงจะถือว่า readiness เต็ม")
  @Column({ type: "float" })
  targetLevel: number;

  @Column({ nullable: true })
  setBy?: string;

  @CreateDateColumn()
  createdAt: Date;
}
