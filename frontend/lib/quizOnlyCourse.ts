/**
 * A course can enter the exam-first experience only after lesson data has
 * loaded and every lesson is an exact Quiz lesson. Missing, empty, or
 * malformed data fails closed so ordinary course navigation is preserved.
 */
export function isQuizOnlyCourse(
  lessons: ReadonlyArray<{ type?: unknown }> | null | undefined,
): boolean {
  return Array.isArray(lessons) && lessons.length > 0 && lessons.every((lesson) => lesson.type === "Quiz");
}
