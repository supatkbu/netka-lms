import { Column, Entity, PrimaryGeneratedColumn } from "typeorm";

export type QuestionType = "Multiple Choice" | "True/False" | "Scenario";
export type QuestionDifficulty = "easy" | "medium" | "hard";
export type QuestionStatus = "draft" | "ready" | "need_review";
export type QuizPublishStatus = "draft" | "published";
export type QuizProtectionLevel = "off" | "light" | "full";

export interface QuizQuestion {
  questionText: string;
  choices: string[];
  correctIndex: number;
  // Per-question metadata (Section 4/5 of the exam-builder plan) — all
  // optional so existing quizzes (authored before this existed) keep
  // working: they just fall back to 1 point / no difficulty-skill-tag/
  // "ready" status, same defaults new questions get if left blank.
  questionType?: QuestionType;
  points?: number;
  difficulty?: QuestionDifficulty;
  skill?: string;
  // Workflow 20 step 7 (Skill Mapping): how much this question counts toward
  // its skill's SkillGapService proficiency signal (see
  // SkillGapService.aggregateQuizRatio) — distinct from `points`, which only
  // affects this quiz's own pass/fail score. Falls back to `points` (then 1)
  // when unset so existing quizzes, authored before this existed, keep
  // weighting exactly as they do today.
  weight?: number;
  tags?: string[];
  explanation?: string;
  status?: QuestionStatus;
  // Set when this question was pulled in from the Question Bank (Workflow
  // 15's question-bank_items.questionId) via the exam builder's "เลือกจาก
  // Question Bank" picker — a one-time copy, not a live link, so editing
  // the question here never mutates the shared bank item back. Purely for
  // traceability (which bank question a quiz question originated from);
  // hand-typed questions simply have none.
  sourceQuestionId?: string;
}

// One quiz per course (courseId stays the real functional key — every
// enrollment-gating/certificate lookup elsewhere threads through courseId
// already, and changing that would be a much bigger refactor). lessonId
// below is real but purely organizational: which lesson this exam set is
// associated with for display purposes, not an alternate lookup key.
//
// Admin wizard's "ตั้งแบบทดสอบ" step authors these questions; questions are
// stored as jsonb rather than a separate table since there's no
// question-bank management UI (reuse-across-courses, question versioning,
// etc.) to justify normalizing further yet.
@Entity("quizzes")
export class Quiz {
  @PrimaryGeneratedColumn("uuid")
  quizId: string;

  @Column({ unique: true })
  courseId: string;

  @Column({ nullable: true })
  chapterId?: string;

  @Column({ nullable: true })
  lessonId?: string;

  @Column({ type: "enum", enum: ["Quiz", "Final Exam", "Pre-test", "Post-test"], default: "Quiz" })
  examType: "Quiz" | "Final Exam" | "Pre-test" | "Post-test";

  @Column({ type: "enum", enum: ["TH", "EN", "TH+EN"], default: "TH" })
  language: "TH" | "EN" | "TH+EN";

  // ---- Exam-set metadata (Section 2 of the plan) ----
  @Column({ nullable: true })
  title?: string;

  @Column({ nullable: true })
  description?: string;

  @Column({ nullable: true })
  product?: string;

  @Column({ type: "enum", enum: ["101", "201", "301", "401", "501"], nullable: true })
  level?: "101" | "201" | "301" | "401" | "501";

  @Column({ type: "simple-array", nullable: true })
  targetAudience?: string[];

  @Column({ default: "v1.0" })
  version: string;

  @Column({ nullable: true })
  ownerUserId?: string;

  @Column({ nullable: true })
  reviewerUserId?: string;

  // Raised from 70 to 80 on 2026-08-26 (confirmed engineering decision) —
  // see migrations/2026082601-quiz-pass-score-80-floor.migration.ts for the
  // one-time bump of every existing Quiz row already below the new floor.
  @Column({ default: 80 })
  passScore: number;

  @Column({ type: "jsonb" })
  questions: QuizQuestion[];

  // ---- Exam behavior settings (Section 3 of the plan) ----
  // questionCount/totalScore aren't stored — derived from questions[].
  // Default true (anti-AI-lookup hardening — see QuizService.upsertForCourse's
  // comment): a fresh shuffle every attempt makes a shared static answer key
  // useless from one learner's attempt to the next.
  @Column({ default: true })
  randomizeQuestions: boolean;

  @Column({ default: true })
  shuffleChoices: boolean;

  @Column({ nullable: true })
  timeLimitMinutes?: number;

  // null = unlimited attempts.
  @Column({ nullable: true })
  maxAttempts?: number;

  @Column({ default: false })
  showAnswersAfter: boolean;

  @Column({ default: true })
  showScoreImmediately: boolean;

  // false = latest attempt's score counts; true = the best of all attempts
  // counts (for pass/fail and the certificate). Real either way — see
  // QuizService.submit()'s pass check.
  @Column({ default: false })
  keepBestScore: boolean;

  // Captured for real, but not enforced yet — no lesson-completion tracker
  // exists (same honesty caveat as ContentFile's display settings; needs a
  // learner-facing Lesson Player first).
  @Column({ default: false })
  requireLessonComplete: boolean;

  @Column({ default: false })
  preventBacktrack: boolean;

  // Certificates make sense for a course's certification exam, not for a
  // diagnostic pretest (e.g. a skill-gap assessment meant to feed a
  // development plan, not to certify anything) — defaults true so every
  // existing quiz keeps issuing certificates exactly as before.
  @Column({ default: true })
  issuesCertificate: boolean;

  // Workflow 29 (การออก Certificate) ขั้นตอน "ตรวจ Manager Approval ถ้ากำหนด"
  // — opt-in per course, defaults false so every existing quiz keeps issuing
  // certificates exactly as before. When true, the cert gate (see
  // QuizService.submit()/PracticalService.maybeIssueCertificate) also
  // requires a ManagerCourseEvaluation row (Workflow 27/28) to exist for
  // this learner+course before issuing — reuses that existing evaluation
  // record rather than adding a separate approval flag/table.
  @Column({ default: false })
  requireManagerApproval: boolean;

  // After this many attempts, QuizService.submit() force-reveals the correct
  // answers/explanations for that submission, on top of whatever
  // showAnswersAfter already does. NOTE: there is no automatic chapter reset
  // tied to this anymore — the only reset is the learner's own
  // self-service "รีเซ็ตบทเรียนของฉัน" button (content.controller.ts's
  // POST /chapters/reset). Defaults to 3 (not null/disabled) since this is
  // meant to be the standard retry behavior, not an opt-in per course.
  @Column({ default: 3 })
  revealAnswersAfterAttempts: number;

  // Governs which attempt COUNT revealAnswersAfterAttempts is compared
  // against, not a reveal-vs-no-reveal toggle: true (default) counts
  // attempts since the learner's last self-service reset (same boundary as
  // submit()'s maxAttempts check) — so pressing "รีเซ็ตบทเรียนของฉัน" makes
  // an earlier reveal disappear again until they reach the threshold on the
  // fresh attempt count. false counts lifetime attempts instead, so once
  // revealed, the answer key stays revealed even across resets — useful for
  // a diagnostic pretest where you still want SOME retry-until-reveal
  // behavior without ever explicitly gating it on their reset button.
  @Column({ default: true })
  revealAnswersOnAutoReset: boolean;

  @Column({ default: false })
  isScenarioBased: boolean;

  // Question-set size for the multi-set rotation (see
  // QuizService.pickQuestionSetRange) — one random block of this size is
  // shown per attempt when questions.length is an exact multiple of this
  // value; otherwise treated as one single set spanning everything
  // (unchanged legacy behavior). Defaults to 20 (the 15 NDPP courses'
  // native set size); ENG-PRETEST sets this to 30 to match its 6-domain x
  // 5-question structure instead of being forced into 20-question blocks
  // that would split a skill domain across sets.
  @Column({ default: 20 })
  questionsPerSet: number;

  // Workflow 16 (การสร้างแบบทดสอบ), ขั้นตอน 12 "Publish Assessment" — gates
  // getForLearner()/startAttempt() (draft quizzes act as if no quiz exists
  // yet, same contract those already use for a course with none configured).
  // Defaults to "published" so every quiz that existed before this column
  // was added keeps working exactly as before (same reasoning as
  // CourseStatus defaulting to "published" when it was introduced — see
  // course-meta.entity.ts); only a genuinely NEW quiz (no existing row yet)
  // gets defaulted to "draft" by QuizService.upsertForCourse, requiring an
  // explicit Publish action before learners can see it.
  @Column({ type: "enum", enum: ["draft", "published"], default: "published" })
  status: QuizPublishStatus;

  // ระดับการป้องกันหน้าทำข้อสอบ: off = ไม่มี, light = ลายน้ำ + บล็อกคัดลอก/พิมพ์ +
  // บันทึกเหตุการณ์, full = light + แสดงทีละข้อ/เต็มจอ (ยังไม่เปิดใช้ในขั้นนี้)
  // ค่าเริ่มต้น light ใช้กับข้อสอบเดิมทุกชุด; วิชา PDPA ถูกบังคับเป็น off ที่ฝั่ง service
  @Column({ type: "varchar", length: 10, default: "light" })
  protectionLevel: QuizProtectionLevel;

  // เวลาต่อข้อ (วินาที) ใช้เฉพาะข้อสอบระดับ "full" — หมดเวลาแล้วข้ามไปข้อถัดไปโดยไม่ตอบข้อนั้น
  // null = ไม่จำกัดเวลาต่อข้อ (ยังคงมีเวลารวมทั้งชุดตาม timeLimitMinutes ถ้าตั้งไว้)
  @Column({ type: "int", nullable: true })
  secondsPerQuestion?: number | null;
}
