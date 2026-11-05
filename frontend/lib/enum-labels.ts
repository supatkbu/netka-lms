// Thai display text for backend enum codes. Never render a raw code
// (NOT_READY, MANAGER, UNLOCKED…) in the UI; look it up here instead. An
// unknown code falls back to a neutral Thai word rather than leaking English.

const lookup = (map: Record<string, string>, code: string | undefined | null, fallback = "ไม่ระบุ"): string =>
  (code && map[code]) || fallback;

const READINESS_OVERALL: Record<string, string> = {
  NOT_READY: "ยังไม่พร้อม",
  IN_PROGRESS: "กำลังดำเนินการ",
  READY_FOR_REVIEW: "พร้อมให้ตรวจสอบ",
  APPROVED: "อนุมัติแล้ว",
};
export const readinessOverallLabel = (code?: string | null) => lookup(READINESS_OVERALL, code);

const CRITERION_STATUS: Record<string, string> = {
  NOT_CONFIGURED: "ยังไม่ได้ตั้งค่า",
  PENDING: "รอดำเนินการ",
  IN_PROGRESS: "กำลังดำเนินการ",
  MET: "ผ่านเกณฑ์",
};
export const criterionStatusLabel = (code?: string | null) => lookup(CRITERION_STATUS, code);

const OWNER: Record<string, string> = {
  HR: "ฝ่ายบุคคล",
  MANAGER: "หัวหน้างาน",
  EMPLOYEE: "พนักงาน",
};
export const ownerLabel = (code?: string | null) => lookup(OWNER, code);

const BADGE_STATUS: Record<string, string> = {
  UNLOCKED: "ปลดล็อกแล้ว",
  LOCKED: "ยังล็อก",
};
export const badgeStatusLabel = (code?: string | null) => lookup(BADGE_STATUS, code);
