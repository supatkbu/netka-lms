import { scoreToLevel } from "@/components/skills/levels";

// View-model helpers for the v2 employee dashboard (redesign spec §3). Pure
// functions over data the page already loads; nothing here talks to the API.

export function greetingForHour(hour: number): string {
  if (hour < 12) return "สวัสดีตอนเช้า";
  if (hour < 17) return "สวัสดีตอนบ่าย";
  return "สวัสดีตอนเย็น";
}

export function bangkokHour(now = new Date()): number {
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: "Asia/Bangkok" }).format(now)) % 24;
}

export type TodoKind = "overdue" | "awaiting-quiz" | "due-soon" | "certificate" | "new-assignment" | "not-started" | "setup";
export type TodoTone = "danger" | "warning" | "accent" | "neutral";

export interface TodoItem {
  id: string;
  kind: TodoKind;
  /** Short badge text (ประเภท). */
  label: string;
  title: string;
  detail: string;
  tone: TodoTone;
  actionLabel?: string;
  href?: string;
  /** Handled in the component instead of navigating. */
  action?: "set-weekly-goal";
}

// Most urgent first (spec §3.4).
const ORDER: TodoKind[] = ["overdue", "awaiting-quiz", "due-soon", "certificate", "new-assignment", "not-started", "setup"];

export interface TodoInput {
  overdue: { courseId: string; title: string; daysOverdue: number }[];
  dueSoon: { courseId: string; title: string; dueDate: string }[];
  awaitingQuiz: { courseId: string; title: string }[];
  expiringCertificates: { title: string }[];
  newAssignments: { courseId: string; title: string }[];
  notStarted: { courseId: string; title: string }[];
  weeklyHoursGoal: number;
  hasManager: boolean;
}

export function buildTodos(input: TodoInput): TodoItem[] {
  const out: TodoItem[] = [];
  for (const e of input.overdue) {
    out.push({
      id: `overdue-${e.courseId}`, kind: "overdue", label: "เกินกำหนด", title: e.title, tone: "danger",
      detail: `เกินกำหนด ${e.daysOverdue} วัน`, actionLabel: "เรียนต่อ", href: `/learning/${e.courseId}`,
    });
  }
  for (const e of input.awaitingQuiz) {
    out.push({
      id: `quiz-${e.courseId}`, kind: "awaiting-quiz", label: "รอสอบ", title: e.title, tone: "warning",
      detail: "เรียนจบเนื้อหาแล้ว เหลือทำแบบทดสอบ", actionLabel: "ไปทำแบบทดสอบ", href: `/learning/${e.courseId}`,
    });
  }
  for (const e of input.dueSoon) {
    out.push({
      id: `soon-${e.courseId}`, kind: "due-soon", label: "ใกล้ครบกำหนด", title: e.title, tone: "warning",
      detail: `ครบกำหนด ${e.dueDate}`, actionLabel: "เรียนต่อ", href: `/learning/${e.courseId}`,
    });
  }
  for (const c of input.expiringCertificates) {
    out.push({
      id: `cert-${c.title}`, kind: "certificate", label: "ใบประกาศ", title: c.title, tone: "warning",
      detail: "ใบประกาศใกล้หมดอายุ", actionLabel: "ดูใบประกาศ", href: "/certificates",
    });
  }
  for (const e of input.newAssignments) {
    out.push({
      id: `new-${e.courseId}`, kind: "new-assignment", label: "มอบหมายใหม่", title: e.title, tone: "accent",
      detail: "หัวหน้างานมอบหมายรายวิชาใหม่", actionLabel: "เริ่มเรียน", href: `/course/${e.courseId}`,
    });
  }
  for (const e of input.notStarted) {
    out.push({
      id: `start-${e.courseId}`, kind: "not-started", label: "ยังไม่เริ่ม", title: e.title, tone: "neutral",
      detail: "ลงทะเบียนแล้วแต่ยังไม่เริ่มเรียน", actionLabel: "เริ่มเรียน", href: `/learning/${e.courseId}`,
    });
  }
  if (!(input.weeklyHoursGoal > 0)) {
    out.push({
      id: "setup-weekly-goal", kind: "setup", label: "ตั้งค่า", title: "ตั้งเป้าหมายเวลาเรียนรายสัปดาห์", tone: "neutral",
      detail: "ยังไม่ได้ตั้งเป้าหมาย ระบบจึงยังวัดความก้าวหน้ารายสัปดาห์ไม่ได้", actionLabel: "ตั้งเป้าหมาย", action: "set-weekly-goal",
    });
  }
  if (!input.hasManager) {
    out.push({
      id: "setup-manager", kind: "setup", label: "ตั้งค่า", title: "ยังไม่มีหัวหน้างานในระบบ", tone: "neutral",
      detail: "แจ้งผู้ดูแลระบบเพื่อกำหนดหัวหน้างานของคุณ",
    });
  }
  return out
    .map((item, index) => ({ item, index }))
    .sort((a, b) => ORDER.indexOf(a.item.kind) - ORDER.indexOf(b.item.kind) || a.index - b.index)
    .map((x) => x.item);
}

export type PathStepState = "passed" | "unlocked" | "locked";
export interface PathStep { courseId: string; code: string; title: string; state: PathStepState; reason?: string }

export interface PathCourseInput {
  courseId: string; code: string; title: string; locked?: boolean; lockReason?: string; passed: boolean;
}

/** Locked only when the course itself says so (real prerequisite, spec §3.7 / P0-08). */
export function buildPathSteps(courses: PathCourseInput[]): PathStep[] {
  return courses.map((c) => ({
    courseId: c.courseId,
    code: c.code,
    title: c.title,
    state: c.passed ? "passed" : c.locked ? "locked" : "unlocked",
    reason: !c.passed && c.locked ? c.lockReason || "ต้องผ่านรายวิชาก่อนหน้าก่อน" : undefined,
  }));
}

/** 5 cells (L1–L5): `filled` up to the current level, `target` marks the position target. */
export function skillCells(proficiencyScore: number, targetScore: number | null | undefined) {
  const level = scoreToLevel(proficiencyScore);
  const target = targetScore == null ? null : scoreToLevel(targetScore);
  return {
    level,
    target,
    cells: [1, 2, 3, 4, 5].map((n) => ({ n, filled: n <= level, isTarget: target === n })),
  };
}
