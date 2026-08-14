import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from "typeorm";
import { QuestionType } from "./quiz.entity";

export interface PresentedQuestion {
  questionText: string;
  questionType?: QuestionType;
  points: number;
  choiceOrder: number[];
  choices: string[];
}

// In-progress QuizAttempt — created when a learner starts a quiz
// (QuizService.startAttempt) and updated on every autosaved answer, so a
// refresh/closed tab doesn't lose answers already picked, and a
// half-finished attempt is visible instead of only ever existing in React
// state. Consumed (deleted) once QuizService.submit() turns it into a real
// QuizAttempt row; one row per user+course, so reopening the quiz before
// submitting just resumes the same draft rather than reshuffling a new one.
@Entity("quiz_attempt_drafts")
@Unique(["userId", "courseId"])
export class QuizAttemptDraft {
  @PrimaryGeneratedColumn("uuid")
  draftId: string;

  @Column()
  userId: string;

  @Column()
  courseId: string;

  // The exact question/choice order handed back when this attempt began,
  // frozen for the lifetime of the draft — resuming after a refresh must
  // show the SAME randomized order the learner was already answering, not
  // a fresh shuffle that would silently invalidate answers already picked.
  @Column({ type: "jsonb" })
  questionOrder: number[];

  @Column({ type: "jsonb" })
  presentedQuestions: PresentedQuestion[];

  // Sparse map keyed by DISPLAY index (position within presentedQuestions,
  // i.e. what the frontend's `answers` array uses) -> chosen display choice
  // index. Only answered questions are present.
  @Column({ type: "jsonb", default: () => "'{}'" })
  answers: Record<number, number>;

  @CreateDateColumn()
  startedAt: Date;

  @UpdateDateColumn()
  lastSavedAt: Date;
}
