import { BadRequestException } from "@nestjs/common";

// KPI is an expected-result measure owned by the role/capability model. It is
// not employee skill evidence. Keep this check centralized so legacy KPI rows
// can be quarantined consistently without deleting or migrating real data.
const KPI_SEMANTIC_PATTERN = /(?:\bkpis?\b|key\s+performance\s+indicators?|\u0e15\u0e31\u0e27\u0e0a\u0e35\u0e49\u0e27\u0e31\u0e14)/iu;

export function isKpiSemanticSkill(value: string | null | undefined): boolean {
  return KPI_SEMANTIC_PATTERN.test(value?.trim() ?? "");
}

export function assertSkillSemantic(value: string): void {
  if (isKpiSemanticSkill(value)) {
    throw new BadRequestException("KPI is a job result measure, not a skill. Map it to an approved capability and skill instead.");
  }
}
