import { EvidenceSource } from "./types";

// No HR/L&D evidence aggregation, target, mentor, coverage, or work-unlock
// policy has completed the required governance gate. These values therefore
// fail closed and must not be presented as employee capability decisions.
export const SKILL_POLICY_STATUS = "UNVERIFIED" as const;

export const EVIDENCE_WEIGHT: Record<EvidenceSource, number> = {
  quiz: 0,
  practical: 0,
  course: 0,
  manager: 0,
  external: 0,
};

export const DEPARTMENT_RULES_DEFAULT = {
  passScore: 101,
  requiredCovered: Number.MAX_SAFE_INTEGER,
  reassessMonths: Number.MAX_SAFE_INTEGER,
  managerWeight: 0,
};

export const MENTOR_RULE = {
  topPercentile: 0,
  minScore: 101,
  maxMentees: 0,
};

export const GROUP_TRAINING_MIN_HEADCOUNT = Number.MAX_SAFE_INTEGER;

export const UNLOCKS: { skillName: string; thresholdScore: number; unlocksLabel: string }[] = [];
