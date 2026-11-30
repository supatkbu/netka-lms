export type SkillEvidenceStatus = "strong" | "partial" | "gap" | "insufficient";

export interface SkillSnapshotEntry {
  skill: string;
  subSkill: string;
  correct: boolean;
  weight?: number;
}

export interface SkillEvidenceGroup {
  skill: string;
  subSkill: string;
  correct: number;
  total: number;
  percentage: number;
  status: SkillEvidenceStatus;
}

export function evidenceStatus(correct: number, total: number): SkillEvidenceStatus {
  if (total < 2) return "insufficient";
  if (correct === total) return "strong";
  if (correct === 0) return "gap";
  return "partial";
}

export function aggregateSkillEvidence(entries: SkillSnapshotEntry[] | null | undefined): SkillEvidenceGroup[] {
  const groups = new Map<string, { skill: string; subSkill: string; correct: number; total: number }>();
  for (const entry of entries ?? []) {
    const skill = entry.skill?.trim();
    const subSkill = entry.subSkill?.trim();
    if (!skill || !subSkill || typeof entry.correct !== "boolean") continue;
    const key = `${skill}\u0000${subSkill}`;
    const group = groups.get(key) ?? { skill, subSkill, correct: 0, total: 0 };
    group.total += 1;
    if (entry.correct) group.correct += 1;
    groups.set(key, group);
  }
  return [...groups.values()]
    .sort((a, b) => a.skill.localeCompare(b.skill, "th") || a.subSkill.localeCompare(b.subSkill, "th"))
    .map((group) => ({
      ...group,
      percentage: group.total ? Math.round((group.correct / group.total) * 100) : 0,
      status: evidenceStatus(group.correct, group.total),
    }));
}

export function latestAttempts<T extends { quizAttemptId: string; userId: string; attemptedAt: Date | string }>(attempts: T[]): T[] {
  const sorted = [...attempts].sort((a, b) => {
    const time = new Date(b.attemptedAt).getTime() - new Date(a.attemptedAt).getTime();
    return time || b.quizAttemptId.localeCompare(a.quizAttemptId);
  });
  const latest = new Map<string, T>();
  for (const attempt of sorted) if (!latest.has(attempt.userId)) latest.set(attempt.userId, attempt);
  return [...latest.values()].sort((a, b) => a.userId.localeCompare(b.userId));
}
