"use client";

import { useEffect, useMemo, useState } from "react";
import { Target, Trash2 } from "lucide-react";
import { api, CompetencySkill, RoleTierDefinition, SkillTargetLevel } from "@/lib/api";
import { scoreToLevelText } from "@/components/skills/levels";

// Workflow 21 ("การคำนวณ Skill Gap") ขั้นตอน "เปรียบเทียบกับ Target Level" —
// ก่อนหน้านี้ไม่มีหน้าให้ admin ตั้งเป้าหมายระดับทักษะต่อตำแหน่งเลย
// SkillGapService ใช้ค่า default (70) แทนจนกว่าจะมีการตั้งค่าที่นี่
export default function AdminSkillTargetsPage() {
  const [positions, setPositions] = useState<string[]>([]);
  const [skills, setSkills] = useState<CompetencySkill[]>([]);
  const [targets, setTargets] = useState<SkillTargetLevel[]>([]);
  const [loading, setLoading] = useState(true);
  const [position, setPosition] = useState("");
  const [skillName, setSkillName] = useState("");
  const [targetLevel, setTargetLevel] = useState(70);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    Promise.all([api.roleTiers.list(), api.competency.list(), api.skillTargetLevels.list()])
      .then(([tiers, skillList, targetList]) => {
        const allPositions = Array.from(new Set(tiers.flatMap((t: RoleTierDefinition) => t.positions))).sort();
        setPositions(allPositions);
        setSkills(skillList);
        setTargets(targetList);
      })
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const targetsByPosition = useMemo(() => {
    const map = new Map<string, SkillTargetLevel[]>();
    for (const t of targets) {
      if (!map.has(t.position)) map.set(t.position, []);
      map.get(t.position)!.push(t);
    }
    return map;
  }, [targets]);

  const handleSet = async () => {
    if (!position || !skillName) return;
    setSaving(true);
    setError(null);
    try {
      await api.skillTargetLevels.set({ position, skillName, targetLevel });
      setSkillName("");
      load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (targetId: string) => {
    if (!confirm("ลบเป้าหมายนี้?")) return;
    await api.skillTargetLevels.remove(targetId);
    load();
  };

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <div className="flex items-center gap-2 mb-1">
        <Target size={20} className="text-teal" />
        <div className="text-xl font-bold text-ink">ตั้ง Target Level ทักษะต่อตำแหน่ง</div>
      </div>
      <div className="text-[12.5px] text-muted mb-6">
        กำหนดระดับทักษะเป้าหมาย (0-100) ต่อคู่ตำแหน่ง+ทักษะ — ระบบวิเคราะห์ช่องว่างทักษะจะใช้ค่านี้เทียบกับ
        คะแนนความชำนาญจริงของพนักงานแต่ละคน แทนค่าเริ่มต้น 70% ที่ใช้เมื่อยังไม่ได้ตั้งค่า
      </div>

      <div className="rounded-xl border border-gray-200 p-4 mb-6">
        <div className="flex gap-2 mb-2 flex-wrap">
          <select
            value={position}
            onChange={(e) => setPosition(e.target.value)}
            className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
            style={{ minWidth: 200 }}
          >
            <option value="">— เลือกตำแหน่ง —</option>
            {positions.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          <select
            value={skillName}
            onChange={(e) => setSkillName(e.target.value)}
            className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] flex-1"
            style={{ minWidth: 200 }}
          >
            <option value="">— เลือกทักษะ —</option>
            {skills.map((s) => (
              <option key={s.skillId} value={s.name}>{s.name} ({s.competencyName ?? "—"})</option>
            ))}
          </select>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={0}
              max={100}
              value={targetLevel}
              onChange={(e) => setTargetLevel(Number(e.target.value))}
              className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
              style={{ width: 90 }}
            />
            <span className="text-[12px] text-muted">% ({scoreToLevelText(targetLevel)})</span>
          </div>
        </div>
        {error && <div className="text-[12px] text-red mb-2">{error}</div>}
        <button
          onClick={handleSet}
          disabled={saving || !position || !skillName}
          className="rounded-lg px-4 py-2 bg-teal text-white text-[12.5px] font-bold disabled:opacity-50"
        >
          {saving ? "กำลังบันทึก..." : "บันทึก Target Level"}
        </button>
      </div>

      {loading && <div className="text-[12.5px] text-muted">กำลังโหลด...</div>}
      {!loading && targetsByPosition.size === 0 && (
        <div className="text-[12.5px] text-muted">ยังไม่มีการตั้ง Target Level — ทุกทักษะจะใช้ค่าเริ่มต้น 70%</div>
      )}
      {!loading &&
        Array.from(targetsByPosition.entries()).map(([pos, rows]) => (
          <div key={pos} className="rounded-xl border border-gray-200 p-4 mb-3">
            <div className="text-[13px] font-bold text-ink mb-2">{pos}</div>
            <div className="flex flex-col gap-1.5">
              {rows.map((t) => (
                <div key={t.targetId} className="flex items-center justify-between gap-2">
                  <span className="text-[12px] text-ink">{t.skillName}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-[12px] font-semibold text-teal">{t.targetLevel}% <span className="text-muted font-normal">({scoreToLevelText(t.targetLevel)})</span></span>
                    <button onClick={() => handleRemove(t.targetId)} aria-label={`ลบ Target Level ทักษะ ${t.skillName}`}>
                      <Trash2 size={13} className="text-red" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
    </div>
  );
}
