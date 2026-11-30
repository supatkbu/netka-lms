import { SkillEvidenceGroup, SKILL_STATUS_LABEL } from "@/lib/skill-assessment";

const tone = { strong: "bg-green-100 text-green-800", partial: "bg-amber-100 text-amber-800", gap: "bg-red-100 text-red-800", insufficient: "bg-gray-100 text-gray-700" } as const;

export function AttemptSkillEvidence({ groups }: { groups: SkillEvidenceGroup[] }) {
  if (!groups.length) return <div className="rounded-xl bg-gray-50 p-3 text-sm text-muted">ข้อมูลทักษะไม่เพียงพอ</div>;
  return (
    <section aria-label="หลักฐานทักษะจากแบบทดสอบ" className="space-y-2">
      <div className="text-sm font-bold text-ink">หลักฐานทักษะจากแบบทดสอบ</div>
      <p className="text-xs text-muted">ใช้เป็นหลักฐานจากข้อสอบเท่านั้น ไม่ใช่ผลประเมินความสามารถในการทำงานขั้นสุดท้าย</p>
      {groups.map((group) => (
        <div key={`${group.skill}-${group.subSkill}`} className="rounded-xl border border-gray-200 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold">{group.skill} · {group.subSkill}</span>
            <span className={`rounded-full px-2 py-1 text-xs font-semibold ${tone[group.status]}`}>{SKILL_STATUS_LABEL[group.status]}</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-gray-100"><div className="h-full bg-teal" style={{ width: `${group.percentage}%` }} /></div>
          <div className="mt-1 text-xs text-muted">{group.correct}/{group.total} · {group.percentage}%</div>
        </div>
      ))}
    </section>
  );
}
