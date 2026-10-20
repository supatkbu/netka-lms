"use client";

import { SectionTabs, PROGRAM_TABS } from "@/components/v2/SectionTabs";
import { useEffect, useState } from "react";
import { Plus, Route } from "lucide-react";
import { api, CourseLevel, LearningTrack, Program } from "@/lib/api";

const LEVEL_OPTIONS: { value: CourseLevel; label: string }[] = [
  { value: "101", label: "Level 1 — Foundation" },
  { value: "201", label: "Level 2 — Role-Based Track" },
  { value: "301", label: "Level 3 — Advanced" },
  { value: "401", label: "Level 4 — Certification" },
  { value: "501", label: "Level 5 — Expert" },
];

// Learning Track (Workflow 8 ข้อ 4) — ปิด gap ที่เดิมไม่มีตารางกลาง มีแต่
// ช่องข้อความอิสระที่ต้องพิมพ์ชื่อ track ซ้ำเองทุกรายวิชา
// Workflow 9 ("Program, Level และ Track") — เพิ่มผูก Level เจาะจงได้ (เช่น
// "Privacy Track"/"Technical Track" สังกัด Level 2 ของ NDPP โดยตรง)
export default function AdminLearningTracksPage() {
  const [tracks, setTracks] = useState<LearningTrack[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [programId, setProgramId] = useState("");
  const [level, setLevel] = useState<CourseLevel | "">("");
  const [objectives, setObjectives] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    Promise.all([api.learningTracks.list(), api.programs.list()])
      .then(([t, p]) => {
        setTracks(t);
        setPrograms(p);
      })
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const handleCreate = async () => {
    if (!name.trim()) return;
    setCreating(true);
    setCreateError(null);
    try {
      await api.learningTracks.create(name.trim(), programId || undefined, objectives || undefined, level || undefined);
      setName("");
      setProgramId("");
      setLevel("");
      setObjectives("");
      load();
    } catch (err: any) {
      setCreateError(err.message);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <SectionTabs tabs={PROGRAM_TABS} />
      <div className="flex items-center gap-2 mb-1">
        <Route size={20} className="text-teal" />
        <div className="text-xl font-bold text-ink">จัดการ Learning Track</div>
      </div>
      <div className="text-[12.5px] text-muted mb-6">
        เส้นทางการเรียนรู้ที่กลุ่มรายวิชาสังกัด — ไม่บังคับผูกกับ Program เดียว (บาง Track อาจข้าม Program ได้)
      </div>

      <div className="rounded-xl border border-gray-200 p-4 mb-6">
        <div className="flex gap-2 mb-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="ชื่อ Learning Track"
            className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] flex-1"
          />
          <select
            value={programId}
            onChange={(e) => setProgramId(e.target.value)}
            className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
          >
            <option value="">— ไม่ผูก Program —</option>
            {programs.map((p) => (
              <option key={p.programId} value={p.programId}>
                {p.programId}
              </option>
            ))}
          </select>
          <select
            value={level}
            onChange={(e) => setLevel(e.target.value as CourseLevel | "")}
            className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
          >
            <option value="">— ไม่ผูก Level —</option>
            {LEVEL_OPTIONS.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
        <textarea
          value={objectives}
          onChange={(e) => setObjectives(e.target.value)}
          rows={2}
          placeholder="วัตถุประสงค์ของ Track (ถ้ามี)"
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] mb-2"
        />
        {createError && <div className="text-[12px] text-red mb-2">{createError}</div>}
        <button
          onClick={handleCreate}
          disabled={creating || !name.trim()}
          className="flex items-center gap-1.5 rounded-lg px-4 py-2 bg-primary text-primary-fg text-[12.5px] font-semibold disabled:opacity-50"
        >
          <Plus size={14} /> {creating ? "กำลังสร้าง..." : "สร้าง Track"}
        </button>
      </div>

      {loading && <div className="text-[12.5px] text-muted">กำลังโหลด...</div>}
      {!loading &&
        tracks.map((t) => (
          <div key={t.trackId} className="rounded-xl border border-gray-200 p-4 mb-2">
            <div className="flex items-center justify-between">
              <div className="text-[13px] font-semibold text-ink">
                {t.name}{" "}
                {(t.programId || t.level) && (
                  <span className="text-[11px] text-muted font-normal">
                    ({[t.programId, t.level && LEVEL_OPTIONS.find((l) => l.value === t.level)?.label].filter(Boolean).join(" · ")})
                  </span>
                )}
              </div>
              <div className="text-[11.5px] text-muted">{t.courseCount} รายวิชา</div>
            </div>
            {t.objectives && <div className="text-[12px] text-muted mt-1">{t.objectives}</div>}
          </div>
        ))}
    </div>
  );
}
