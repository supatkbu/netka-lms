// Skill Workspace (/admin/skill-workspace) — every tunable number/threshold
// this feature uses, collected in one place on purpose (design intent carried
// over from the original design doc: "here's the one file to edit, not
// scattered through engine.ts/components").
//
// IMPORTANT — most of the values below are PROPOSED, not decided. This file
// is explicitly the "ทีมยังไม่ยืนยัน" (team hasn't confirmed yet) layer of the
// feature. Each constant says so individually. Do not treat any of these as
// an official HR/L&D policy until someone with that authority signs off —
// same caveat this codebase already uses elsewhere for undecided business
// rules (see skill-gap/skill-target-level.service.ts's DEFAULT_TARGET_LEVEL
// comment, which has the identical "ต้องยืนยันกับ HR ก่อน" disclaimer).

import { EvidenceSource } from "./types";

// น้ำหนักของหลักฐานแต่ละแหล่ง เวลาผสมรวมเป็นคะแนนทักษะเดียว (ต้องรวมกันเป็น 100
// ต่อทักษะหนึ่ง ไม่ใช่ค่าคงที่ตายตัวแบบนี้เสมอไป — นี่คือค่าเริ่มต้นที่เสนอเท่านั้น)
// รอทีม (L&D / หัวหน้างานที่เกี่ยวข้อง) ยืนยันตัวเลขจริงก่อนใช้งานจริง
export const EVIDENCE_WEIGHT: Record<EvidenceSource, number> = {
  quiz: 20,
  practical: 30,
  course: 15,
  manager: 25,
  external: 10,
};

// เกณฑ์ระดับแผนก — ค่า default ก่อนแอดมินตั้งค่าจริงผ่าน department_skill_rules
// (ดู backend/src/skill-workspace/department-skill-rule.entity.ts) ตัวเลขเหล่านี้
// เป็นค่าเสนอจากเอกสารออกแบบต้นฉบับ ("pass_score default 65" เป็นต้น) ไม่ใช่ค่าที่
// ทีมตัดสินใจแล้ว
export const DEPARTMENT_RULES_DEFAULT = {
  passScore: 65, // ต้องได้อย่างน้อยเท่านี้ถึงจะถือว่า "ผ่าน" ทักษะนั้น
  requiredCovered: 6, // ต้องผ่านกี่ทักษะขึ้นไปถึงจะถือว่า "ครอบคลุมพอ" สำหรับตำแหน่ง
  reassessMonths: 12, // ควรประเมินซ้ำทุกกี่เดือน
  managerWeight: 40, // % น้ำหนักของคะแนนหัวหน้าประเมิน เทียบกับหลักฐานอื่น (ดู blendManagerAnswer)
};

// เงื่อนไขการแนะนำ "พี่เลี้ยง" (mentor) ให้คนที่คะแนนต่ำกว่าเกณฑ์ในทักษะเดียวกัน —
// ค่าเสนอทั้งหมด ("Top 15% / อย่างน้อย 75 คะแนน / รับได้ไม่เกิน 3 คน") รอทีม
// ตัดสินใจเช่นกัน โดยเฉพาะ maxMentees ซึ่งกระทบภาระงานจริงของพี่เลี้ยง
export const MENTOR_RULE = {
  topPercentile: 15, // ต้องอยู่ใน 15% บนสุดของทักษะนั้นในแผนก/ทีมเดียวกัน
  minScore: 75, // และต้องได้คะแนนจริงอย่างน้อยเท่านี้ด้วย (กัน "top 15% ของกลุ่มที่ทั้งกลุ่มยังอ่อน")
  maxMentees: 3, // พี่เลี้ยงหนึ่งคนรับได้ไม่เกินกี่คน
};

// จำนวนคนขั้นต่ำที่ขาดทักษะเดียวกัน ก่อนจะแนะนำว่าควร "เปิดอบรมกลุ่ม" แทนการส่งเรียน
// รายบุคคล — ค่าเสนอ (3 คน) รอทีมยืนยันว่าคุ้มจริงหรือควรเป็นตัวเลขอื่น
export const GROUP_TRAINING_MIN_HEADCOUNT = 3;

// สิ่งที่ "ปลดล็อก" ได้เมื่อทักษะถึงเกณฑ์ที่กำหนด — เอกสารออกแบบต้นฉบับระบุไว้ตรงๆ
// ว่า "ตารางนี้ควรให้หัวหน้าทีม Implementation เป็นผู้กำหนดจริง" ไม่ใช่ engineering
// เดา — ด้านล่างนี้คือตัวอย่าง mock ใส่ไว้ให้หน้าตาใช้งานได้ทันที ต้องมีคนรีวิว/แก้ไข
// ก่อนถือเป็นข้อมูลจริง (ดูแบนเนอร์เตือนสีเหลืองในหน้า Skill Workspace)
export const UNLOCKS: { skillName: string; thresholdScore: number; unlocksLabel: string }[] = [
  { skillName: "Requirement Gathering", thresholdScore: 70, unlocksLabel: "นำทีมเก็บ requirement ลูกค้าเองได้โดยไม่ต้องมี senior คุมงาน" },
  { skillName: "Solution Design", thresholdScore: 75, unlocksLabel: "ออกแบบ solution สำหรับโปรเจกต์ขนาดกลางได้ด้วยตัวเอง" },
  { skillName: "Cloud Infrastructure", thresholdScore: 70, unlocksLabel: "รับผิดชอบ deployment/infra ของโปรเจกต์เองได้" },
  { skillName: "Data Analysis", thresholdScore: 65, unlocksLabel: "ทำรายงานวิเคราะห์ข้อมูลส่งลูกค้าได้โดยไม่ต้องรีวิวซ้ำ" },
  { skillName: "Project Management", thresholdScore: 75, unlocksLabel: "เป็น Project Lead ของโปรเจกต์ขนาดเล็ก-กลางได้" },
  { skillName: "Client Communication", thresholdScore: 70, unlocksLabel: "เข้าประชุมลูกค้าคนเดียวแทนหัวหน้าได้" },
  { skillName: "Technical Writing", thresholdScore: 60, unlocksLabel: "เขียนเอกสารเทคนิคส่งลูกค้าได้โดยไม่ต้อง proofread ซ้ำ" },
  { skillName: "Quality Assurance", thresholdScore: 65, unlocksLabel: "เซ็นอนุมัติ QA checklist ของงานตัวเองได้" },
];
