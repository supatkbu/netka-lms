// Single source of truth for exam pass-rate numbers. Every dashboard, report
// and export must call these instead of re-deriving the figure, so the same
// attempts always give the same number.
//
// Definitions:
//  - attemptPassRate:      passed attempts / all attempts (every attempt counts,
//                          failed retakes included). The headline "อัตราสอบผ่าน".
//  - firstAttemptPassRate: of each user×course's earliest attempt, the share that
//                          passed. Shown separately as "ผ่านตั้งแต่ครั้งแรก".
//  - attemptCounts:        raw passed / failed attempt counts behind the rate.
// A rate over zero attempts is null ("no data"), never 0.

export interface ExamAttemptLike {
  userId: string;
  courseId: string;
  passed: boolean;
  attemptedAt: Date;
}

const toPct = (n: number, d: number): number | null => (d > 0 ? Math.round((n / d) * 1000) / 10 : null);

export function attemptCounts(attempts: ExamAttemptLike[]) {
  const passed = attempts.filter((a) => a.passed).length;
  return { total: attempts.length, passed, failed: attempts.length - passed };
}

export function attemptPassRate(attempts: ExamAttemptLike[]): number | null {
  return toPct(attempts.filter((a) => a.passed).length, attempts.length);
}

export function firstAttemptPassRate(attempts: ExamAttemptLike[]): number | null {
  const first = new Map<string, ExamAttemptLike>();
  for (const a of attempts) {
    const key = `${a.userId}::${a.courseId}`;
    const cur = first.get(key);
    if (!cur || a.attemptedAt < cur.attemptedAt) first.set(key, a);
  }
  const firsts = [...first.values()];
  return toPct(firsts.filter((a) => a.passed).length, firsts.length);
}
