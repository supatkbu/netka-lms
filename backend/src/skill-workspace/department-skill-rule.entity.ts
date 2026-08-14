import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

// Skill Workspace — เกณฑ์และน้ำหนักการประเมินทักษะ "รายแผนก" (คนละเรื่องกับ
// SkillTargetLevel ใน skill-gap/skill-target-level.entity.ts ซึ่งเป็นเป้าหมายระดับ
// ทักษะต่อคู่ (position, skill) ไม่ใช่นโยบายระดับแผนกแบบนี้ — ไม่ทับซ้อนกัน จึง
// สร้างตารางใหม่แยกต่างหากตามที่เอกสารออกแบบเสนอ)
//
// ค่า default ทุกคอลัมน์ที่นี่เป็น "ค่าเสนอ" ตามเอกสารออกแบบต้นฉบับ (เดียวกับ
// GROUP_TRAINING_MIN_HEADCOUNT/MENTOR_RULE ใน frontend/lib/skills/rules.ts) —
// ทีมยังไม่ได้ยืนยันตัวเลขจริง แอดมินแก้ผ่านหน้า Skill Workspace ได้ทันที
@Entity("department_skill_rules")
export class DepartmentSkillRule {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  // ใช้ชื่อแผนกตรงกับ department/departments.ts (DEPARTMENTS) แต่เก็บเป็น string
  // ธรรมดา ไม่ผูก Postgres enum เดียวกับ user_department — กันความเสี่ยงจาก
  // migration ของ enum เดิม (ดูคอมเมนต์ใน departments.ts ที่เคยต้อง clear ข้อมูล
  // เก่าตอนแก้ enum ทั้งชุดมาแล้วครั้งหนึ่ง)
  @Column({ unique: true })
  department: string;

  @Column({ type: "smallint", default: 65 })
  passScore: number;

  @Column({ type: "smallint", default: 6 })
  requiredCovered: number;

  @Column({ type: "smallint", default: 12 })
  reassessMonths: number;

  @Column({ type: "smallint", default: 40 })
  managerWeight: number;

  @Column({ type: "simple-array", default: "" })
  mustHave: string[];

  @Column({ type: "text", nullable: true })
  note?: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @Column({ nullable: true })
  createdBy?: string;

  @Column({ nullable: true })
  updatedBy?: string;
}
