import { describe, expect, it } from "vitest";
import { buildMockProfile } from "./mock";
import { EVIDENCE_WEIGHT, SKILL_POLICY_STATUS, UNLOCKS } from "./rules";

describe("skill policy safety", () => {
  it("never generates synthetic employee skill scores", () => {
    const profile = buildMockProfile("employee-1", "Example Employee", "Engineering", "Engineer");
    expect(profile.areas).toEqual([]);
    expect(profile.evidenceBySkill).toEqual({});
    expect(profile.isMock).toBe(true);
  });

  it("fails closed while evidence and work-unlock policy is unverified", () => {
    expect(SKILL_POLICY_STATUS).toBe("UNVERIFIED");
    expect(Object.values(EVIDENCE_WEIGHT).every((weight) => weight === 0)).toBe(true);
    expect(UNLOCKS).toEqual([]);
  });
});
