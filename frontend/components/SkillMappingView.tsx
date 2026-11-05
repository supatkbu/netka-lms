"use client";

import { useEffect, useState } from "react";
import { api, Competency, CompetencySkill, Course, CourseSkillWeight } from "@/lib/api";
import { Pill } from "@/components/ui/Pill";
import { courseLabel } from "@/lib/course-name";

// Workflow 20 (Skill Mapping) steps 1-5: admin manages the Competency
// Framework's top-level groups (step 1, competency.entity.ts — replaces the
// old hardcoded 8-category enum) and sets how much each Course counts toward
// a Skill (steps 4-5, course_skill_weights). Skill creation itself (steps
// 2-3) already has a home in CompetencyTagStep's "+ เพิ่มทักษะ" — this page
// adds the two pieces that had none: Competency CRUD and course weights.
export function SkillMappingView() {
  const [competencies, setCompetencies] = useState<Competency[]>([]);
  const [skills, setSkills] = useState<CompetencySkill[]>([]);
  const [loading, setLoading] = useState(true);

  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [creating, setCreating] = useState(false);

  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [weights, setWeights] = useState<Record<string, number>>({});
  const [totals, setTotals] = useState<Record<string, number>>({});
  const [savingWeights, setSavingWeights] = useState(false);

  const load = () => {
    setLoading(true);
    Promise.all([api.competency.listCompetencies(), api.competency.list(), api.admin.listAllCourses()])
      .then(([c, s, cs]) => {
        setCompetencies(c);
        setSkills(s);
        setCourses(cs);
      })
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const createCompetency = async () => {
    if (!newName.trim()) return;
    setCreating(true);
    try {
      await api.competency.createCompetency(newName.trim(), newDescription.trim() || undefined);
      setNewName("");
      setNewDescription("");
      load();
    } finally {
      setCreating(false);
    }
  };

  const archiveCompetency = async (competencyId: string) => {
    await api.competency.updateCompetency(competencyId, { status: "archived" });
    load();
  };

  const reactivateCompetency = async (competencyId: string) => {
    await api.competency.updateCompetency(competencyId, { status: "active" });
    load();
  };

  const loadWeightsForCourse = async (courseId: string) => {
    setSelectedCourseId(courseId);
    setTotals({});
    if (!courseId) {
      setWeights({});
      return;
    }
    const rows = await api.skillMapping.getForCourse(courseId);
    const map: Record<string, number> = {};
    for (const r of rows) map[r.skillName] = r.weight;
    setWeights(map);
  };

  const saveWeights = async () => {
    setSavingWeights(true);
    try {
      const entries = Object.entries(weights).filter(([, w]) => w > 0);
      await api.skillMapping.setForCourse(
        selectedCourseId,
        entries.map(([skillName, weight]) => ({ skillName, weight }))
      );
      const totalsEntries = await Promise.all(
        entries.map(async ([skillName]) => [skillName, (await api.skillMapping.getTotalForSkill(skillName)).total] as const)
      );
      setTotals(Object.fromEntries(totalsEntries));
    } finally {
      setSavingWeights(false);
    }
  };

  if (loading) return <div className="p-8 text-sm text-muted">กำลังโหลด...</div>;

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <div className="text-xl font-bold text-ink mb-1">Skill Mapping</div>
      <div className="text-[12.5px] text-muted mb-6">
        จัดการ Competency Framework และกำหนดน้ำหนัก (Weight) ที่แต่ละรายวิชานับเข้าทักษะ — ป้อนข้อมูลให้ Skill Gap Engine คำนวณ proficiency
      </div>

      {/* ---- Competency management (step 1) ---- */}
      <div className="rounded-xl border border-gray-200 p-4 mb-8">
        <div className="text-[13px] font-semibold text-ink mb-3">Competency Framework</div>

        <div className="flex flex-wrap gap-2 mb-4">
          {competencies.map((c) => (
            <div key={c.competencyId} className="flex items-center gap-1.5">
              <Pill tone={c.status === "active" ? "teal" : "neutral"}>{c.name}</Pill>
              {c.status === "active" ? (
                <button onClick={() => archiveCompetency(c.competencyId)} className="text-[11px] text-red underline">
                  เก็บเข้าคลัง
                </button>
              ) : (
                <button onClick={() => reactivateCompetency(c.competencyId)} className="text-[11px] text-teal underline">
                  เปิดใช้อีกครั้ง
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="flex gap-2">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="ชื่อ Competency ใหม่"
            className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px] flex-1"
          />
          <input
            value={newDescription}
            onChange={(e) => setNewDescription(e.target.value)}
            placeholder="คำอธิบาย (ถ้ามี)"
            className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px] flex-1"
          />
          <button
            onClick={createCompetency}
            disabled={!newName.trim() || creating}
            className="rounded-lg px-3 py-1.5 bg-primary text-primary-fg text-[12px] font-semibold disabled:opacity-40"
          >
            + สร้าง Competency
          </button>
        </div>
      </div>

      {/* ---- Course <-> Skill weight (steps 4-5) ---- */}
      <div className="rounded-xl border border-gray-200 p-4">
        <div className="text-[13px] font-semibold text-ink mb-3">Weight ระดับ Course</div>

        <select
          value={selectedCourseId}
          onChange={(e) => loadWeightsForCourse(e.target.value)}
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[12.5px] mb-4"
        >
          <option value="">— เลือกรายวิชา —</option>
          {courses.map((c) => (
            <option key={c.courseId} value={c.courseId}>
              {courseLabel(c)}
            </option>
          ))}
        </select>

        {selectedCourseId && (
          <>
            <div className="text-[11px] text-muted mb-2">
              กำหนด weight (0-100) ที่รายวิชานี้นับเข้าแต่ละทักษะ — รวม weight ของทุกรายวิชาต่อทักษะเดียวกันควรเท่ากับ 100
            </div>
            {competencies.map((comp) => {
              const compSkills = skills.filter((s) => s.competencyId === comp.competencyId);
              if (compSkills.length === 0) return null;
              return (
                <div key={comp.competencyId} className="mb-3">
                  <div className="text-[11px] font-semibold text-muted mb-1">{comp.name}</div>
                  {compSkills.map((s) => (
                    <div key={s.skillId} className="flex items-center gap-2 mb-1.5">
                      <span className="text-[12.5px] text-ink flex-1">{s.name}</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={weights[s.name] ?? ""}
                        onChange={(e) =>
                          setWeights((w) => ({ ...w, [s.name]: e.target.value === "" ? 0 : Number(e.target.value) }))
                        }
                        placeholder="0"
                        className="w-20 rounded-lg border border-gray-200 px-2 py-1 text-[12.5px] text-right"
                      />
                      {totals[s.name] !== undefined && (
                        <span className={`text-[11px] ${totals[s.name] === 100 ? "text-teal" : "text-amber"}`}>
                          รวม {totals[s.name]}/100
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              );
            })}
            <button
              onClick={saveWeights}
              disabled={savingWeights}
              className="mt-2 rounded-lg px-3 py-1.5 bg-primary text-primary-fg text-[12px] font-semibold disabled:opacity-40"
            >
              บันทึก Weight
            </button>
          </>
        )}
      </div>
    </div>
  );
}
