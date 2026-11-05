// One definition of "ผู้เรียนที่มีกิจกรรม" (active learner) for every dashboard and report.
// A person is active in a window when, inside it, they did at least one of:
//   - took an exam attempt
//   - completed a lesson
//   - logged learning time (seconds > 0)
// Having an enrolment alone does NOT make someone active (decision 2026-10-20: the executive
// dashboard used to count enrolled people, which disagreed with the reports).

export interface ActivitySources {
  attempts: { userId: string; attemptedAt: Date }[];
  lessonCompletions: { userId: string; completedAt: Date }[];
  learningTime: { userId: string; learningDate: string; seconds: number }[];
}

/** [from, to): `from = null` means "since the beginning". */
export const inActivityWindow = (d: Date | undefined | null, from: Date | null, to: Date): boolean =>
  !!d && (!from || d >= from) && d < to;

export function activeLearnerIds(src: ActivitySources, from: Date | null, to: Date): Set<string> {
  const ids = new Set<string>();
  for (const a of src.attempts) if (inActivityWindow(a.attemptedAt, from, to)) ids.add(a.userId);
  for (const p of src.lessonCompletions) if (inActivityWindow(p.completedAt, from, to)) ids.add(p.userId);
  for (const t of src.learningTime) {
    if (t.seconds > 0 && inActivityWindow(new Date(`${t.learningDate}T12:00:00+07:00`), from, to)) ids.add(t.userId);
  }
  return ids;
}
