import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// The QUIZ_ATTEMPT entity from the ER Diagram (see CLAUDE.md) — one row per
// submission, so the Retry Loop (Section 1) has a real history to show,
// not just the enrollment's current pass/fail state.
@Entity("quiz_attempts")
export class QuizAttempt {
  @PrimaryGeneratedColumn("uuid")
  quizAttemptId: string;

  @Column()
  userId: string;

  @Column()
  courseId: string;

  @Column()
  enrollmentId: string;

  @Column({ type: "float" })
  score: number;

  @Column()
  passed: boolean;

  // Which question set (0-indexed) this attempt was presented, so the next
  // getForLearner() call can avoid handing back the same set twice in a
  // row (see QuizService.pickQuestionSetRange). Null for single-set quizzes
  // and for attempts made before this existed.
  @Column({ type: "int", nullable: true })
  setIndex: number | null;

  // Per-question skill/sub-skill result for this attempt (only for
  // questions that actually carry a `skill` tag — most existing quizzes'
  // questions don't, and are simply omitted here rather than faking an
  // entry). Powers the real "จุดเด่น/ยังขาด" skill summary — aggregated
  // across every attempt that has this populated, see
  // ProfileService.getSkillSummary.
  // `weight` (Workflow 20 step 7) defaults to the question's points (then 1)
  // at write time — see QuizService.submit — so it's always present on rows
  // written after this field existed; older rows simply have it undefined,
  // which SkillGapService.aggregateQuizRatio treats the same as weight 1.
  @Column({ type: "jsonb", nullable: true })
  skillBreakdown: { skill: string; subSkill: string; correct: boolean; weight?: number }[] | null;

  // Per-question snapshot of every presented question (text, choices, what
  // the learner picked, correct answer) so an admin can review the attempt
  // item by item even after the quiz is edited. Null for attempts made
  // before this existed — those cannot be reconstructed.
  @Column({ type: "jsonb", nullable: true })
  answerDetail:
    | {
        no: number;
        questionText: string;
        choices: string[];
        selectedIndex: number | null;
        correctIndex: number;
        correct: boolean;
        points: number;
      }[]
    | null;

  // How many times the learner's browser tab/window lost focus while this
  // attempt was in progress (see frontend's visibilitychange/blur listener,
  // armed only between opening the quiz and submitting it) — a soft
  // integrity signal for a manager/admin to review, not an auto-fail: a
  // real learner can legitimately alt-tab once for an unrelated reason, so
  // this is recorded for visibility rather than used to block submission.
  // Null for attempts made before this existed.
  @Column({ type: "int", nullable: true })
  tabSwitchCount: number | null;

  @CreateDateColumn()
  attemptedAt: Date;
}
