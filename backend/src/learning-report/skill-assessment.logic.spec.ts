import { aggregateSkillEvidence, evidenceStatus, latestAttempts } from "./skill-assessment.logic";

describe("skill assessment evidence", () => {
  it.each([
    [0, 2, "gap"],
    [1, 2, "partial"],
    [2, 2, "strong"],
    [1, 1, "insufficient"],
  ] as const)("classifies %s/%s as %s", (correct, total, expected) => {
    expect(evidenceStatus(correct, total)).toBe(expected);
  });

  it("groups the immutable snapshot by skill and sub-skill", () => {
    expect(aggregateSkillEvidence([
      { skill: "Network", subSkill: "DNS", correct: true },
      { skill: "Network", subSkill: "DNS", correct: false },
      { skill: "Security", subSkill: "Hardening", correct: false },
    ])).toEqual([
      { skill: "Network", subSkill: "DNS", correct: 1, total: 2, percentage: 50, status: "partial" },
      { skill: "Security", subSkill: "Hardening", correct: 0, total: 1, percentage: 0, status: "insufficient" },
    ]);
  });

  it("returns no evidence for null, empty, or malformed tags", () => {
    expect(aggregateSkillEvidence(null)).toEqual([]);
    expect(aggregateSkillEvidence([])).toEqual([]);
    expect(aggregateSkillEvidence([{ skill: " ", subSkill: "DNS", correct: false }])).toEqual([]);
  });

  it("selects one deterministic latest attempt per learner", () => {
    const attempts = [
      { quizAttemptId: "b", userId: "u1", attemptedAt: new Date("2026-01-02T00:00:00Z") },
      { quizAttemptId: "c", userId: "u1", attemptedAt: new Date("2026-01-02T00:00:00Z") },
      { quizAttemptId: "a", userId: "u1", attemptedAt: new Date("2026-01-01T00:00:00Z") },
      { quizAttemptId: "d", userId: "u2", attemptedAt: new Date("2026-01-03T00:00:00Z") },
    ];
    expect(latestAttempts(attempts).map((a) => a.quizAttemptId)).toEqual(["c", "d"]);
  });
});
