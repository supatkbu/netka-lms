import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// Real history of every chapter-progress reset — both the automatic
// 3-strikes reveal+reset (see quiz.service.ts submit()) and any future
// manual admin reset (see ContentController.resetChapterProgress). Kept as
// its own append-only log (not just overwriting ChapterProgress) so the
// Manager Dashboard can show real "how many times reset" history per
// learner instead of only the current, post-reset state.
@Entity("learning_reset_logs")
export class LearningResetLog {
  @PrimaryGeneratedColumn("uuid")
  resetLogId: string;

  @Column()
  userId: string;

  @Column()
  courseId: string;

  @Column()
  reason: "quiz_failed_3_attempts" | "manual_admin" | "self_service";

  // Only meaningful for the automatic quiz-triggered reason above — a
  // manual admin reset isn't counting attempts toward anything.
  @Column({ nullable: true })
  attemptCountAtReset?: number;

  @CreateDateColumn()
  resetAt: Date;
}
