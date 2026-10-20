"use client";

import { SectionTabs, PROGRAM_TABS } from "@/components/v2/SectionTabs";
import { useEffect, useState } from "react";
import { Layers, Plus } from "lucide-react";
import { api, Program } from "@/lib/api";

// Program (Workflow 8 ข้อ 1-2) — ปิด gap ที่เดิมไม่มีตารางกลาง มีแต่ tag
// ข้อความอิสระติดกับแต่ละรายวิชา
export default function AdminProgramsPage() {
  const [programs, setPrograms] = useState<Program[]>([]);
  const [loading, setLoading] = useState(true);
  const [programId, setProgramId] = useState("");
  const [name, setName] = useState("");
  const [objectives, setObjectives] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    api.programs.list().then(setPrograms).finally(() => setLoading(false));
  };
  useEffect(load, []);

  const handleCreate = async () => {
    if (!programId.trim() || !name.trim()) return;
    setCreating(true);
    setCreateError(null);
    try {
      await api.programs.create(programId.trim().toUpperCase(), name.trim(), objectives || undefined);
      setProgramId("");
      setName("");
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
        <Layers size={20} className="text-teal" />
        <div className="text-xl font-bold text-ink">จัดการ Program</div>
      </div>
      <div className="text-[12.5px] text-muted mb-6">
        Program คือกลุ่มรายวิชาระดับบนสุด (เช่น NDPP, NLG) — รายวิชาที่ตั้ง Program นี้ในขั้นตอนสร้างรายวิชาจะถูกนับเข้ากลุ่มนี้อัตโนมัติ
      </div>

      <div className="rounded-xl border border-gray-200 p-4 mb-6">
        <div className="flex gap-2 mb-2">
          <input
            value={programId}
            onChange={(e) => setProgramId(e.target.value)}
            placeholder="Program ID เช่น NDPP"
            className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
            style={{ width: 160 }}
          />
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="ชื่อเต็ม Program"
            className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] flex-1"
          />
        </div>
        <textarea
          value={objectives}
          onChange={(e) => setObjectives(e.target.value)}
          rows={2}
          placeholder="วัตถุประสงค์ของ Program (ถ้ามี)"
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] mb-2"
        />
        {createError && <div className="text-[12px] text-red mb-2">{createError}</div>}
        <button
          onClick={handleCreate}
          disabled={creating || !programId.trim() || !name.trim()}
          className="flex items-center gap-1.5 rounded-lg px-4 py-2 bg-primary text-primary-fg text-[12.5px] font-semibold disabled:opacity-50"
        >
          <Plus size={14} /> {creating ? "กำลังสร้าง..." : "สร้าง Program"}
        </button>
      </div>

      {loading && <div className="text-[12.5px] text-muted">กำลังโหลด...</div>}
      {!loading &&
        programs.map((p) => (
          <a
            key={p.programId}
            href={`/admin/programs/${p.programId}`}
            className="block rounded-xl border border-gray-200 p-4 mb-2 hover:bg-gray-50"
          >
            <div className="flex items-center justify-between">
              <div className="text-[13px] font-semibold text-ink">
                {p.programId} — {p.name}
              </div>
              <div className="text-[11.5px] text-muted">{p.courseCount} รายวิชา (เผยแพร่แล้ว {p.publishedCourseCount ?? p.courseCount}) — ดูแผนที่หลักสูตร</div>
            </div>
            {p.objectives && <div className="text-[12px] text-muted mt-1">{p.objectives}</div>}
          </a>
        ))}
    </div>
  );
}
