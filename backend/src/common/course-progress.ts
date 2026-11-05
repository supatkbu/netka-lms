// One rule for "how far through this course is this learner" so the manager
// dashboard, manager reports and learning-results show the same number.
// enrollments.progressPercent is only written on completion, so an
// in-progress row reads null/0 however far the learner has got; the real
// figure is completed lessons / lessons in the course (lessonPercent, 0-100).
// This is the same rule LearningReportService.realProgress applies.
export function courseProgressPercent(status: string, storedPercent: number | null | undefined, lessonPercent: number): number {
  if (status === "passed") return 100;
  return Math.min(100, Math.max(storedPercent ?? 0, Math.round(lessonPercent)));
}
