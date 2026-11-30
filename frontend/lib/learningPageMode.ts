import { isQuizOnlyCourse } from "./quizOnlyCourse";

export type LearningPageMode = "course-content" | "exam-first";

export function getLearningPageMode(
  lessons: ReadonlyArray<{ type?: unknown }> | null | undefined,
): LearningPageMode {
  return isQuizOnlyCourse(lessons) ? "exam-first" : "course-content";
}
