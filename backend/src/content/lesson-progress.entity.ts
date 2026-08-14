import { Column, CreateDateColumn, Entity, PrimaryColumn } from "typeorm";

// Real per-Lesson completion, one level below ChapterProgress — added so
// Lesson.completionRule (Workflow 11) has something to actually enforce
// against. markChapterComplete now requires every Lesson in that Chapter to
// have a row here first (see content.service.ts), instead of the Chapter's
// manual "mark complete" button being the only real gate that existed
// before this.
@Entity("lesson_progress")
export class LessonProgress {
  @PrimaryColumn()
  userId: string;

  @PrimaryColumn()
  lessonId: string;

  @Column()
  chapterId: string;

  @Column()
  courseId: string;

  @CreateDateColumn()
  completedAt: Date;
}
