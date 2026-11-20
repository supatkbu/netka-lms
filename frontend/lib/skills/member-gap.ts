import type { TeamSkillRow } from "@/lib/api";

export interface MemberSkillGap {
  state: "unavailable" | "on-target" | "has-gap";
  label: string;
  tone: "neutral" | "teal" | "amber" | "red";
  total: number;
  missing: { skillName: string; level: number; targetLevel: number }[];
  tooltip: string;
}

// ช่องว่างทักษะรายคนสำหรับหน้า "พนักงานในทีม" — นับจากทักษะที่ตำแหน่ง/แผนกกำหนดเป้าไว้
// (targetLevel ไม่ว่าง) เทียบระดับที่ได้จริง; ไม่มีนโยบาย/ตำแหน่ง = ยังไม่มีข้อมูลยืนยัน
export function memberSkillGap(row?: TeamSkillRow): MemberSkillGap {
  if (!row || row.verificationStatus !== "POLICY_APPLIED") {
    return {
      state: "unavailable",
      label: "ยังไม่มีข้อมูลยืนยัน",
      tone: "neutral",
      total: 0,
      missing: [],
      tooltip: row?.unavailableReason ?? "ยังไม่มีนโยบายทักษะของแผนกหรือตำแหน่งนี้",
    };
  }
  const targeted = row.skills.filter((s) => s.targetLevel !== null);
  const missing = targeted
    .filter((s) => !s.passed)
    .map((s) => ({ skillName: s.skillName, level: s.level, targetLevel: s.targetLevel as number }))
    .sort((a, b) => b.targetLevel - b.level - (a.targetLevel - a.level));
  if (targeted.length === 0) {
    return { state: "unavailable", label: "ยังไม่มีข้อมูลยืนยัน", tone: "neutral", total: 0, missing: [], tooltip: "ตำแหน่งนี้ยังไม่มีทักษะที่กำหนดเป้า" };
  }
  if (missing.length === 0) {
    return { state: "on-target", label: "ถึงเป้า", tone: "teal", total: targeted.length, missing, tooltip: `ถึงเป้าครบ ${targeted.length} ทักษะ` };
  }
  const share = missing.length / targeted.length;
  const top = missing.slice(0, 5).map((m) => `${m.skillName} (L${m.level}/L${m.targetLevel})`).join(", ");
  return {
    state: "has-gap",
    label: `ขาด ${missing.length}/${targeted.length} ทักษะ`,
    tone: share >= 0.5 ? "red" : "amber",
    total: targeted.length,
    missing,
    tooltip: `ขาดมากสุด: ${top}`,
  };
}
