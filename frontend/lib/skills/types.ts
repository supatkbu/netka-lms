// Skill Workspace (/admin/skill-workspace) — pure type definitions, no React
// and no backend coupling here (SkillWorkspaceData/SkillEvidence etc. that
// actually match the backend response shape live in lib/api.ts — these types
// are the page's own internal view-model, built either from real API data or
// from mock.ts).

export type EvidenceSource = "quiz" | "practical" | "course" | "manager" | "external";

export interface SkillEvidenceItem {
  source: EvidenceSource;
  label: string;
  score: number; // 0-100
  weight: number; // 0-100 — how much this one piece of evidence counts toward the blended score
  occurredAt: string; // ISO date
}

// One axis of the radar chart.
export interface SkillArea {
  skillName: string;
  category?: string;
  score: number; // 0-100 — current blended proficiency
  targetLevel: number; // 0-100 — what "done" looks like for this person's position/department
}

export interface SkillProfile {
  employeeId: string;
  employeeName: string;
  department?: string;
  position?: string;
  areas: SkillArea[];
  evidenceBySkill: Record<string, SkillEvidenceItem[]>;
  isMock: boolean;
}

// "ลำดับความสำคัญ" — a single skill gap ranked by how urgent it is to close.
export interface PriorityItem {
  skillName: string;
  score: number;
  targetLevel: number;
  gap: number; // targetLevel - score, floored at 0
  reason: string; // ทำไมถึงติดอันดับนี้ — human-readable, not just the number
  suggestedAction: string;
}

// "อันไม่ล็อก" — what becomes possible once a skill crosses a threshold.
export interface UnlockItem {
  skillName: string;
  thresholdScore: number;
  currentScore: number;
  unlocked: boolean;
  unlocksLabel: string; // งาน/บทบาทที่ทำได้เมื่อถึงเกณฑ์นี้
}

// For future team-level views (engine.ts's teamDistribution/findMentor/
// groupTrainingCost/coverage) — a minimal per-employee shape, not the full
// SkillProfile, so those functions don't need to know about evidence/mock.
export interface TeamMemberSkill {
  employeeId: string;
  employeeName: string;
  department?: string;
  skillName: string;
  score: number;
}
