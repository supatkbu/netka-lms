// Programs are linked to courses by CourseMeta.tag. The program id is typed by
// an admin and the tag by whoever created the course, so they can differ only
// in letter case (program "pmp" vs tag "PMP") — which made PMP count 0 courses.
// Always compare through sameProgramKey.
export const sameProgramKey = (a: string | undefined | null, b: string | undefined | null): boolean =>
  (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

export function countProgramCourses(
  programIds: string[],
  courses: { tag?: string | null; status?: string | null }[]
): Map<string, { total: number; published: number }> {
  const result = new Map<string, { total: number; published: number }>();
  for (const id of programIds) {
    const mine = courses.filter((c) => sameProgramKey(c.tag, id));
    result.set(id, { total: mine.length, published: mine.filter((c) => c.status === "published").length });
  }
  return result;
}
