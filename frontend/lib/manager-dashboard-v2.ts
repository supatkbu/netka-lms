import type { MemberHealth, TeamDashboardSummary, TeamSkillRow } from "@/lib/api";
import { safeDisplayName } from "@/lib/displayName";

// View-model for the v2 manager dashboard (redesign spec §4). Pure functions
// over the existing team summary; no new API.

type Progress = TeamDashboardSummary["individualProgress"][number];
type Watch = NonNullable<TeamDashboardSummary["watchList"]>[number];

const SEVERITY: Record<MemberHealth, number> = { urgent: 3, "at-risk": 2, watch: 1, normal: 0 };
export const HEALTH_LABEL: Record<MemberHealth, string> = { normal: "ปกติ", watch: "ต้องติดตาม", "at-risk": "เสี่ยง", urgent: "เร่งด่วน" };
export const COMPLETION_TARGET = 80;

export interface MemberRow {
  userId: string;
  name: string;
  position?: string;
  mandatoryTotal: number;
  mandatoryPassed: number;
  /**
   * The course the person is actually working on: the open course with the most real
   * progress. A just-assigned course nobody has started must not hide the one they are
   * halfway through, so unstarted courses only show when nothing has been started
   * (notStarted). otherOpen = how many more unfinished courses they have.
   */
  learning?: { code: string; title: string; progress: number; notStarted: boolean; otherOpen: number };
  lastActivity?: string;
  health: MemberHealth;
}

/** One row per person (the old table had one row per person×course). */
export function buildMemberRows(summary: TeamDashboardSummary): MemberRow[] {
  const byUser = new Map<string, Progress[]>();
  for (const r of summary.individualProgress) byUser.set(r.userId, [...(byUser.get(r.userId) ?? []), r]);
  const watch = new Map((summary.watchList ?? []).map((w) => [w.userId, w.health]));

  const rows = summary.members.map((m): MemberRow => {
    const mine = byUser.get(m.userId) ?? [];
    const mandatory = mine.filter((r) => r.type === "assigned");
    const open = mine.filter((r) => r.status !== "passed");
    const started = open
      .filter((r) => r.progressPercent > 0)
      .sort((a, b) => b.progressPercent - a.progressPercent || b.updatedAt.localeCompare(a.updatedAt));
    const unstarted = open.filter((r) => !(r.progressPercent > 0)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const current = started[0] ?? unstarted[0];
    const last = mine.map((r) => r.updatedAt).sort().at(-1);
    const rowHealth = mine.reduce<MemberHealth>((worst, r) => (SEVERITY[r.health] > SEVERITY[worst] ? r.health : worst), "normal");
    const health = SEVERITY[watch.get(m.userId) ?? "normal"] >= SEVERITY[rowHealth] ? watch.get(m.userId) ?? "normal" : rowHealth;
    return {
      userId: m.userId,
      name: safeDisplayName(m.userDisplayName),
      position: m.position,
      mandatoryTotal: mandatory.length,
      mandatoryPassed: mandatory.filter((r) => r.status === "passed").length,
      learning: current
        ? { code: current.courseCode, title: current.courseTitle, progress: current.progressPercent, notStarted: !started[0], otherOpen: open.length - 1 }
        : undefined,
      lastActivity: last,
      health,
    };
  });
  return rows.sort((a, b) => SEVERITY[b.health] - SEVERITY[a.health] || a.name.localeCompare(b.name, "th"));
}

export interface CareCard {
  userId: string;
  name: string;
  position?: string;
  health: MemberHealth;
  reason: string;
  detail: string;
  /** enrollment whose due date can be extended from the card, when there is one. */
  extendEnrollmentId?: string;
  extendFrom?: string;
}

// Same thresholds as backend common/member-health.ts classifyHealth.
const REASON: Record<MemberHealth, string> = { urgent: "เกินกำหนด", "at-risk": "สอบไม่ผ่านซ้ำ", watch: "เรียนช้า", normal: "ปกติ" };

function courseDetail(c: Watch["courses"][number]): string {
  if (c.health === "urgent") return `${c.courseCode} เกินกำหนด ${c.daysOverdue ?? "-"} วัน${c.dueDate ? ` (ครบ ${c.dueDate})` : ""}`;
  if (c.health === "at-risk") return `${c.courseCode} สอบไม่ผ่าน ${c.failedAttempts} ครั้ง`;
  return `${c.courseCode} เริ่มเรียนเกิน 14 วันแล้ว ความคืบหน้า ${c.progressPercent}%`;
}

/** The people who need help this week: everyone on the team's watch list, worst first. */
export function buildCareCards(summary: TeamDashboardSummary, limit = 6): CareCard[] {
  return [...(summary.watchList ?? [])]
    .sort((a, b) => SEVERITY[b.health] - SEVERITY[a.health])
    .slice(0, limit)
    .map((w) => {
      const worst = [...w.courses].sort((a, b) => SEVERITY[b.health] - SEVERITY[a.health])[0];
      const enrollment = worst
        ? summary.individualProgress.find((r) => r.userId === w.userId && r.courseId === worst.courseId && r.status !== "passed" && r.dueDate)
        : undefined;
      return {
        userId: w.userId,
        name: safeDisplayName(w.userDisplayName),
        position: w.position,
        health: w.health,
        reason: REASON[w.health],
        detail: worst ? courseDetail(worst) + (w.courses.length > 1 ? ` และอีก ${w.courses.length - 1} รายวิชา` : "") : "",
        extendEnrollmentId: enrollment?.enrollmentId,
        extendFrom: enrollment?.dueDate,
      };
    });
}

export interface Kpi {
  key: string;
  label: string;
  value: string;
  def: string;
  /** Real percentage behind the bar; null = no data. */
  percent: number | null;
  target?: number;
}

const pct = (n: number, d: number): number | null => (d > 0 ? Math.round((n / d) * 1000) / 10 : null);
const fmt = (v: number | null) => (v === null ? "—" : `${v}%`);

/** The four KPI tiles. Every one carries its definition with numerator/denominator. */
export function buildKpis(summary: TeamDashboardSummary): Kpi[] {
  const rows = summary.individualProgress;
  const assignedByUser = new Map<string, Progress[]>();
  for (const r of rows) if (r.type === "assigned") assignedByUser.set(r.userId, [...(assignedByUser.get(r.userId) ?? []), r]);
  const people = assignedByUser.size;
  const peoplePassed = Array.from(assignedByUser.values()).filter((rs) => rs.every((r) => r.status === "passed")).length;
  const passedCourses = rows.filter((r) => r.status === "passed").length;
  const attempts = rows.reduce((s, r) => s + r.totalAttempts, 0);
  const attemptsPassed = rows.reduce((s, r) => s + r.attemptsPassed, 0);
  const examRate = pct(attemptsPassed, attempts);
  const mandatoryPct = pct(peoplePassed, people);

  return [
    {
      key: "mandatory", label: "ผ่านรายวิชาบังคับครบ",
      value: people === 0 ? "—" : `${peoplePassed}/${people} คน`,
      def: people === 0 ? "ยังไม่ได้มอบหมายรายวิชาบังคับในช่วงนี้" : `${peoplePassed} จาก ${people} คนที่มีรายวิชาบังคับ ผ่านครบทุกวิชา · เป้า ${COMPLETION_TARGET}%`,
      percent: mandatoryPct, target: COMPLETION_TARGET,
    },
    {
      key: "completion", label: "อัตราเรียนจบ", value: fmt(rows.length ? summary.completionRate : null),
      def: `${passedCourses} จาก ${rows.length} รายวิชาที่ลงทะเบียน · เป้า ${COMPLETION_TARGET}%`,
      percent: rows.length ? summary.completionRate : null, target: COMPLETION_TARGET,
    },
    {
      key: "exam", label: "อัตราสอบผ่าน", value: fmt(examRate),
      def: attempts === 0 ? "ยังไม่มีการสอบในช่วงนี้" : `${attemptsPassed} จาก ${attempts} ครั้งที่สอบ (นับทุกครั้ง รวมสอบซ้ำ)`,
      percent: examRate, target: COMPLETION_TARGET,
    },
    {
      key: "hours", label: "ชั่วโมงหลักสูตรที่เรียนจบ", value: `${summary.learningHours.toLocaleString()} ชม.`,
      def: summary.teamSize > 0
        ? `ผลรวมชั่วโมงของรายวิชาที่ผ่านแล้ว · เฉลี่ย ${(summary.learningHours / summary.teamSize).toFixed(1)} ชม./คน (ไม่ใช่เวลาเรียนจริง)`
        : "ผลรวมชั่วโมงของรายวิชาที่ผ่านแล้ว",
      percent: null,
    },
  ];
}

/** Top skills the team is still missing, by number of members below target. */
export function topSkillGaps(rows: TeamSkillRow[] | null, limit = 4): { skill: string; missing: number; total: number }[] {
  if (!rows) return [];
  const total = rows.filter((r) => r.ready !== null).length;
  const missing = new Map<string, number>();
  for (const row of rows) {
    if (row.ready === null) continue;
    for (const sk of row.skills) if (sk.targetLevel !== null && !sk.passed) missing.set(sk.skillName, (missing.get(sk.skillName) ?? 0) + 1);
  }
  return Array.from(missing.entries()).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([skill, n]) => ({ skill, missing: n, total }));
}

/** Monthly completion points; the last (current) month is flagged as still open. */
export function monthlyPoints(series: TeamDashboardSummary["monthlyCompletion"]) {
  return series.map((p, i) => ({ month: p.month, value: p.completionRate, current: i === series.length - 1 }));
}
