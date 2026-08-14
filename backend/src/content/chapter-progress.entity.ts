import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from "typeorm";

// Real per-user chapter completion — the "learner-facing Lesson Player"
// that quiz.entity.ts's requireLessonComplete comment says doesn't exist
// yet. Completion is an explicit learner action ("ทำเครื่องหมายว่าเรียนจบบทนี้"),
// not inferred watch-time/scroll-tracking — same honesty tradeoff as the
// rest of this app: a real, disclosed self-report rather than fabricated
// engagement metrics.
@Entity("chapter_progress")
@Index(["userId", "chapterId"], { unique: true })
export class ChapterProgress {
  @PrimaryGeneratedColumn("uuid")
  progressId: string;

  @Column()
  userId: string;

  @Column()
  chapterId: string;

  @Column()
  courseId: string;

  @CreateDateColumn()
  completedAt: Date;
}
