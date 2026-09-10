import type { Course, Enrollment } from "./api";
import { getDueStatus } from "./dueStatus";

export const BANGKOK_TIME_ZONE = "Asia/Bangkok";
export const APP_ROLES = ["employee", "manager", "executive", "admin"] as const;
export type AppRole = (typeof APP_ROLES)[number];

export function getAppRoles(roles: string[] | null | undefined): AppRole[] {
  const unique = new Set((roles ?? []).filter((role): role is AppRole => APP_ROLES.includes(role as AppRole)));
  return APP_ROLES.filter((role) => unique.has(role));
}

export function getAllowedViews(roles: string[] | null | undefined): AppRole[] {
  const appRoles = getAppRoles(roles);
  return appRoles.includes("admin") ? [...APP_ROLES] : appRoles;
}

export function bangkokDateKey(value = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: BANGKOK_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function epochDay(dateKey: string): number {
  const [year, month, day] = dateKey.split("-").map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

export function bangkokWeekRange(now = new Date()): { start: string; end: string } {
  const today = bangkokDateKey(now);
  const epoch = epochDay(today);
  const day = new Date(epoch * 86_400_000).getUTCDay();
  const mondayOffset = day === 0 ? -6 : 1 - day;
  const key = (offset: number) => new Date((epoch + offset) * 86_400_000).toISOString().slice(0, 10);
  return { start: key(mondayOffset), end: key(mondayOffset + 6) };
}

export function finiteNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function safePercent(value: unknown, minimum: unknown, maximum: unknown): number {
  const current = finiteNumber(value);
  const min = finiteNumber(minimum);
  const max = finiteNumber(maximum);
  if (max <= min) return current >= max ? 100 : 0;
  return Math.max(0, Math.min(100, Math.round(((current - min) / (max - min)) * 100)));
}

export type DashboardEnrollment = Enrollment & {
  course: Course;
  identityKey: string;
  category: "mandatory" | "recommended" | "self";
  due: ReturnType<typeof getDueStatus>;
};

export function isMandatoryEnrollment(
  enrollment: Pick<Enrollment, "type" | "assignmentType" | "assignedBy">,
): boolean {
  return enrollment.type === "assigned"
    && (enrollment.assignmentType === "mandatory" || enrollment.assignedBy === "department-policy");
}

export function buildDashboardEnrollments(enrollments: Enrollment[], courses: Course[], now = new Date()) {
  const courseById = new Map(courses.map((course) => [course.courseId, course]));
  const unresolved: Enrollment[] = [];
  const items = enrollments.flatMap((enrollment) => {
    const course = courseById.get(enrollment.courseId);
    if (!course) {
      unresolved.push(enrollment);
      return [];
    }
    const category = enrollment.type === "assigned"
      ? isMandatoryEnrollment(enrollment) ? "mandatory" : "recommended"
      : "self";
    return [{ ...enrollment, course,
      identityKey: `${enrollment.courseId}:${enrollment.assignmentId ?? enrollment.enrollmentId}`,
      category, due: getDueStatus(enrollment.dueDate, now) } satisfies DashboardEnrollment];
  });
  return { items, unresolved };
}

const INACTIVE = new Set(["passed", "completed", "withdrawn", "cancelled"]);

export function deriveDashboardDeadlines(items: DashboardEnrollment[]) {
  const active = items.filter((item) => !INACTIVE.has(item.status) && item.due);
  const overdue = active.filter((item) => item.due?.overdue);
  const dueSoon = active.filter((item) => item.due?.dueSoon);
  const mandatory = items.filter((item) => item.category === "mandatory");
  const calendar = active.map((item) => ({
    key: item.identityKey, courseId: item.courseId, assignmentId: item.assignmentId ?? null,
    enrollmentId: item.enrollmentId, title: item.course.title, category: item.category,
    typeLabel: item.category === "mandatory" ? "รายวิชาบังคับ" : item.category === "recommended" ? "รายวิชาแนะนำ" : "รายวิชาที่เลือกเรียน",
    dueDate: item.dueDate!, daysLeft: item.due!.daysUntilDue, overdue: item.due!.overdue,
  }));
  return { mandatory, overdue, dueSoon, calendar };
}

export const POINTS_POLICY_TEXT = "คะแนนสะสมเพิ่มเมื่อผ่านรายวิชา รายวิชาละ 100 แต้ม; คะแนนสอบและคะแนนปฏิบัติใช้ตัดสินผลการเรียน แต่ไม่เพิ่มแต้มโดยตรง";

export function dashboardCourseHref(courseId: string, status: string): string {
  return status === "passed" || status === "completed" ? `/course/${encodeURIComponent(courseId)}` : `/learning/${encodeURIComponent(courseId)}`;
}

export function profileInitials(displayName: string | null | undefined): string {
  const words = (displayName ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  return words.slice(0, 2).map((word) => Array.from(word)[0]).join("").toLocaleUpperCase("th");
}

export function averagePathProgress(values: number[]): number | null {
  if (values.length === 0) return null;
  const normalized = values.map((value) => Math.max(0, Math.min(100, finiteNumber(value))));
  return Math.round(normalized.reduce((sum, value) => sum + value, 0) / normalized.length);
}
