"use client";

import { useEffect, useState } from "react";
import { api, Competency, CompetencySkill } from "@/lib/api";

// Fixed color palette cycled by position — Competency is now admin-creatable
// (Workflow 20 step 1, competency.entity.ts) so the old one-color-per-fixed-
// category map can't work for an open-ended list anymore; a positional cycle
// keeps categories visually distinct without hardcoding per-name colors.
const PALETTE = [
  { text: "#4F46E5", bg: "rgb(var(--c-blue-50))" },
  { text: "rgb(var(--c-ok))", bg: "rgb(var(--c-okbg))" },
  { text: "#7C3AED", bg: "#F3E8FF" },
  { text: "rgb(var(--c-amber))", bg: "rgb(var(--c-amberbg))" },
  { text: "rgb(var(--c-accent))", bg: "rgb(var(--c-blue-50))" },
  { text: "#DB2777", bg: "#FCE7F3" },
  { text: "#EA580C", bg: "rgb(var(--c-amberbg))" },
  { text: "#0D9488", bg: "rgb(var(--c-okbg))" },
];

export function CompetencyTagStep({
  selectedTags,
  onChange,
}: {
  selectedTags: string[];
  onChange: (tags: string[]) => void;
}) {
  const [competencies, setCompetencies] = useState<Competency[]>([]);
  const [skills, setSkills] = useState<CompetencySkill[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    Promise.all([api.competency.listCompetencies(), api.competency.list()])
      .then(([c, s]) => {
        setCompetencies(c.filter((x) => x.status === "active"));
        setSkills(s);
      })
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const colorFor = (index: number) => PALETTE[index % PALETTE.length];
  const byCompetency = (competencyId: string) => skills.filter((s) => s.competencyId === competencyId);

  const half = Math.ceil(competencies.length / 2);
  const leftColumn = competencies.slice(0, half);
  const rightColumn = competencies.slice(half);

  const toggleTag = (name: string) => {
    onChange(selectedTags.includes(name) ? selectedTags.filter((t) => t !== name) : [...selectedTags, name]);
  };

  const addSkill = async () => {
    const listText = competencies.map((c, i) => `${i + 1}. ${c.name}`).join("\n");
    const choice = prompt(`เลือก Competency (พิมพ์หมายเลข):\n${listText}`);
    const index = choice ? parseInt(choice, 10) - 1 : -1;
    const competency = competencies[index];
    if (!competency) return;
    const name = prompt(`เพิ่มทักษะใหม่ใน "${competency.name}"`);
    if (!name) return;
    const skill = await api.competency.addSkill(competency.competencyId, name);
    setSkills((s) => [...s, skill]);
    onChange([...selectedTags, skill.name]);
  };

  const renderCompetencyRow = (competency: Competency, index: number) => {
    const color = colorFor(index);
    return (
      <div key={competency.competencyId} className="flex flex-col gap-1.5 py-2.5 border-b border-gray-50 last:border-0">
        <span className="text-[12px] font-bold" style={{ color: color.text }}>
          {competency.name}
        </span>
        <div className="flex flex-wrap gap-1.5">
          {byCompetency(competency.competencyId).map((skill) => {
            const selected = selectedTags.includes(skill.name);
            return (
              <button
                key={skill.skillId}
                onClick={() => toggleTag(skill.name)}
                className="text-[11px] font-semibold px-2.5 py-[3px] rounded-full transition-colors"
                style={
                  selected
                    ? { background: color.text, color: "#fff" }
                    : { background: color.bg, color: color.text, opacity: 0.75 }
                }
              >
                {skill.name}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <label className="text-xs font-semibold text-ink">ผูกกับทักษะ/สมรรถนะ (Competency Framework)</label>
      <div className="flex gap-2 flex-wrap">
        {competencies.map((c, i) => (
          <span
            key={c.competencyId}
            className="text-[11.5px] font-bold px-3 py-1 rounded-full"
            style={{ color: colorFor(i).text, background: colorFor(i).bg }}
          >
            {c.name}
          </span>
        ))}
        <button
          onClick={addSkill}
          className="text-[11.5px] font-bold px-3 py-1 rounded-full bg-line text-muted"
        >
          + เพิ่มทักษะ
        </button>
      </div>
      <div className="text-[11px] text-muted mt-1">
        ใช้เป็นข้อมูลให้ Skill Gap Engine แนะนำรายวิชาอัตโนมัติตามบทบาทงาน — จัดการ Competency ได้ที่หน้า "Skill Mapping"
      </div>

      {loading ? (
        <div className="text-[12px] text-muted">กำลังโหลด...</div>
      ) : (
        <div className="grid grid-cols-2 gap-x-6 rounded-xl border border-gray-200 px-4 mt-1">
          <div>{leftColumn.map((c) => renderCompetencyRow(c, competencies.indexOf(c)))}</div>
          <div>{rightColumn.map((c) => renderCompetencyRow(c, competencies.indexOf(c)))}</div>
        </div>
      )}

      {selectedTags.length > 0 && (
        <div className="text-[11px] text-muted">เลือกแล้ว {selectedTags.length} ทักษะ: {selectedTags.join(", ")}</div>
      )}
    </div>
  );
}
