"use client";

import { useEffect, useState } from "react";
import { Grid3x3 } from "lucide-react";
import { api, CompetencySkill, SkillWorkspaceData, TeamSkillRow } from "@/lib/api";
import { TeamSkillHeatmap } from "@/components/skills/TeamSkillHeatmap";
import { SkillScoresPanel } from "@/components/skills/SkillScoresPanel";
import "@/styles/skill-workspace.css";

const isKpiLike = (name: string) => /(?:\bkpis?\b|key\s+performance\s+indicators?|ตัวชี้วัด)/iu.test(name);

// หัวหน้างาน: heatmap ระดับทักษะของลูกทีม (สมาชิก × ทักษะ) — คลิกชื่อเพื่อดูเรดาร์และ
// สิ่งที่ลูกทีมต้องเรียนต่อ การประเมินทักษะยังทำที่หน้า "พนักงานในทีม" (ฟอร์มเดิม)
export default function TeamSkillsPage() {
  const [rows, setRows] = useState<TeamSkillRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SkillWorkspaceData | null>(null);
  const [catalog, setCatalog] = useState<CompetencySkill[]>([]);

  useEffect(() => {
    api.skillWorkspace
      .team()
      .then(setRows)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
    api.competency
      .list()
      .then((skills) => setCatalog(skills.filter((s) => !isKpiLike(s.name)).sort((a, b) => a.name.localeCompare(b.name))))
      .catch(() => setCatalog([]));
  }, []);

  useEffect(() => {
    if (!selectedId) return setDetail(null);
    let cancelled = false;
    api.skillWorkspace
      .getWorkspace(selectedId)
      .then((d) => !cancelled && setDetail(d))
      .catch(() => !cancelled && setDetail(null));
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const selected = rows.find((r) => r.userId === selectedId);

  return (
    <div className="sw-root p-8 max-w-6xl mx-auto">
      <div className="flex items-center gap-2 mb-1">
        <Grid3x3 size={20} className="text-teal" />
        <h1 className="font-bold text-2xl text-ink">ทักษะของทีม</h1>
      </div>
      <p className="text-[12.5px] text-muted mb-4">ระดับทักษะของลูกทีมเทียบเป้าหมายของแผนก/ตำแหน่ง · ประเมินทักษะลูกทีมได้ที่หน้า &quot;พนักงานในทีม&quot;</p>
      {loading && <div className="text-[12.5px] text-muted">กำลังโหลดทักษะของทีม...</div>}
      {error && <div className="text-[12px] text-red bg-redbg rounded-lg px-3 py-2 mb-4">โหลดไม่สำเร็จ: {error}</div>}
      {!loading && !error && <TeamSkillHeatmap rows={rows} onSelect={setSelectedId} />}
      {selected && detail && (
        <div className="mt-5">
          <div className="text-[14px] font-bold text-ink mb-2">{selected.userDisplayName}</div>
          <SkillScoresPanel data={detail} catalog={catalog} />
        </div>
      )}
    </div>
  );
}
