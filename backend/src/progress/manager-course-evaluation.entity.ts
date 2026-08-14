import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// Workflow 27 ("Course Progress") ขั้นตอน "ดึงผลประเมินจากหัวหน้า" + Workflow
// 28 ("การประเมินโดยหัวหน้า") — ฟอร์ม Manager Assessment เต็มรูปแบบที่หัวหน้า
// เปิดหลังพนักงานเรียนจบหลักสูตร (NotificationsService.notifyManagerCourseCompleted).
// คนละเรื่องกับ ManagerSkillEvaluation (skill-evaluation/manager-skill-evaluation.entity.ts)
// ซึ่งประเมินเป็น "รายทักษะ" ป้อนเข้า Skill Gap Engine (Workflow 21) โดยเจตนา
// ไม่รวมกัน — ตัวนี้ประเมินเป็น "รายวิชา" ป้อนเข้าสูตร Overall Progress ถ่วง
// น้ำหนักของ ProgressService.computeOverallProgress แทน (10% ของสูตร ตาม
// CourseMeta.progressWeightManager) ผ่านคอลัมน์ `score` ด้านล่าง — ProgressService
// จงใจแยก "ให้คะแนน Skill" (Workflow 28 ขั้นตอน 7) ออกไปเขียนเป็น
// ManagerSkillEvaluation แถวแยกต่างหาก (ดู ProgressService.createCourseEvaluation)
// แทนที่จะเก็บในตารางนี้ เพื่อให้ Skill Report (SkillGapService.recomputeForUser)
// อ่านมันในฐานะ "ผลประเมินหัวหน้า" ตามช่อง skillName เดิมที่มีอยู่แล้ว ไม่ต้อง
// เพิ่ม data source ใหม่ให้ Skill Gap Engine
@Entity("manager_course_evaluations")
export class ManagerCourseEvaluation {
  @PrimaryGeneratedColumn("uuid")
  evaluationId: string;

  @Column()
  userId: string;

  @Column()
  courseId: string;

  @Column()
  evaluatorId: string;

  // Denormalized display name — เหตุผลเดียวกับ ManagerSkillEvaluation.evaluatorDisplayName
  // (ไม่มี user directory ให้ resolve Keycloak user id เป็นชื่อได้)
  @Column({ nullable: true })
  evaluatorDisplayName?: string;

  // Workflow 28 ขั้นตอน 4-6 — 3 มิติการประเมินจริงที่แยกกัน ไม่ใช่คะแนนรวม
  // เดาเดียว: การนำไปใช้งานจริง / คุณภาพงาน / พฤติกรรมหรือการทำงาน (0-100)
  @Column({ type: "float" })
  applicationScore: number;

  @Column({ type: "float" })
  qualityScore: number;

  @Column({ type: "float" })
  behaviorScore: number;

  // ค่ารวม — คำนวณจากค่าเฉลี่ยของ 3 มิติด้านบนเสมอ (server-side ใน
  // ProgressService.createCourseEvaluation ไม่รับจาก client ตรงๆ, เดียวกับ
  // แนวทาง PracticalService.review ที่ derive score จาก rubricScores แทนที่จะ
  // เชื่อค่าที่ client ส่งมาตรงๆ) — เป็นค่าที่ ProgressService.computeOverallProgress
  // อ่านไปใช้เป็น 10% ของสูตร Overall Progress (Workflow 27)
  @Column({ type: "float" })
  score: number;

  // Workflow 28 ขั้นตอน 8 "เขียนข้อเสนอแนะ"
  @Column({ type: "text", nullable: true })
  comment?: string;

  @CreateDateColumn()
  evaluatedAt: Date;
}
