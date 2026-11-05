// Total lesson minutes per course, so every screen can show the same
// "เวลาเรียนรวม" instead of the separately edited CourseMeta.hours.
export function sumLessonMinutesByCourse(
  chapters: { chapterId: string; courseId: string }[],
  lessons: { chapterId: string; durationMinutes?: number | null }[]
): Map<string, number> {
  const courseByChapter = new Map(chapters.map((c) => [String(c.chapterId), c.courseId]));
  const totals = new Map<string, number>();
  for (const l of lessons) {
    const courseId = courseByChapter.get(String(l.chapterId));
    if (!courseId) continue;
    totals.set(courseId, (totals.get(courseId) ?? 0) + (l.durationMinutes ?? 0));
  }
  return totals;
}
