import { computeSkillScores, SkillPolicy, WorkspaceEvidence } from "./skill-score-policy";

const NOW = new Date("2026-10-02T00:00:00Z");
const policy: SkillPolicy = {
  department: "Solution",
  passScore: 65,
  requiredCovered: 2,
  reassessMonths: 12,
  managerWeight: 40,
  mustHave: ["Networking"],
};
const ev = (over: Partial<WorkspaceEvidence>): WorkspaceEvidence => ({
  evidenceId: Math.random().toString(36),
  employeeId: "u1",
  skillName: "Networking",
  source: "quiz",
  label: "x",
  score: 80,
  weight: 1,
  occurredAt: "2026-09-01T00:00:00Z",
  derived: true,
  ...over,
});

describe("computeSkillScores", () => {
  it("blends latest manager evaluation with the mean of learning components by managerWeight", () => {
    const result = computeSkillScores(
      [
        ev({ source: "quiz", score: 80, weight: 3 }),
        ev({ source: "quiz", score: 40, weight: 1 }), // weighted quiz = 70
        ev({ source: "course", score: 100, weight: 50 }), // course = 50
        ev({ source: "manager", score: 50, occurredAt: "2026-05-01T00:00:00Z" }),
        ev({ source: "manager", score: 90, occurredAt: "2026-09-15T00:00:00Z" }), // latest wins
      ],
      policy,
      NOW
    );
    const skill = result.skills[0];
    expect(skill.components).toEqual({ quiz: 70, course: 50 });
    expect(skill.learningScore).toBe(60);
    expect(skill.managerScore).toBe(90);
    expect(skill.score).toBe(72); // 0.4*90 + 0.6*60
    expect(skill.basis).toBe("blended");
    expect(skill.passed).toBe(true);
  });

  it("ignores evidence older than reassessMonths and caps course weight at 100", () => {
    const result = computeSkillScores(
      [
        ev({ source: "manager", score: 100, occurredAt: "2025-01-01T00:00:00Z" }),
        ev({ source: "course", weight: 70 }),
        ev({ source: "course", weight: 60 }),
      ],
      policy,
      NOW
    );
    expect(result.skills[0]).toMatchObject({ basis: "learning_only", managerScore: null, score: 100 });
  });

  it("is ready only when enough skills pass and every must-have skill passes", () => {
    const evidence = [
      ev({ skillName: "Networking", source: "manager", score: 60 }),
      ev({ skillName: "Linux", source: "manager", score: 90 }),
      ev({ skillName: "Python", source: "manager", score: 70 }),
    ];
    const notReady = computeSkillScores(evidence, policy, NOW);
    expect(notReady.passedCount).toBe(2);
    expect(notReady.mustHaveMissing).toEqual(["Networking"]);
    expect(notReady.ready).toBe(false);

    const ready = computeSkillScores(evidence, { ...policy, mustHave: ["Linux"] }, NOW);
    expect(ready.ready).toBe(true);
  });

  it("returns no skills when there is no evidence at all", () => {
    expect(computeSkillScores([], policy, NOW)).toMatchObject({ skills: [], passedCount: 0, ready: false });
  });
});
