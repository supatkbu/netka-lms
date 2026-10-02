// Skill Workspace Phase 4 — การรวมคะแนนทักษะ "ตามนโยบายรายแผนกที่แอดมินอนุมัติแล้ว"
// เท่านั้น (department_skill_rules) ฟังก์ชันล้วน ไม่แตะ DB เพื่อให้ทดสอบ/ตรวจสอบสูตร
// ได้ตรงๆ — ไม่มีแถวนโยบายของแผนก = ไม่คำนวณคะแนน (fail closed เหมือนเดิม) ดู
// SkillWorkspaceService.getWorkspace
//
// สูตร (ต่อทักษะ, นับเฉพาะหลักฐานภายใน reassessMonths เดือนล่าสุด):
//   manager  = ผลประเมินหัวหน้าครั้งล่าสุด
//   learning = ค่าเฉลี่ยของส่วนประกอบที่มีจริง:
//                quiz      — ค่าเฉลี่ยถ่วงน้ำหนัก (จำนวนข้อของทักษะนั้น) ของ attempt ที่ดีที่สุด
//                practical — ค่าเฉลี่ยคะแนนงานปฏิบัติ (attempt ที่ดีที่สุดต่องาน)
//                course    — ผลรวมน้ำหนัก course_skill_weights ของคอร์สที่เรียนผ่าน (สูงสุด 100)
//                external  — ค่าเฉลี่ยถ่วงน้ำหนักของ skill_evidence ที่บันทึกไว้
//   score    = managerWeight% × manager + (100 − managerWeight)% × learning
//              ถ้ามีแค่ฝั่งเดียว ใช้ฝั่งนั้น และระบุ basis ให้เห็นชัด
//   passed   = score ≥ passScore
//   ready    = จำนวนทักษะที่ผ่าน ≥ requiredCovered และผ่านทุกทักษะใน mustHave

export type EvidenceSource = "quiz" | "practical" | "course" | "manager" | "external";

export interface WorkspaceEvidence {
  evidenceId: string;
  employeeId: string;
  skillName: string;
  source: EvidenceSource | string;
  label: string;
  score: number;
  weight: number;
  occurredAt: string;
  refType?: string;
  refId?: string;
  derived: boolean;
}

export interface SkillPolicy {
  department: string;
  passScore: number;
  requiredCovered: number;
  reassessMonths: number;
  managerWeight: number;
  mustHave: string[];
}

export interface SkillScore {
  skillName: string;
  score: number;
  basis: "blended" | "manager_only" | "learning_only";
  managerScore: number | null;
  learningScore: number | null;
  components: Partial<Record<"quiz" | "practical" | "course" | "external", number>>;
  evidenceCount: number;
  lastEvidenceAt: string;
  passed: boolean;
}

export interface SkillScoreSummary {
  skills: SkillScore[];
  passedCount: number;
  requiredCovered: number;
  mustHaveMissing: string[];
  ready: boolean;
  windowStart: string;
}

const weightedMean = (rows: WorkspaceEvidence[]): number | null => {
  const total = rows.reduce((sum, r) => sum + Math.max(0, r.weight), 0);
  if (rows.length === 0) return null;
  if (total === 0) return rows.reduce((sum, r) => sum + r.score, 0) / rows.length;
  return rows.reduce((sum, r) => sum + r.score * Math.max(0, r.weight), 0) / total;
};

export function windowStartFor(policy: SkillPolicy, now: Date): Date {
  const start = new Date(now);
  start.setMonth(start.getMonth() - policy.reassessMonths);
  return start;
}

export function computeSkillScores(evidence: WorkspaceEvidence[], policy: SkillPolicy, now: Date = new Date()): SkillScoreSummary {
  const windowStart = windowStartFor(policy, now);
  const inWindow = evidence.filter((e) => new Date(e.occurredAt).getTime() >= windowStart.getTime());

  const bySkill = new Map<string, WorkspaceEvidence[]>();
  for (const e of inWindow) {
    if (!bySkill.has(e.skillName)) bySkill.set(e.skillName, []);
    bySkill.get(e.skillName)!.push(e);
  }

  const mw = Math.min(100, Math.max(0, policy.managerWeight)) / 100;
  const skills: SkillScore[] = [];
  for (const [skillName, rows] of bySkill) {
    const manager = rows
      .filter((r) => r.source === "manager")
      .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())[0];
    const ofSource = (s: string) => rows.filter((r) => r.source === s);

    const components: SkillScore["components"] = {};
    const quiz = weightedMean(ofSource("quiz"));
    if (quiz !== null) components.quiz = Math.round(quiz);
    const practical = weightedMean(ofSource("practical").map((r) => ({ ...r, weight: 1 })));
    if (practical !== null) components.practical = Math.round(practical);
    const courseRows = ofSource("course");
    if (courseRows.length) components.course = Math.min(100, courseRows.reduce((sum, r) => sum + Math.max(0, r.weight), 0));
    const external = weightedMean(rows.filter((r) => !["quiz", "practical", "course", "manager"].includes(r.source)));
    if (external !== null) components.external = Math.round(external);

    const parts = Object.values(components) as number[];
    const learningScore = parts.length ? Math.round(parts.reduce((a, b) => a + b, 0) / parts.length) : null;
    const managerScore = manager ? Math.round(manager.score) : null;

    let score: number;
    let basis: SkillScore["basis"];
    if (managerScore !== null && learningScore !== null) {
      score = Math.round(mw * managerScore + (1 - mw) * learningScore);
      basis = "blended";
    } else if (managerScore !== null) {
      score = managerScore;
      basis = "manager_only";
    } else {
      score = learningScore ?? 0;
      basis = "learning_only";
    }

    const lastEvidenceAt = rows.map((r) => r.occurredAt).sort().reverse()[0];
    skills.push({
      skillName,
      score,
      basis,
      managerScore,
      learningScore,
      components,
      evidenceCount: rows.length,
      lastEvidenceAt,
      passed: score >= policy.passScore,
    });
  }

  skills.sort((a, b) => b.score - a.score || a.skillName.localeCompare(b.skillName));
  const passedNames = new Set(skills.filter((s) => s.passed).map((s) => s.skillName));
  const mustHaveMissing = (policy.mustHave ?? []).filter((name) => name && !passedNames.has(name));
  return {
    skills,
    passedCount: passedNames.size,
    requiredCovered: policy.requiredCovered,
    mustHaveMissing,
    ready: passedNames.size >= policy.requiredCovered && mustHaveMissing.length === 0,
    windowStart: windowStart.toISOString(),
  };
}
