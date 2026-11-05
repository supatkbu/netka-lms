import { attemptCounts, attemptPassRate, firstAttemptPassRate } from "./exam-metrics";

const at = (userId: string, courseId: string, passed: boolean, day: number) => ({
  userId,
  courseId,
  passed,
  attemptedAt: new Date(Date.UTC(2026, 9, day)),
});

// Patiphat / NDPP100 from the 2026-10-19 UI test: 3 attempts, 1 pass, 2 fail.
const patiphat = [at("p", "NDPP100", true, 1), at("p", "NDPP100", false, 2), at("p", "NDPP100", false, 3)];

describe("exam-metrics", () => {
  it("counts failed attempts in the headline pass rate", () => {
    expect(attemptCounts(patiphat)).toEqual({ total: 3, passed: 1, failed: 2 });
    expect(attemptPassRate(patiphat)).toBe(33.3);
  });

  it("first-attempt rate looks only at each user×course's earliest attempt, whatever the input order", () => {
    const rows = [...patiphat].reverse().concat(at("q", "NDPP100", false, 1), at("q", "NDPP100", true, 2));
    expect(firstAttemptPassRate(rows)).toBe(50); // p passed first, q failed first
  });

  it("returns null (not 0) when there are no attempts", () => {
    expect(attemptPassRate([])).toBeNull();
    expect(firstAttemptPassRate([])).toBeNull();
  });
});
