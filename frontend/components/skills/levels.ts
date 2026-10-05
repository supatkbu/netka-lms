import { SkillLayer } from "@/lib/api";

// ระดับความชำนาญ L0–L5 (ข้อเสนอออกแบบ Netka Skill Workspace 2026-10-05) —
// ข้อความเดียวกันทุกหน้าที่แสดงทักษะ
export const LEVEL_MEANING: Record<number, string> = {
  0: "ยังไม่มีหลักฐาน",
  1: "รู้จัก เข้าใจแนวคิด",
  2: "ทำได้เมื่อมีคนแนะนำ",
  3: "ทำงานนี้ได้เองครบกระบวนการ",
  4: "แก้ปัญหาซับซ้อน ตัดสินใจแทนทีมได้",
  5: "เชี่ยวชาญ สอนและเป็นพี่เลี้ยงได้",
};

export const LAYER_LABEL: Record<SkillLayer, string> = {
  core: "Core",
  department: "แผนก",
  management: "หัวหน้างาน",
  role: "ตำแหน่ง",
};

// ลำดับแกนบนเรดาร์/ตาราง: ทักษะแผนก/ตำแหน่งก่อน แล้ว Management แล้ว Core
export const LAYER_ORDER: Record<string, number> = { department: 0, role: 1, management: 2, core: 3 };

export const levelText = (level: number | null | undefined) => (level === null || level === undefined ? "–" : `L${level}`);
