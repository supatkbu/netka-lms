import { Column, Entity, PrimaryGeneratedColumn } from "typeorm";

export type KnowledgeCheckQuestionType = "Multiple Choice" | "True/False" | "Scenario";
export type KnowledgeCheckDifficulty = "easy" | "medium" | "hard";
export type KnowledgeCheckPublishStatus = "draft" | "published";

// Same per-question shape convention as QuizQuestion (quiz/quiz.entity.ts)
// and QuestionBankItem (question-bank/question-bank-item.entity.ts) — the
// lms-content-author pipeline's knowledge-check.json is already structurally
// identical to that (questionText/choices/correctIndex/questionType/
// difficulty). `explanation` is the one addition, optional, surfaced
// immediately after the learner answers (see the frontend
// KnowledgeCheckPanel) — there's no grading/points/skill-weight/tags/status/
// sourceQuestionId here because none of that applies to an ungraded,
// no-consequence mid-lesson self-check.
export interface KnowledgeCheckQuestion {
  questionText: string;
  choices: string[];
  correctIndex: number;
  questionType?: KnowledgeCheckQuestionType;
  difficulty?: KnowledgeCheckDifficulty;
  explanation?: string;
}

// One Knowledge Check per Lesson (lessonId is the real functional key,
// unique — same one-row-per-key shape as Quiz.courseId in quiz.entity.ts).
// Deliberately its OWN table rather than a `kind`/`placement` column bolted
// onto Quiz: Quiz is shaped entirely around a graded, gated, course-level
// exam — passScore, maxAttempts, timeLimitMinutes, randomizeQuestions/
// shuffleChoices, showAnswersAfter, keepBestScore, issuesCertificate,
// requireManagerApproval, revealAnswersAfterAttempts, questionsPerSet... —
// none of which apply to an ungraded, per-Lesson, mid-content self-check
// (answer a question, see immediately if you were right, move on). Adding a
// `placement` enum to Quiz would still leave ~20 of its ~25 columns
// permanently null/unused for every INLINE_CHECK row, and would drag in
// QuizAttempt/QuizAttemptDraft/certificate-issuing/manager-approval
// machinery (see quiz.module.ts's imports) that a Knowledge Check has no
// business touching. This table only reuses what's actually shared: the
// question shape itself (see KnowledgeCheckQuestion above) and the same
// draft/published gate Quiz.status already uses.
@Entity("knowledge_checks")
export class KnowledgeCheck {
  @PrimaryGeneratedColumn("uuid")
  knowledgeCheckId: string;

  @Column({ unique: true })
  lessonId: string;

  // Organizational only (mirrors Quiz.chapterId/courseId) — not a lookup
  // key, just carried along so an admin list view doesn't need a
  // Lesson -> Chapter -> Course join every time it wants to show which
  // course a Knowledge Check belongs to.
  @Column({ nullable: true })
  courseId?: string;

  // Maps to the content-pipeline's `topic` field (see
  // knowledge-check.controller.ts's UpsertKnowledgeCheckDto) — same
  // "authored metadata, organizational only" role as Quiz.title.
  @Column({ nullable: true })
  title?: string;

  @Column({ type: "jsonb" })
  questions: KnowledgeCheckQuestion[];

  // Publish gate — same convention as Quiz.status (quiz.entity.ts): a
  // 'draft' Knowledge Check acts as "none exists yet" for the learner-facing
  // GET (see KnowledgeCheckService.getForLearner), so an admin — or a future
  // lms-lesson-importer run — can stage questions before they go live.
  // Defaults to 'draft' since every row here is new (no pre-existing data to
  // stay backward-compatible with, unlike Quiz.status's 'published' default).
  @Column({ type: "enum", enum: ["draft", "published"], default: "draft" })
  status: KnowledgeCheckPublishStatus;
}
