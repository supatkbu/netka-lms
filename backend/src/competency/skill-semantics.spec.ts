import { BadRequestException } from "@nestjs/common";
import { assertSkillSemantic, isKpiSemanticSkill } from "./skill-semantics";

describe("skill semantics", () => {
  it.each(["KPI", "KPIs", "KPI achievement", "Key Performance Indicator", "\u0e15\u0e31\u0e27\u0e0a\u0e35\u0e49\u0e27\u0e31\u0e14\u0e1c\u0e25\u0e07\u0e32\u0e19"])("quarantines KPI semantics: %s", (name) => {
    expect(isKpiSemanticSkill(name)).toBe(true);
    expect(() => assertSkillSemantic(name)).toThrow(BadRequestException);
  });

  it("allows a concrete skill", () => {
    expect(isKpiSemanticSkill("Root Cause Analysis")).toBe(false);
    expect(() => assertSkillSemantic("Root Cause Analysis")).not.toThrow();
  });
});
