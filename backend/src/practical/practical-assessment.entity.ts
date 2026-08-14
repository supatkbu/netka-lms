import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// โจทย์ปฏิบัติจริง (hands-on assessment) ของรายวิชา — the missing third gate
// in the learner journey เรียน → สอบ → ปฏิบัติ → certificate. Quiz proves
// knowledge; this proves the learner can actually DO the task (e.g. "ติดตั้ง
// NLG ด้วย Docker Compose แล้วส่ง screenshot หน้า dashboard ที่ขึ้นแล้ว").
// courseId is Moodle's course id, same join-key convention as CourseMeta.
@Entity("practical_assessments")
export class PracticalAssessment {
  @PrimaryGeneratedColumn("uuid")
  assessmentId: string;

  @Column()
  courseId: string;

  @Column()
  title: string;

  // ขั้นตอนที่ให้ผู้เรียนลงมือทำจริง — long-form, authored by the admin.
  @Column({ type: "text" })
  instructions: string;

  // สิ่งที่ต้องส่งเป็นหลักฐาน (เช่น "screenshot หน้า RoPA ที่สร้างเสร็จ +
  // ลิงก์ repo ของ docker-compose ที่ใช้") — free text, kept separate from
  // instructions so the submission form can show it as its own checklist.
  @Column({ type: "text" })
  deliverables: string;

  // เกณฑ์ที่ผู้ตรวจใช้ตัดสินผ่าน/ไม่ผ่าน — shown to both learner and
  // reviewer so the pass bar is explicit, not folklore.
  @Column({ type: "text", nullable: true })
  passCriteria?: string;

  // ผลลัพธ์ที่คาดหวังเมื่อทำสำเร็จ (Expected Result) — distinct from
  // instructions (ขั้นตอนที่ต้องทำ) and deliverables (สิ่งที่ต้องส่ง): this
  // is what "done right" looks like, shown to the learner up front and to
  // the reviewer as the target to grade against.
  @Column({ type: "text", nullable: true })
  expectedResult?: string;

  // คะแนนเต็มของกิจกรรมนี้ — the ceiling PracticalAttempt.score is graded
  // against. Defaults to 100 so pre-existing rows (created before scoring
  // existed) still have a sane denominator.
  @Column({ type: "int", default: 100 })
  maxScore: number;

  // Rubric ที่ใช้ให้คะแนน — ผลรวม maxPoints ของทุกข้อควรเท่ากับ maxScore
  // (ตรวจใน service, ไม่ใช่ DB constraint). Null = ยังไม่ตั้ง rubric,
  // ผู้ตรวจให้คะแนนรวมตรงๆ แทน (ดู PracticalService.review).
  @Column({ type: "jsonb", nullable: true })
  rubric?: { criterion: string; maxPoints: number }[] | null;

  // Which Competency Framework skills this activity is tagged with — same
  // "skill NAMES, not ids" convention as CourseMeta.skillTags. Lets a
  // graded score eventually feed the Skill Gap Engine per-activity, not
  // just per-course.
  @Column({ type: "simple-array", nullable: true })
  skillTags?: string[];

  // A required assessment gates certificate issuance (see QuizService.submit
  // + PracticalService.maybeIssueCertificate). Optional ones are extra
  // per-course exercises that never block the certificate.
  @Column({ default: true })
  isRequired: boolean;

  // Draft until an admin/instructor explicitly publishes it — unpublished
  // assessments are invisible to learners (see PracticalService.listForCourse)
  // and can't accept submissions (see PracticalService.submit), matching the
  // "Publish กิจกรรม" step in the Lab/Assignment workflow.
  @Column({ default: false })
  isPublished: boolean;

  @Column({ type: "timestamp", nullable: true })
  publishedAt?: Date;

  // Display order when a course has several assessments.
  @Column({ default: 0 })
  sortOrder: number;

  @Column({ nullable: true })
  createdBy?: string;

  @CreateDateColumn()
  createdAt: Date;
}
