import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// Workflow 21 ("การคำนวณ Skill Gap") ขั้นตอน "ดึงผลประเมินจากหัวหน้า" — ก่อนหน้านี้
// FeedbackNote (profile/feedback.entity.ts) มีแต่ข้อความอิสระจากหัวหน้า/mentor ไม่มี
// ช่องให้ประเมินระดับทักษะเป็นตัวเลขต่อ skill เพื่อป้อนเข้าสูตรคำนวณ skill gap ได้
// เป็นคนละเรื่องกับ Feedback (คำติชมทั่วไป) โดยตั้งใจไม่รวมกัน — evaluation นี้ผูกกับ
// skill name เดียวกับที่ course/quiz/practical ใช้อยู่แล้ว (ชื่อ ไม่ใช่ id เหมือน
// CourseMeta.skillTags) เพื่อ join เข้ากับ SkillGapService ได้ตรงๆ โดยไม่ต้อง
// migrate ข้อมูล skill tag เดิม
@Entity("manager_skill_evaluations")
export class ManagerSkillEvaluation {
  @PrimaryGeneratedColumn("uuid")
  evaluationId: string;

  @Column()
  userId: string;

  @Column()
  evaluatorId: string;

  // Denormalized display name — เหตุผลเดียวกับ TeamMembership.managerDisplayName
  // (ไม่มี user directory ให้ resolve Keycloak user id เป็นชื่อได้)
  @Column({ nullable: true })
  evaluatorDisplayName?: string;

  @Column()
  skillName: string;

  // 0-100 — scale เดียวกับ SkillGapEntity.proficiencyScore/gapScore/ratio อื่นๆ
  // ในระบบ ("หัวหน้าประเมินว่าคนนี้ทำ skill นี้ได้ระดับไหนจริงๆ", ไม่ใช่ gap)
  @Column({ type: "float" })
  score: number;

  @Column({ type: "text", nullable: true })
  comment?: string;

  @CreateDateColumn()
  evaluatedAt: Date;
}
