import { Column, Entity, PrimaryGeneratedColumn } from "typeorm";

// Full type list from Workflow 11 ("เลือกประเภท Lesson"). Video/Document/Slide
// also exist as ContentFile.contentType (a Lesson can hold several files of
// possibly-different types) — this field is the Lesson's own declared type,
// set at creation time, independent of what gets uploaded into it later.
// Quiz/Assignment here only record the AUTHORED type — the actual
// take-a-quiz / submit-an-assignment workflows still live in the separate
// Quiz and PracticalAssessment subsystems (course-scoped, not wired to a
// specific Lesson row yet). Same "captured for real, not fabricated as
// working" disclosure convention as role-tier.module.ts.
export const LESSON_TYPES = [
  "Video",
  "Document",
  "Slide",
  "Article",
  "Image",
  "Demo",
  "Lab",
  "Workshop",
  "Assignment",
  "Quiz",
  "ExternalLink",
] as const;
export type LessonType = (typeof LESSON_TYPES)[number];

// "กำหนด Completion Rule" (Workflow 11):
// - manual: learner clicks "mark complete" themselves (existing ChapterProgress behavior)
// - watch_percent: must reach completionThreshold% watched (video/slide)
// - quiz_score: must score >= completionThreshold% on the lesson's quiz
// - submit_required: must submit an assignment/lab deliverable
// - session_attendance: must have a real TrainingSessionBooking marked
//   "attended" for THIS lesson (ONSITE_TRAINING_SESSION_DESIGN.md §4.3) —
//   for Workshop lessons that require actually showing up to a real
//   onsite/blended round, not just self-attesting. See
//   ContentService.updateLessonProgress's "session_attendance" case.
export const COMPLETION_RULES = ["manual", "watch_percent", "quiz_score", "submit_required", "session_attendance"] as const;
export type CompletionRule = (typeof COMPLETION_RULES)[number];

@Entity("lessons")
export class Lesson {
  @PrimaryGeneratedColumn("uuid")
  lessonId: string;

  @Column()
  chapterId: string;

  @Column()
  title: string;

  @Column({ type: "enum", enum: LESSON_TYPES, default: "Video" })
  type: LessonType;

  // "กำหนดระยะเวลา" — estimated/target minutes to complete this Lesson.
  @Column({ nullable: true })
  durationMinutes?: number;

  @Column({ type: "enum", enum: COMPLETION_RULES, default: "manual" })
  completionRule: CompletionRule;

  // Meaning depends on completionRule: required watch % (watch_percent) or
  // required quiz score % (quiz_score). Unused for manual/submit_required.
  @Column({ nullable: true })
  completionThreshold?: number;

  @Column({ default: 0 })
  order: number;
}
