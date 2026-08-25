// Legacy compatibility only. Synthetic employee-level HR scores are disabled.
// Consumers must render an unavailable state until certified evidence and an
// approved aggregation/target policy are available.
export const IS_MOCK = true;

import { SkillProfile } from "./types";

export function buildMockProfile(
  employeeId: string,
  employeeName: string,
  department?: string,
  position?: string
): SkillProfile {
  return { employeeId, employeeName, department, position, areas: [], evidenceBySkill: {}, isMock: true };
}
