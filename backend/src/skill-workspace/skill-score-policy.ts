// Skill Workspace — ระดับความชำนาญ L0–L5 ต่อทักษะ ตามข้อเสนอออกแบบ "Netka Skill
// Workspace" (2026-10-05) ฟังก์ชันล้วน ไม่แตะ DB เพื่อให้ทดสอบ/ตรวจสอบกติกาได้ตรงๆ
// ใช้เฉพาะเมื่อแผนกของพนักงานมีนโยบายใน department_skill_rules ที่แอดมินอนุมัติแล้ว
// (ไม่มีนโยบาย = ไม่คำนวณระดับ, fail closed) ดู SkillWorkspaceService.getWorkspace
//
// ระดับจากการเรียน (ระบบให้อัตโนมัติ, สูงสุด L3):
//   L1 — เรียนจบคอร์สที่ผูกกับทักษะนี้ (ระดับ 101 ขึ้นไป) หรือทำคำถามของทักษะนี้ได้ ≥ 80%
//   L2 — จบคอร์ส 101 และทำคำถามของทักษะนี้ได้ ≥ 80%
//   L3 — จบคอร์สระดับ 201 ขึ้นไปที่ผูกกับทักษะนี้ (ไม่ต้องมีงานปฏิบัติ) และถ้ามีข้อสอบของทักษะนี้ต้องทำได้ ≥ 80%
// ระดับจากหัวหน้า: ผลประเมินครั้งล่าสุด (0–100 → L0–L5 ทีละ 20 คะแนน) — ถ้ามี ใช้เป็นระดับ
// สุดท้าย เพราะหัวหน้าเห็นงานจริงและหลักฐานการเรียนทั้งหมดก่อนประเมิน L4–L5 จึงได้จาก
// หัวหน้าเท่านั้น
// หลักฐานล่าสุดเก่ากว่า reassessMonths → ยังคงระดับเดิมแต่ติดป้าย stale (ต้องประเมินใหม่)

export type EvidenceSource = "quiz" | "practical" | "course" | "manager" | "external";
export type SkillLayer = "core" | "department" | "management" | "role";

export const MAX_LEVEL = 5;
export const LEVEL_STEP = 20; // L = score / 20 บนแกน 0–100 เดิม (ผลประเมินหัวหน้า, passScore)
export const LEARNING_LEVEL_CAP = 3;
export const QUIZ_MASTERY_PERCENT = 80;
export const PRACTICAL_PASS_PERCENT = 70;

// ชั้น Core — ทุกคนใน Netka ต้องมี (ข้อเสนอออกแบบ ส่วน "ทักษะ 3 ชั้น")
export const CORE_SKILLS = ["PDPA Legal Knowledge", "Cybersecurity Awareness", "NDPP Product Overview", "Cross-team"];
export const CORE_TARGET_LEVEL = 2;
// ชุดความรู้พื้นฐาน PDPA / Data Governance / NDPP ที่ทุกแผนกต้องมีร่วมกัน (ใส่ในนโยบายแผนกเมื่อ 17 พ.ย. 2569)
// วัดเป็นทักษะ Core เป้า L2 ไม่ใช่ทักษะเฉพาะแผนกเป้า L3 — ยังเห็นช่องว่างรายคน แต่ไม่ทำให้ "พร้อม" ของแผนกเป็นไปไม่ได้
export const COMMON_KNOWLEDGE_SKILLS = [
  "Consent & Legal Basis Design",
  "Cross-border Transfer Risk Analysis",
  "Data Breach Incident Response",
  "Data Classification & Risk-Based Control",
  "Data Discovery & Privacy Methodology",
  "Data Governance Framework Design",
  "Data Lineage & Traceability",
  "Data Privacy Consulting",
  "Data Quality Management",
  "Data Retention & Lifecycle Governance",
  "Data Stewardship & Role Accountability (Owner/Steward/Custodian)",
  "Governance Documentation Hierarchy (Policy/Standard/Procedure)",
  "Governance Measurement & Reporting (Metrics & Dashboard)",
  "Handover",
  "International Privacy Framework Mapping (GDPR/ISO 27701/ISO 27001/NIST)",
  "Metadata & Data Catalog Management",
  "NDPP",
  "NDPP Product Overview",
  "PDPA Compliance Assessment & Audit Readiness",
  "PDPA Legal Knowledge",
  "PDPA Regulatory Interpretation",
  "Privacy Notice & Transparency Communication",
  "Requirement",
  "User Training",
];
const COMMON_SET = new Set(COMMON_KNOWLEDGE_SKILLS);
// ชุด Management — ซ้อนบนแผนกสำหรับทุกคนที่มีลูกทีม
export const MANAGEMENT_SKILLS = ["Coaching", "Planning", "Retention", "Performance Management"];
export const MANAGEMENT_TARGET_LEVEL = 3;

export interface WorkspaceEvidence {
  evidenceId: string;
  employeeId: string;
  skillName: string;
  source: EvidenceSource | string;
  label: string;
  score: number;
  weight: number;
  occurredAt: string;
  // ระดับคอร์ส ("101".."501") สำหรับหลักฐานประเภท course
  courseLevel?: string;
  refType?: string;
  refId?: string;
  derived: boolean;
}

export interface SkillPolicy {
  department: string;
  passScore: number; // ระดับเป้าหมายของทักษะแผนก × 20 (เช่น 60 = L3)
  requiredCovered: number;
  reassessMonths: number;
  managerWeight: number; // ไม่ใช้ในการคิดระดับแล้ว (หัวหน้าเป็นผู้ยืนยันสุดท้าย) — เก็บไว้เพื่อความเข้ากันได้
  mustHave: string[];
}

export interface ProfileSkill {
  skillName: string;
  layer: SkillLayer;
  targetLevel: number;
}

export interface SkillLevel {
  skillName: string;
  layer: SkillLayer | null; // null = มีหลักฐานแต่ไม่อยู่ในโปรไฟล์ของตำแหน่ง/แผนก
  level: number;
  targetLevel: number | null;
  basis: "manager" | "learning" | "none";
  managerLevel: number | null;
  learningLevel: number;
  signals: { quizPercent?: number; courseLevel?: number; practicalPercent?: number; externalLevel?: number };
  evidenceCount: number;
  lastEvidenceAt: string | null;
  stale: boolean;
  passed: boolean;
  score: number; // level × 20 — สำหรับวาดบนแกน 0–100 เดิม
}

export interface SkillLevelSummary {
  skills: SkillLevel[];
  passedCount: number; // ทักษะชั้นแผนกที่ถึงเป้า
  requiredCovered: number;
  mustHaveMissing: string[];
  coreMissing: string[];
  positionMissing: string[]; // ทักษะตามตำแหน่ง (layer "role") ที่ยังไม่ถึงเป้า
  ready: boolean;
  windowStart: string;
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function scoreToLevel(score: number): number {
  return clamp(Math.floor((Number.isFinite(score) ? score : 0) / LEVEL_STEP), 0, MAX_LEVEL);
}

export function courseLevelNumber(level?: string | null): number {
  const n = Number.parseInt(level ?? "", 10);
  return Number.isFinite(n) && n >= 100 ? clamp(Math.floor(n / 100), 0, MAX_LEVEL) : 0;
}

export function windowStartFor(policy: Pick<SkillPolicy, "reassessMonths">, now: Date): Date {
  const start = new Date(now);
  start.setMonth(start.getMonth() - policy.reassessMonths);
  return start;
}

const LAYER_PRIORITY: Record<SkillLayer, number> = { role: 4, department: 3, management: 2, core: 1 };

// โปรไฟล์ทักษะของพนักงาน 1 คน = Core + ทักษะแผนก (mustHave) + Management (ถ้ามีลูกทีม) +
// Target Level ตามตำแหน่ง — ทักษะซ้ำกันใช้เป้าที่สูงกว่า และชั้นที่เจาะจงกว่า
export function buildProfile(
  policy: SkillPolicy,
  opts: { isManager: boolean; positionTargets?: Map<string, number> }
): ProfileSkill[] {
  const merged = new Map<string, ProfileSkill>();
  const add = (skillName: string, layer: SkillLayer, targetLevel: number) => {
    if (!skillName) return;
    const cur = merged.get(skillName);
    if (!cur) {
      merged.set(skillName, { skillName, layer, targetLevel });
      return;
    }
    merged.set(skillName, {
      skillName,
      layer: LAYER_PRIORITY[layer] > LAYER_PRIORITY[cur.layer] ? layer : cur.layer,
      targetLevel: Math.max(cur.targetLevel, targetLevel),
    });
  };
  CORE_SKILLS.forEach((s) => add(s, "core", CORE_TARGET_LEVEL));
  const deptTarget = clamp(scoreToLevel(policy.passScore), 1, MAX_LEVEL);
  (policy.mustHave ?? []).forEach((s) => (COMMON_SET.has(s) ? add(s, "core", CORE_TARGET_LEVEL) : add(s, "department", deptTarget)));
  if (opts.isManager) MANAGEMENT_SKILLS.forEach((s) => add(s, "management", MANAGEMENT_TARGET_LEVEL));
  opts.positionTargets?.forEach((level, s) => add(s, "role", clamp(level, 1, MAX_LEVEL)));
  return [...merged.values()];
}

const weightedPercent = (rows: WorkspaceEvidence[]): number | undefined => {
  if (rows.length === 0) return undefined;
  const total = rows.reduce((sum, r) => sum + Math.max(0, r.weight), 0);
  if (total === 0) return Math.round(rows.reduce((sum, r) => sum + r.score, 0) / rows.length);
  return Math.round(rows.reduce((sum, r) => sum + r.score * Math.max(0, r.weight), 0) / total);
};

export function learningLevelFor(rows: WorkspaceEvidence[]): { level: number; signals: SkillLevel["signals"] } {
  const of = (s: string) => rows.filter((r) => r.source === s);
  const quizPercent = weightedPercent(of("quiz"));
  const courseRows = of("course");
  const courseLevel = courseRows.length ? Math.max(...courseRows.map((r) => Math.max(1, courseLevelNumber(r.courseLevel)))) : undefined;
  const practicalRows = of("practical");
  const practicalPercent = practicalRows.length ? Math.max(...practicalRows.map((r) => r.score)) : undefined;
  const externalRows = rows.filter((r) => !["quiz", "practical", "course", "manager"].includes(r.source));
  const externalLevel = externalRows.length ? Math.max(...externalRows.map((r) => scoreToLevel(r.score))) : undefined;

  const quizMastery = quizPercent !== undefined && quizPercent >= QUIZ_MASTERY_PERCENT;
  let level = 0;
  if ((courseLevel ?? 0) >= 1 || quizMastery) level = 1;
  if ((courseLevel ?? 0) >= 1 && quizMastery) level = 2;
  // ถ้าทักษะนี้มีข้อสอบที่ติดแท็กอยู่ ต้องทำได้ ≥ 80% ถึงได้ L3 (ไม่มีข้อสอบของทักษะนี้ = ใช้ผลการจบคอร์สอย่างเดียว)
  if ((courseLevel ?? 0) >= 2) level = quizPercent === undefined || quizMastery ? 3 : Math.max(level, 2);
  if (externalLevel !== undefined) level = Math.max(level, externalLevel);

  const signals: SkillLevel["signals"] = {};
  if (quizPercent !== undefined) signals.quizPercent = quizPercent;
  if (courseLevel !== undefined) signals.courseLevel = courseLevel;
  if (practicalPercent !== undefined) signals.practicalPercent = Math.round(practicalPercent);
  if (externalLevel !== undefined) signals.externalLevel = externalLevel;
  return { level: Math.min(LEARNING_LEVEL_CAP, level), signals };
}

export function computeSkillLevels(
  evidence: WorkspaceEvidence[],
  policy: SkillPolicy,
  profile: ProfileSkill[],
  now: Date = new Date()
): SkillLevelSummary {
  const windowStart = windowStartFor(policy, now);
  const bySkill = new Map<string, WorkspaceEvidence[]>();
  for (const e of evidence) {
    if (!bySkill.has(e.skillName)) bySkill.set(e.skillName, []);
    bySkill.get(e.skillName)!.push(e);
  }
  const profileByName = new Map(profile.map((p) => [p.skillName, p]));
  const names = [...profile.map((p) => p.skillName), ...[...bySkill.keys()].filter((n) => !profileByName.has(n))];

  const skills: SkillLevel[] = names.map((skillName) => {
    const rows = bySkill.get(skillName) ?? [];
    const target = profileByName.get(skillName);
    const manager = rows
      .filter((r) => r.source === "manager")
      .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())[0];
    const managerLevel = manager ? scoreToLevel(manager.score) : null;
    const learning = learningLevelFor(rows);
    const level = managerLevel ?? learning.level;
    const lastEvidenceAt = rows.length ? rows.map((r) => r.occurredAt).sort().reverse()[0] : null;
    const targetLevel = target?.targetLevel ?? null;
    return {
      skillName,
      layer: target?.layer ?? null,
      level,
      targetLevel,
      basis: managerLevel !== null ? "manager" : rows.length ? "learning" : "none",
      managerLevel,
      learningLevel: learning.level,
      signals: learning.signals,
      evidenceCount: rows.length,
      lastEvidenceAt,
      stale: lastEvidenceAt !== null && new Date(lastEvidenceAt).getTime() < windowStart.getTime(),
      passed: targetLevel !== null && level >= targetLevel,
      score: level * LEVEL_STEP,
    };
  });

  // ชุดความรู้พื้นฐานร่วม (COMMON_KNOWLEDGE_SKILLS) ถูกวัดเป็น Core จึงไม่นับเป็น must-have ของแผนก
  const deptMustHave = (policy.mustHave ?? []).filter((name) => !COMMON_SET.has(name));
  const mustHaveSet = new Set(deptMustHave);
  const departmentSkills = skills.filter((s) => mustHaveSet.has(s.skillName));
  const mustHaveMissing = deptMustHave.filter((name) => !skills.find((s) => s.skillName === name)?.passed);
  const coreMissing = skills.filter((s) => s.layer === "core" && !s.passed).map((s) => s.skillName);
  const positionMissing = skills.filter((s) => s.layer === "role" && !s.passed).map((s) => s.skillName);
  const passedCount = departmentSkills.filter((s) => s.passed).length;
  return {
    skills,
    passedCount,
    requiredCovered: policy.requiredCovered,
    mustHaveMissing,
    coreMissing,
    positionMissing,
    // พนักงานต้องมีทักษะตรงตามตำแหน่งของตัวเอง — ทักษะตำแหน่งที่ยังไม่ถึงเป้าทำให้ยังไม่พร้อม
    ready: passedCount >= policy.requiredCovered && mustHaveMissing.length === 0 && positionMissing.length === 0,
    windowStart: windowStart.toISOString(),
  };
}
