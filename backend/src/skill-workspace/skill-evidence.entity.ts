import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

// Skill Workspace (/admin/skill-workspace) — "หลักฐานประกอบ" ต่อ (employee, skill):
// แต่ละแถวคือสัญญาณดิบเดียว (เช่น "ผ่าน Quiz หัวข้อ X", "หัวหน้าประเมิน", "ใบรับรอง
// ภายนอก") ที่จะถูกนำไปถ่วงน้ำหนักรวมเป็นคะแนนทักษะบนหน้า Skill Workspace — ดู
// EVIDENCE_WEIGHT ใน frontend/lib/skills/rules.ts สำหรับน้ำหนักเริ่มต้นของแต่ละ
// source (เป็นค่าเสนอ ("ตัวเลขที่ต้องรอทีมยืนยัน") ไม่ใช่ค่าที่ทีมตัดสินใจแล้ว)
//
// นี่เป็นตารางคนละเรื่องกับ SkillGapEntity.proficiencyScore ที่มีอยู่แล้ว (skill-gap/
// skill-gap.entity.ts, คำนวณจาก course/quiz/practical/manager-eval รวมเป็นเลขเดียว
// ทันที) — ที่นี่เก็บ "หลักฐานดิบ" แยกเป็นรายการต่างหาก เพื่อให้หน้า Skill Workspace
// แสดง "ทำไมถึงได้คะแนนนี้" ทีละแหล่งที่มาได้ ยังไม่มีจุดใดในระบบเขียนแถวเข้าตารางนี้
// จริงจัง (ตารางว่างเปล่าตอนสร้าง) — ฝั่ง frontend จึงยังคง IS_MOCK = true และแสดง
// แบนเนอร์เตือนไว้จนกว่าจะมีข้อมูลจริงเข้ามา (ดู lib/skills/mock.ts)
//
// ตั้งใจไม่ผูก FK ไปยัง "users(id)"/"skills(id)" ตามที่เอกสารออกแบบต้นฉบับเสนอ —
// ตารางเหล่านั้นไม่มีอยู่จริงในระบบนี้ (identity เป็นของ Keycloak ล้วน ไม่มี local
// users table แม้แต่ตารางเดียวในระบบนี้; "ทักษะ" ตัวจริงคือ competency_skills แต่ทุก
// จุดที่อ้างอิงทักษะของ user จริงในระบบนี้ — SkillGapEntity, ManagerSkillEvaluation,
// SkillTargetLevel — ใช้ skillName (string) เป็น join key ไม่ใช่ id เดียวกันหมด จึงใช้
// รูปแบบเดียวกันที่นี่เพื่อ join ข้ามตารางได้โดยไม่ต้อง migrate ข้อมูลเดิม)
@Entity("skill_evidence")
@Index(["employeeId", "skillName"])
export class SkillEvidence {
  @PrimaryGeneratedColumn("uuid")
  evidenceId: string;

  // Keycloak user id (string) — เดียวกับ userId ทุกตารางในระบบนี้ ไม่ใช่ BIGINT FK
  @Column()
  employeeId: string;

  @Column()
  skillName: string;

  // แหล่งที่มาของหลักฐาน (เช่น "quiz" | "practical" | "manager" | "external" |
  // "course") — ดูน้ำหนักเริ่มต้นแต่ละแหล่งใน EVIDENCE_WEIGHT (rules.ts)
  @Column({ length: 32 })
  source: string;

  @Column({ type: "text" })
  label: string;

  @Column({ type: "smallint" })
  score: number; // 0-100

  @Column({ type: "smallint" })
  weight: number; // 0-100

  @Column({ type: "date" })
  occurredAt: string;

  // อ้างอิงแบบหลวม (by convention เดียวกับ courseId/productId ทั้งระบบ) ไปยัง
  // record ต้นทาง เช่น quizAttemptId, practicalAttemptId, evaluationId — เป็น
  // string (uuid) ไม่ใช่ BIGINT เพราะทุกตารางในระบบนี้ใช้ uuid primary key
  @Column({ length: 32, nullable: true })
  refType?: string;

  @Column({ nullable: true })
  refId?: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @Column({ nullable: true })
  createdBy?: string;

  @Column({ nullable: true })
  updatedBy?: string;
}
