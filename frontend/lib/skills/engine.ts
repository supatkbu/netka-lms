// Skill Workspace (/admin/skill-workspace) — pure logic only, no React import
// anywhere in this file on purpose (same "engine has zero framework
// dependency" pattern this codebase already uses for e.g. progress-calc-style
// helpers) so it can be unit-tested standalone and reused later by a team-
// level view without dragging any component code along.

import { SkillArea, SkillEvidenceItem, PriorityItem, UnlockItem, TeamMemberSkill } from "./types";
import { EVIDENCE_WEIGHT, DEPARTMENT_RULES_DEFAULT, MENTOR_RULE, GROUP_TRAINING_MIN_HEADCOUNT, UNLOCKS } from "./rules";

// ผสมรวมหลักฐานหลายชิ้นของทักษะเดียวเป็นคะแนนเดียว 0-100 — ถ่วงน้ำหนักด้วย
// EVIDENCE_WEIGHT (per-source) คูณ evidence.weight เอง (per-item) แล้วเฉลี่ยถ่วง
// น้ำหนัก ถ้าไม่มีหลักฐานเลยคืนค่า null (ไม่ fabricate 0 หรือค่าเดา)
export function blendEvidence(evidence: SkillEvidenceItem[]): number | null {
  if (evidence.length === 0) return null;
  let totalWeight = 0;
  let weightedSum = 0;
  for (const e of evidence) {
    const w = (EVIDENCE_WEIGHT[e.source] ?? 10) * (e.weight / 100);
    totalWeight += w;
    weightedSum += w * e.score;
  }
  if (totalWeight === 0) return null;
  return Math.round(weightedSum / totalWeight);
}

// หัวหน้าประเมินใหม่ เอามาผสมกับคะแนนเดิม (จากหลักฐานอื่นๆ) ตาม managerWeight —
// managerWeight คือ % น้ำหนักของคะแนนหัวหน้า (ดู DEPARTMENT_RULES_DEFAULT.managerWeight
// — ค่าเสนอ ต้องยืนยันกับทีมก่อนใช้จริง)
export function blendManagerAnswer(existingScore: number, managerScore: number, managerWeight: number = DEPARTMENT_RULES_DEFAULT.managerWeight): number {
  const w = Math.min(100, Math.max(0, managerWeight)) / 100;
  return Math.round(existingScore * (1 - w) + managerScore * w);
}

// เรียงลำดับ "ควรพัฒนาอะไรก่อน" — gap มากสุดก่อน, เท่ากันให้ทักษะที่ target สูงกว่า
// (สำคัญกว่าต่อบทบาท) มาก่อน
export function priorityList(areas: SkillArea[]): PriorityItem[] {
  return areas
    .map((a) => {
      const gap = Math.max(0, a.targetLevel - a.score);
      let reason: string;
      let suggestedAction: string;
      if (gap === 0) {
        reason = "ถึงเป้าหมายแล้ว — เน้นรักษาระดับหรือช่วยสอนคนอื่นแทน";
        suggestedAction = "พิจารณาเป็นพี่เลี้ยงให้เพื่อนร่วมทีม";
      } else if (gap >= 30) {
        reason = `ห่างเป้าหมายมาก (${gap} คะแนน) — เป็นความเสี่ยงต่อการทำงานในบทบาทปัจจุบัน`;
        suggestedAction = "จัดคอร์สเร่งด่วน + มอบหมายงานที่ได้ฝึกทักษะนี้ตรงๆ";
      } else if (gap >= 15) {
        reason = `ยังห่างเป้าหมายพอสมควร (${gap} คะแนน)`;
        suggestedAction = "แนะนำ Learning Path ที่เกี่ยวข้อง + ติดตามผลรอบถัดไป";
      } else {
        reason = `ใกล้ถึงเป้าหมายแล้ว (เหลืออีก ${gap} คะแนน)`;
        suggestedAction = "ฝึกฝนต่อเนื่องเล็กน้อย ไม่ต้องเพิ่มคอร์สใหม่";
      }
      return { skillName: a.skillName, score: a.score, targetLevel: a.targetLevel, gap, reason, suggestedAction };
    })
    .sort((a, b) => b.gap - a.gap || b.targetLevel - a.targetLevel);
}

// ทักษะไหน "ปลดล็อก" อะไรได้แล้วบ้าง เทียบคะแนนปัจจุบันกับ UNLOCKS (rules.ts) — ค่า
// mock/ตัวอย่าง ต้องมีหัวหน้าทีม Implementation รีวิวก่อนถือเป็นข้อมูลจริง (ดูคอมเมนต์
// ที่ UNLOCKS)
export function unlocksFor(areas: SkillArea[]): UnlockItem[] {
  const scoreByName = new Map(areas.map((a) => [a.skillName, a.score]));
  return UNLOCKS.map((u) => {
    const currentScore = scoreByName.get(u.skillName) ?? 0;
    return {
      skillName: u.skillName,
      thresholdScore: u.thresholdScore,
      currentScore,
      unlocked: currentScore >= u.thresholdScore,
      unlocksLabel: u.unlocksLabel,
    };
  });
}

// ---- ฟังก์ชันสำหรับ "มุมมองทีม" ในอนาคต (ยังไม่มีหน้าเรียกใช้จริงวันนี้ แต่เตรียมไว้
// ตามที่เอกสารออกแบบระบุ เพื่อไม่ต้องเขียนใหม่ตอนทำหน้ามุมมองทีม/แผนก) ----

// กระจายจำนวนคนต่อช่วงคะแนน (bucket) ของทักษะหนึ่ง — ใช้ทำ histogram ของทีม/แผนก
export function teamDistribution(members: TeamMemberSkill[], skillName: string): { bucket: string; count: number }[] {
  const buckets = [
    { bucket: "0-39", min: 0, max: 39, count: 0 },
    { bucket: "40-59", min: 40, max: 59, count: 0 },
    { bucket: "60-74", min: 60, max: 74, count: 0 },
    { bucket: "75-89", min: 75, max: 89, count: 0 },
    { bucket: "90-100", min: 90, max: 100, count: 0 },
  ];
  for (const m of members) {
    if (m.skillName !== skillName) continue;
    const b = buckets.find((b) => m.score >= b.min && m.score <= b.max);
    if (b) b.count += 1;
  }
  return buckets.map(({ bucket, count }) => ({ bucket, count }));
}

// ประเมินว่าคุ้มไหมที่จะเปิด "อบรมกลุ่ม" สำหรับทักษะหนึ่ง แทนส่งเรียนทีละคน — คืน
// headcount ที่ต่ำกว่า passScore, ต้นทุนโดยประมาณ, และ shouldOpen ตาม
// GROUP_TRAINING_MIN_HEADCOUNT (ค่าเสนอ ดู rules.ts)
export function groupTrainingCost(
  members: TeamMemberSkill[],
  skillName: string,
  costPerHead: number,
  passScore: number = DEPARTMENT_RULES_DEFAULT.passScore
): { headcountBelowPass: number; estimatedCost: number; shouldOpen: boolean } {
  const headcountBelowPass = members.filter((m) => m.skillName === skillName && m.score < passScore).length;
  return {
    headcountBelowPass,
    estimatedCost: headcountBelowPass * costPerHead,
    shouldOpen: headcountBelowPass >= GROUP_TRAINING_MIN_HEADCOUNT,
  };
}

// หา "พี่เลี้ยง" ที่เป็นไปได้สำหรับทักษะหนึ่ง ตาม MENTOR_RULE (ค่าเสนอ ดู rules.ts) —
// ต้องอยู่ใน top percentile ของทักษะนั้น "และ" ได้คะแนนจริงไม่ต่ำกว่า minScore
// ด้วย ไม่ใช่แค่ข้อใดข้อหนึ่ง
export function findMentor(members: TeamMemberSkill[], skillName: string): TeamMemberSkill[] {
  const inSkill = members.filter((m) => m.skillName === skillName).sort((a, b) => b.score - a.score);
  if (inSkill.length === 0) return [];
  const cutoffIndex = Math.max(1, Math.ceil(inSkill.length * (MENTOR_RULE.topPercentile / 100)));
  return inSkill.slice(0, cutoffIndex).filter((m) => m.score >= MENTOR_RULE.minScore).slice(0, MENTOR_RULE.maxMentees);
}

// สัดส่วน (0-1) ของทักษะที่ "ผ่าน" (>= passScore) เทียบกับ requiredCovered ของแผนก
// — coverage=1 หมายถึงครอบคลุมครบตามที่แผนกกำหนดแล้ว (ไม่ได้แปลว่าผ่านทุกทักษะ)
export function coverage(areas: SkillArea[], passScore: number = DEPARTMENT_RULES_DEFAULT.passScore, requiredCovered: number = DEPARTMENT_RULES_DEFAULT.requiredCovered): number {
  const passedCount = areas.filter((a) => a.score >= passScore).length;
  if (requiredCovered <= 0) return 1;
  return Math.min(1, passedCount / requiredCovered);
}
