// Skill Workspace (/admin/skill-workspace) — mock data source.
//
// IS_MOCK stays true deliberately: skill_evidence (backend/src/skill-workspace/
// skill-evidence.entity.ts) is a real table but nothing in this app writes to
// it yet — there is no real evidence-collection pipeline (that would mean
// wiring quiz/practical/course-completion/manager-evaluation events into it,
// a separate, larger piece of work). Until that exists, this page always has
// something real-looking to show instead of an empty screen, but the yellow
// banner in page.tsx must stay up so nobody mistakes this for real HR data.
export const IS_MOCK = true;

import { SkillArea, SkillEvidenceItem, SkillProfile } from "./types";

const SKILL_CATALOG: { skillName: string; category: string }[] = [
  { skillName: "Requirement Gathering", category: "Project & Delivery" },
  { skillName: "Solution Design", category: "Technical Skill" },
  { skillName: "Cloud Infrastructure", category: "Technical Skill" },
  { skillName: "Data Analysis", category: "Technical Skill" },
  { skillName: "Project Management", category: "Management & Leadership" },
  { skillName: "Client Communication", category: "Communication" },
  { skillName: "Technical Writing", category: "Communication" },
  { skillName: "Quality Assurance", category: "Project & Delivery" },
];

// Small deterministic pseudo-random generator seeded by employeeId, so the
// same employee always renders the same mock numbers across reloads (makes
// it obvious this is a stable fixture, not literally random noise each time).
function seededRandom(seed: string): () => number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return () => {
    h = (h * 1103515245 + 12345) >>> 0;
    return (h >>> 8) / 0x1000000;
  };
}

function buildEvidence(rand: () => number, base: number): SkillEvidenceItem[] {
  const sources: SkillEvidenceItem["source"][] = ["quiz", "practical", "course", "manager"];
  const count = 1 + Math.floor(rand() * 3);
  const items: SkillEvidenceItem[] = [];
  for (let i = 0; i < count; i++) {
    const source = sources[Math.floor(rand() * sources.length)];
    const jitter = Math.round((rand() - 0.5) * 20);
    const daysAgo = Math.floor(rand() * 180);
    const labelBySource: Record<string, string> = {
      quiz: "ผลแบบทดสอบท้ายบท",
      practical: "งานปฏิบัติที่ได้รับการตรวจ",
      course: "อัตราความคืบหน้ารายวิชาที่เกี่ยวข้อง",
      manager: "ผลประเมินโดยหัวหน้างาน",
      external: "ใบรับรองภายนอก",
    };
    items.push({
      source,
      label: labelBySource[source],
      score: Math.max(0, Math.min(100, base + jitter)),
      weight: 60 + Math.floor(rand() * 40),
      occurredAt: new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 10),
    });
  }
  return items;
}

export function buildMockProfile(employeeId: string, employeeName: string, department?: string, position?: string): SkillProfile {
  const rand = seededRandom(employeeId);
  const areas: SkillArea[] = [];
  const evidenceBySkill: Record<string, SkillEvidenceItem[]> = {};
  for (const s of SKILL_CATALOG) {
    const base = 40 + Math.floor(rand() * 55); // 40-94
    const evidence = buildEvidence(rand, base);
    const avg = Math.round(evidence.reduce((sum, e) => sum + e.score, 0) / evidence.length);
    areas.push({ skillName: s.skillName, category: s.category, score: avg, targetLevel: 70 });
    evidenceBySkill[s.skillName] = evidence;
  }
  return { employeeId, employeeName, department, position, areas, evidenceBySkill, isMock: true };
}
