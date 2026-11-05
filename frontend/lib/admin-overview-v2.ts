import type { AdminOverview } from "@/lib/api";

// View-model for the v2 admin home. Turns the read-only /admin/overview payload
// into rows; the counts are all computed by the backend.

export interface QueueRow { key: string; count: number; title: string; detail: string; href: string; action: string; urgent: boolean }

export function buildQueue(o: AdminOverview): QueueRow[] {
  const q = o.queue;
  return [
    { key: "overdue", count: q.overduePeople, title: "ผู้เรียนเกินกำหนด", detail: "คนที่มีรายวิชาบังคับเลยกำหนดส่ง (นับเป็นคน)", href: "/admin/learning-results", action: "ดูผลการเรียน", urgent: true },
    { key: "pdpa", count: q.pendingPdpaRequests, title: "คำขอ PDPA รอดำเนินการ", detail: "คำขอเข้าถึง/ลบ/แก้ไขข้อมูลส่วนบุคคลที่ยังไม่ปิด (มีกำหนดเวลาตอบตามกฎหมาย)", href: "/admin/pdpa-requests", action: "ไปจัดการคำขอ", urgent: true },
    { key: "sla", count: q.topicsOverSla, title: "กระทู้เกิน SLA", detail: "ยังไม่มีคำตอบเกิน 16 ชั่วโมง", href: "/admin/discussion", action: "ดูกระทู้", urgent: true },
    { key: "requests", count: q.pendingEnrollmentRequests, title: "คำขอลงทะเบียนรออนุมัติ", detail: "พนักงานขอเรียนรายวิชาที่ต้องอนุมัติ", href: "/admin/enrollment-requests", action: "ไปอนุมัติ", urgent: false },
    { key: "practical", count: q.practicalToReview, title: "งานปฏิบัติรอตรวจ", detail: "ส่งงาน Lab/Assignment แล้ว ยังไม่ได้ตรวจ", href: "/admin/practical-review", action: "ไปตรวจงาน", urgent: false },
    { key: "nocourse", count: q.usersWithoutCourses, title: "ผู้ใช้ที่ยังไม่มีรายวิชา", detail: "ยังไม่ได้ลงทะเบียนหรือถูกมอบหมายรายวิชาใดเลย", href: "/admin/assign-course", action: "มอบหมายรายวิชา", urgent: false },
    { key: "draft", count: q.draftCourses, title: "รายวิชาร่าง", detail: "ยังไม่ส่งตรวจหรือเผยแพร่", href: "/admin/courses?status=draft", action: "ดูรายวิชาร่าง", urgent: false },
  ];
}

export interface HealthRow { key: string; count: number; title: string; detail: string; href: string }

const sample = (names: string[], n = 3) => names.slice(0, n).join(", ") + (names.length > n ? ` และอีก ${names.length - n}` : "");

/** Only the checks that found something; an empty list means the data is clean. */
export function buildHealth(o: AdminOverview): HealthRow[] {
  const h = o.health;
  const rows: HealthRow[] = [];
  if (h.duplicateUsers.length)
    rows.push({ key: "dup", count: h.duplicateUsers.length, title: "ผู้ใช้ซ้ำ", detail: `ชื่อเดียวกันหลายบัญชี: ${sample(h.duplicateUsers.map((d) => `${d.name} (${d.count})`))}`, href: "/admin/users" });
  if (h.unflaggedTestAccounts.length)
    rows.push({ key: "test", count: h.unflaggedTestAccounts.length, title: "บัญชีทดสอบที่ยังนับในรายงาน", detail: `ดูเหมือนบัญชีทดสอบ แต่ยังไม่ถูกยกเว้นจากรายงาน: ${sample(h.unflaggedTestAccounts.map((t) => t.name))}`, href: "/admin/users" });
  if (h.programsWithoutCourses.length)
    rows.push({ key: "prog", count: h.programsWithoutCourses.length, title: "Program ที่ไม่มีรายวิชา", detail: sample(h.programsWithoutCourses.map((p) => p.name)), href: "/admin/programs" });
  if (h.tracksWithMissingCodes.length)
    rows.push({ key: "track", count: h.tracksWithMissingCodes.length, title: "Track ที่อ้างรหัสที่ไม่มีอยู่", detail: sample(h.tracksWithMissingCodes.map((t) => `${t.name}: ${t.missingCodes.join("/")}`)), href: "/admin/learning-tracks" });
  if (h.employeesWithoutManager.length)
    rows.push({ key: "mgr", count: h.employeesWithoutManager.length, title: "พนักงานที่ไม่มีหัวหน้างาน", detail: sample(h.employeesWithoutManager.map((e) => e.name)), href: "/admin/users" });
  return rows;
}

export const PIPELINE_STAGES: { key: keyof AdminOverview["pipeline"]; label: string }[] = [
  { key: "draft", label: "ร่าง" },
  { key: "review", label: "รอตรวจ" },
  { key: "needs_revision", label: "ต้องแก้ไข" },
  { key: "ready", label: "พร้อมเผยแพร่" },
  { key: "published", label: "เผยแพร่แล้ว" },
];
