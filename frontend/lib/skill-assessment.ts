export type SkillEvidenceStatus = "strong" | "partial" | "gap" | "insufficient";
export type SkillSnapshotEntry = { skill: string; subSkill: string; correct: boolean; weight?: number };
export type SkillEvidenceGroup = { skill: string; subSkill: string; correct: number; total: number; percentage: number; status: SkillEvidenceStatus };

export const SKILL_STATUS_LABEL: Record<SkillEvidenceStatus, string> = {
  strong: "มีทักษะ", partial: "มีบางส่วน", gap: "ยังขาด", insufficient: "ข้อมูลไม่พอ",
};

export function groupAttemptEvidence(entries: SkillSnapshotEntry[] | null | undefined): SkillEvidenceGroup[] {
  const groups = new Map<string, { skill: string; subSkill: string; correct: number; total: number }>();
  for (const entry of entries ?? []) {
    const skill = entry.skill?.trim();
    const subSkill = entry.subSkill?.trim();
    if (!skill || !subSkill) continue;
    const key = `${skill}\u0000${subSkill}`;
    const group = groups.get(key) ?? { skill, subSkill, correct: 0, total: 0 };
    group.total += 1;
    if (entry.correct) group.correct += 1;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => a.skill.localeCompare(b.skill, "th") || a.subSkill.localeCompare(b.subSkill, "th")).map((group) => {
    const status: SkillEvidenceStatus = group.total < 2 ? "insufficient" : group.correct === group.total ? "strong" : group.correct === 0 ? "gap" : "partial";
    return { ...group, percentage: Math.round((group.correct / group.total) * 100), status };
  });
}
