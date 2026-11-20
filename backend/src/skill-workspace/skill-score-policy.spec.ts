import { buildProfile, COMMON_KNOWLEDGE_SKILLS, computeSkillLevels, learningLevelFor, scoreToLevel, SkillPolicy, WorkspaceEvidence } from "./skill-score-policy";

const NOW = new Date("2026-10-05T00:00:00Z");
const policy: SkillPolicy = {
  department: "Project Delivery",
  passScore: 60, // L3
  requiredCovered: 2,
  reassessMonths: 12,
  managerWeight: 40,
  mustHave: ["Scope", "Risk"],
};
const ev = (over: Partial<WorkspaceEvidence>): WorkspaceEvidence => ({
  evidenceId: Math.random().toString(36),
  employeeId: "u1",
  skillName: "Scope",
  source: "course",
  label: "x",
  score: 100,
  weight: 1,
  occurredAt: "2026-09-01T00:00:00Z",
  courseLevel: "101",
  derived: true,
  ...over,
});

describe("scoreToLevel", () => {
  it("maps 0–100 to L0–L5 in steps of 20", () => {
    expect([0, 19, 20, 59, 60, 79, 80, 100].map(scoreToLevel)).toEqual([0, 0, 1, 2, 3, 3, 4, 5]);
  });
});

describe("learningLevelFor", () => {
  it("L1 for a passed 101 course, L2 with ≥80% on the skill's questions, L3 for a 201 course", () => {
    expect(learningLevelFor([ev({})]).level).toBe(1);
    expect(learningLevelFor([ev({}), ev({ source: "quiz", score: 85, weight: 5 })]).level).toBe(2);
    expect(learningLevelFor([ev({ courseLevel: "201" })]).level).toBe(3);
  });

  it("L3 comes from a passed 201+ course without needing a practical, and learning alone never exceeds L3", () => {
    expect(learningLevelFor([ev({ courseLevel: "301" })]).level).toBe(3);
    expect(learningLevelFor([ev({ courseLevel: "201" }), ev({ source: "practical", score: 40 })]).level).toBe(3);
    expect(learningLevelFor([ev({ courseLevel: "101" }), ev({ source: "practical", score: 100 })]).level).toBe(1);
    expect(learningLevelFor([ev({ courseLevel: "501" }), ev({ source: "practical", score: 100 }), ev({ source: "external", score: 100 })]).level).toBe(3);
  });

  it("one quiz alone gives at most L1 — a single perfect quiz no longer means full proficiency", () => {
    expect(learningLevelFor([ev({ source: "quiz", score: 100, courseLevel: undefined })]).level).toBe(1);
    expect(learningLevelFor([ev({ source: "quiz", score: 70, courseLevel: undefined })]).level).toBe(0);
  });
});

describe("buildProfile", () => {
  it("combines core (L2), department must-haves (policy target), management for managers and position targets", () => {
    const profile = buildProfile(policy, { isManager: true, positionTargets: new Map([["Scope", 4], ["Docker", 3]]) });
    const byName = new Map(profile.map((p) => [p.skillName, p]));
    expect(byName.get("PDPA Legal Knowledge")).toEqual({ skillName: "PDPA Legal Knowledge", layer: "core", targetLevel: 2 });
    expect(byName.get("Risk")).toEqual({ skillName: "Risk", layer: "department", targetLevel: 3 });
    expect(byName.get("Scope")).toEqual({ skillName: "Scope", layer: "role", targetLevel: 4 }); // higher target, more specific layer
    expect(byName.get("Coaching")?.layer).toBe("management");
    expect(byName.get("Docker")?.targetLevel).toBe(3);
    expect(buildProfile(policy, { isManager: false }).some((p) => p.layer === "management")).toBe(false);
  });
});

describe("computeSkillLevels", () => {
  const profile = buildProfile(policy, { isManager: false });

  it("uses the latest manager evaluation as the final level, learning otherwise", () => {
    const result = computeSkillLevels(
      [
        ev({ skillName: "Scope", courseLevel: "201" }),
        ev({ skillName: "Scope", source: "manager", score: 40, occurredAt: "2026-05-01T00:00:00Z" }),
        ev({ skillName: "Scope", source: "manager", score: 85, occurredAt: "2026-09-20T00:00:00Z" }),
        ev({ skillName: "Risk", courseLevel: "101" }),
      ],
      policy,
      profile,
      NOW
    );
    const scope = result.skills.find((s) => s.skillName === "Scope")!;
    expect(scope).toMatchObject({ level: 4, basis: "manager", managerLevel: 4, learningLevel: 3, targetLevel: 3, passed: true });
    const risk = result.skills.find((s) => s.skillName === "Risk")!;
    expect(risk).toMatchObject({ level: 1, basis: "learning", passed: false });
    expect(result).toMatchObject({ passedCount: 1, mustHaveMissing: ["Risk"], ready: false });
  });

  it("keeps profile skills with no evidence at L0 and flags stale evidence instead of dropping it", () => {
    const result = computeSkillLevels([ev({ skillName: "Risk", source: "manager", score: 60, occurredAt: "2025-01-01T00:00:00Z" })], policy, profile, NOW);
    expect(result.skills.find((s) => s.skillName === "Scope")).toMatchObject({ level: 0, basis: "none", evidenceCount: 0, stale: false });
    expect(result.skills.find((s) => s.skillName === "Risk")).toMatchObject({ level: 3, stale: true, passed: true });
    expect(result.coreMissing).toEqual(["PDPA Legal Knowledge", "Cybersecurity Awareness", "NDPP Product Overview", "Cross-team"]);
  });

  it("is ready when every must-have reaches its target", () => {
    const result = computeSkillLevels(
      [ev({ skillName: "Scope", source: "manager", score: 60 }), ev({ skillName: "Risk", source: "manager", score: 80 })],
      policy,
      profile,
      NOW
    );
    expect(result).toMatchObject({ passedCount: 2, mustHaveMissing: [], ready: true });
  });
});

describe("common knowledge skills and the L3 quiz guard", () => {
  const common = COMMON_KNOWLEDGE_SKILLS[0];
  const deptPolicy: SkillPolicy = { department: "Accounting", passScore: 60, requiredCovered: 1, reassessMonths: 12, managerWeight: 40, mustHave: ["Tax Compliance", common, "PDPA Legal Knowledge"] };

  it("measures the shared PDPA/NDPP set as core L2 instead of department L3", () => {
    const profile = buildProfile(deptPolicy, { isManager: false });
    const byName = new Map(profile.map((p) => [p.skillName, p]));
    expect(byName.get(common)).toEqual({ skillName: common, layer: "core", targetLevel: 2 });
    expect(byName.get("Tax Compliance")).toEqual({ skillName: "Tax Compliance", layer: "department", targetLevel: 3 });
  });

  it("does not let the shared set block department readiness", () => {
    const profile = buildProfile(deptPolicy, { isManager: false });
    const result = computeSkillLevels([ev({ skillName: "Tax Compliance", courseLevel: "201" })], deptPolicy, profile, NOW);
    expect(result.mustHaveMissing).toEqual([]);
    expect(result).toMatchObject({ passedCount: 1, ready: true });
    expect(result.coreMissing).toContain(common); // the gap is still visible per person
  });

  it("caps at L2 when a quiz exists for the skill and is below 80%, otherwise a 201+ course gives L3", () => {
    expect(learningLevelFor([ev({ courseLevel: "201" }), ev({ source: "quiz", score: 60, weight: 5 })]).level).toBe(2);
    expect(learningLevelFor([ev({ courseLevel: "201" }), ev({ source: "quiz", score: 85, weight: 5 })]).level).toBe(3);
    expect(learningLevelFor([ev({ courseLevel: "201" })]).level).toBe(3);
  });
});
