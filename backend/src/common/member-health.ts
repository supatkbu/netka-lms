// Shared "is this person struggling on a mandatory course" classifier — the
// single source of truth used by BOTH the Manager Team Dashboard
// (TeamService.getTeamDashboard, where this rule originally lived) and the
// Executive Dashboard's Group Score (DashboardService.getExecutiveSummary,
// both manager-team and department levels). Extracted here specifically so
// the two dashboards can never silently drift apart on what counts as
// "at-risk"/"urgent" — see TEAM_GROUP_SCORING_DESIGN.md §3.1/§6.1 for the
// full reasoning.
//
// Order of the checks inside classifyHealth() is load-bearing and must not
// change: overdue (urgent) is checked first, then "passed" (normal) — this
// is what guarantees someone who failed twice and then passed on a later
// attempt returns to `normal` immediately, with no lingering at-risk penalty
// (see design doc §7's edge-case table, "สอบไม่ผ่านที่กำลัง retry อยู่").

export type MemberHealth = "normal" | "watch" | "at-risk" | "urgent";

export const HEALTH_RANK: Record<MemberHealth, number> = { normal: 0, watch: 1, "at-risk": 2, urgent: 3 };

// Minimal shape classifyHealth/isOverdue actually need — real Enrollment
// rows (from either TeamService or DashboardService) are structurally
// compatible as-is, so callers just pass them straight through without
// mapping.
export interface HealthEnrollmentLike {
  userId: string;
  courseId: string;
  type: "self" | "assigned";
  status: string;
  dueDate?: string;
  createdAt: Date;
  progressPercent?: number;
}

export function isOverdue(
  e: Pick<HealthEnrollmentLike, "type" | "status" | "dueDate">,
  today: string = new Date().toISOString().slice(0, 10)
): boolean {
  return e.type === "assigned" && e.status !== "passed" && !!e.dueDate && e.dueDate < today;
}

// failCount = number of failed quiz attempts for this exact (userId,
// courseId) pair. Computed by the caller from whatever QuizAttempt rows are
// already in scope (same as the original TeamService closure did via its
// failedAttemptsByKey map) and passed in here, so this function stays a pure
// classifier with no repository access of its own.
export function classifyHealth(
  e: HealthEnrollmentLike,
  failCount: number,
  today: string = new Date().toISOString().slice(0, 10)
): MemberHealth {
  if (isOverdue(e, today)) return "urgent"; // เกินกำหนดวิชาบังคับ — no matter what else is true about it
  if (e.status === "passed") return "normal"; // ผ่านแล้ว — checked before failCount so a later pass always clears a past at-risk penalty
  if (failCount >= 2) return "at-risk"; // สอบไม่ผ่านซ้ำ (≥2 ครั้ง) แต่ยังไม่เกินกำหนด
  const daysSinceStart = (Date.now() - new Date(e.createdAt).getTime()) / (24 * 60 * 60 * 1000);
  if (daysSinceStart > 14 && (e.progressPercent ?? 0) < 50) return "watch"; // เรียนช้า แต่ยังอยู่ในกำหนด (grace period)
  return "normal";
}

// --- Group Score (formula B, point-deduction) — TEAM_GROUP_SCORING_DESIGN.md §4/§8 ---

export interface GroupScoreSettings {
  penaltyAtRisk: number;
  penaltyUrgent: number;
  penaltyPerWeek: number;
  penaltyPerWeekCap: number;
}

// Only at-risk/urgent are ever penalized — watch/normal cost nothing (see
// design doc §3.2's table: watch is still inside the normal grace period,
// penalizing it before a deadline even passes would read as unfair).
export function penaltyForMember(health: "at-risk" | "urgent", weeksOverdue: number, settings: GroupScoreSettings): number {
  const base = health === "urgent" ? settings.penaltyUrgent : settings.penaltyAtRisk;
  const weeklyPenalty = Math.min(settings.penaltyPerWeek * Math.max(0, weeksOverdue), settings.penaltyPerWeekCap);
  return base + weeklyPenalty;
}

export interface MemberWorstStatus {
  userId: string;
  health: MemberHealth;
  weeksOverdue: number; // 0 for at-risk (not overdue yet) and for normal/watch
  courseId?: string;
  courseTitle?: string;
  daysOverdue?: number; // only set when health === "urgent"
}

// One entry per member who has at least one real mandatory (assigned)
// enrollment — members with none are skipped entirely (excluded from both
// the numerator and denominator of the score, same "no-mandatory" exclusion
// convention as complianceStatus elsewhere in this system, e.g.
// dashboard.module.ts's employeeResults). For members with several
// mandatory courses, only their single WORST course's status is kept — "a
// person who fails 3 courses" still counts as one person needing help, not
// three (design doc §3.1 point 3).
export function computeMemberWorstStatuses(
  memberIds: string[],
  assignedEnrollments: HealthEnrollmentLike[],
  courseTitleById: Map<string, string>,
  failedAttemptsByKey: Map<string, number>,
  today: string = new Date().toISOString().slice(0, 10)
): MemberWorstStatus[] {
  const byMember = new Map<string, HealthEnrollmentLike[]>();
  for (const e of assignedEnrollments) {
    if (e.type !== "assigned") continue;
    const existing = byMember.get(e.userId);
    if (existing) existing.push(e);
    else byMember.set(e.userId, [e]);
  }

  const results: MemberWorstStatus[] = [];
  for (const userId of memberIds) {
    const rows = byMember.get(userId);
    if (!rows || rows.length === 0) continue;

    let worst: MemberWorstStatus = { userId, health: "normal", weeksOverdue: 0 };
    for (const e of rows) {
      const failCount = failedAttemptsByKey.get(`${e.userId}::${e.courseId}`) ?? 0;
      const health = classifyHealth(e, failCount, today);
      const rank = HEALTH_RANK[health];
      const daysOverdue =
        health === "urgent" && e.dueDate
          ? Math.floor((new Date(today).getTime() - new Date(e.dueDate).getTime()) / (24 * 60 * 60 * 1000))
          : undefined;
      // Same rank -> keep whichever is more overdue (most representative of
      // "why this person needs help"); higher rank always wins outright.
      const isBetter = rank > HEALTH_RANK[worst.health] || (rank === HEALTH_RANK[worst.health] && (daysOverdue ?? 0) > (worst.daysOverdue ?? 0));
      if (isBetter) {
        worst = {
          userId,
          health,
          weeksOverdue: daysOverdue !== undefined ? Math.floor(daysOverdue / 7) : 0,
          courseId: e.courseId,
          courseTitle: courseTitleById.get(e.courseId) ?? e.courseId,
          daysOverdue,
        };
      }
    }
    results.push(worst);
  }
  return results;
}

export interface GroupScoreResult {
  groupScore: number; // 0-100, formula B
  passedMemberCount: number; // formula A numerator (normal only — watch doesn't count as "passed", see design doc §4)
  mandatoryMemberCount: number; // formula A denominator
}

// Returns null (not a fake 100) when nobody in the group has any mandatory
// coursework at all — see design doc §7's edge case table: a team/department
// with zero obligations shouldn't look "perfect" next to one that's actually
// keeping up with real assigned courses.
export function computeGroupScore(members: MemberWorstStatus[], settings: GroupScoreSettings): GroupScoreResult | null {
  if (members.length === 0) return null;
  let totalDeduction = 0;
  let passedMemberCount = 0;
  for (const m of members) {
    if (m.health === "normal") passedMemberCount++;
    if (m.health === "at-risk" || m.health === "urgent") {
      totalDeduction += penaltyForMember(m.health, m.weeksOverdue, settings);
    }
  }
  return {
    groupScore: Math.max(0, Math.round(100 - totalDeduction)),
    passedMemberCount,
    mandatoryMemberCount: members.length,
  };
}

export interface AtRiskMemberEntry {
  userId: string;
  name: string;
  health: "at-risk" | "urgent";
  courseTitle: string;
  daysOverdue?: number;
  pointsLost: number;
}

// PII-bearing (real names) — only ever call this for executive/admin-scoped
// or a manager's-own-team-scoped response. NEVER surface the result of this
// function (or any field derived from it) on an employee/profile-facing
// endpoint — see design doc §8 decision 3: rank-and-file employees may only
// ever see the aggregate groupScore number for their own team, never who's
// dragging it down.
export function buildAtRiskMembers(
  members: MemberWorstStatus[],
  nameByUserId: Map<string, string | undefined>,
  settings: GroupScoreSettings,
  limit = 10
): AtRiskMemberEntry[] {
  return members
    .filter((m): m is MemberWorstStatus & { health: "at-risk" | "urgent" } => m.health === "at-risk" || m.health === "urgent")
    .map((m) => ({
      userId: m.userId,
      name: nameByUserId.get(m.userId) ?? m.userId,
      health: m.health,
      courseTitle: m.courseTitle ?? "-",
      daysOverdue: m.daysOverdue,
      pointsLost: penaltyForMember(m.health, m.weeksOverdue, settings),
    }))
    // Worst first — same "urgent before at-risk" priority as
    // individualProgress's existing sort (team.service.ts).
    .sort((a, b) => HEALTH_RANK[b.health] - HEALTH_RANK[a.health] || (b.daysOverdue ?? 0) - (a.daysOverdue ?? 0))
    .slice(0, limit);
}
