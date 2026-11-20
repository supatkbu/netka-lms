import { describe, expect, it } from "vitest";
import { memberSkillGap } from "./member-gap";
import type { TeamSkillRow } from "@/lib/api";

const sk = (skillName: string, level: number, targetLevel: number | null, passed: boolean) =>
  ({ skillName, layer: "department", level, targetLevel, passed, stale: false, basis: "learning" }) as TeamSkillRow["skills"][number];
const row = (over: Partial<TeamSkillRow>): TeamSkillRow =>
  ({ userId: "u", userDisplayName: "u", verificationStatus: "POLICY_APPLIED", ready: null, skills: [], ...over }) as TeamSkillRow;

describe("memberSkillGap", () => {
  it("is unavailable without a row or without an applied policy", () => {
    expect(memberSkillGap(undefined).state).toBe("unavailable");
    const r = memberSkillGap(row({ verificationStatus: "UNVERIFIED", unavailableReason: "no dept" }));
    expect(r).toMatchObject({ state: "unavailable", tooltip: "no dept" });
  });

  it("reports on-target when every targeted skill passed", () => {
    expect(memberSkillGap(row({ skills: [sk("A", 3, 3, true), sk("B", 2, 2, true)] }))).toMatchObject({ state: "on-target", label: "ถึงเป้า", total: 2 });
  });

  it("counts the missing skills and ranks the biggest gap first", () => {
    const r = memberSkillGap(row({ skills: [sk("A", 2, 3, false), sk("B", 0, 3, false), sk("C", 3, 3, true), sk("D", 1, null, false)] }));
    expect(r).toMatchObject({ state: "has-gap", label: "ขาด 2/3 ทักษะ", tone: "red", total: 3 });
    expect(r.missing.map((m) => m.skillName)).toEqual(["B", "A"]);
  });
});
