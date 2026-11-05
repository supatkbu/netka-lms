"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { api, CompetencySkill, SkillWorkspaceData } from "@/lib/api";
import { useEffectiveUserId } from "@/lib/useEffectiveUserId";
import { SkillScoresPanel } from "@/components/skills/SkillScoresPanel";
import { LearningSkillMap } from "@/components/skills/LearningSkillMap";
import { LEVEL_MEANING } from "@/components/skills/levels";
import "@/styles/skill-workspace.css";

const isKpiLike = (name: string) => /(?:\bkpis?\b|key\s+performance\s+indicators?|ตัวชี้วัด)/iu.test(name);

// ทักษะของฉัน — เรดาร์ของพนักงานเทียบเป้าหมายของตำแหน่ง/แผนก และคอร์สที่ต้องเรียนต่อ
// (ข้อเสนอออกแบบ Netka Skill Workspace, มุมมองพนักงาน) ระดับจะแสดงหลังหัวหน้าประเมิน
// รอบแรก — backend เป็นผู้ตัดสิน (SkillWorkspaceService.getWorkspace) หน้านี้แค่แสดง
export default function MySkillsPage() {
  const { userId } = useEffectiveUserId();
  const [data, setData] = useState<SkillWorkspaceData | null>(null);
  const [catalog, setCatalog] = useState<CompetencySkill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.competency
      .list()
      .then((skills) => setCatalog(skills.filter((s) => !isKpiLike(s.name)).sort((a, b) => a.name.localeCompare(b.name))))
      .catch(() => setCatalog([]));
  }, []);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.skillWorkspace
      .getWorkspace(userId)
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  return (
    <div className="sw-root p-8 max-w-5xl mx-auto">
      <div className="flex items-center gap-2 mb-1">
        <Sparkles size={20} className="text-teal" />
        <h1 className="font-bold text-2xl text-ink">ทักษะของฉัน</h1>
      </div>
      <p className="text-[12.5px] text-muted mb-4">
        ระดับความชำนาญ L1–L5: {[1, 2, 3, 4, 5].map((l) => `L${l} ${LEVEL_MEANING[l]}`).join(" · ")}
      </p>
      {data && (data.department || data.position) && (
        <div className="text-[12px] text-muted mb-3">{[data.position, data.department].filter(Boolean).join(" · ")}</div>
      )}
      {loading && <div className="text-[12.5px] text-muted">กำลังโหลดทักษะของคุณ...</div>}
      {error && <div className="text-[12px] text-red bg-redbg rounded-lg px-3 py-2 mb-4">โหลดทักษะไม่สำเร็จ: {error}</div>}
      {userId && <LearningSkillMap employeeId={userId} />}
      {data && !loading && <SkillScoresPanel data={data} catalog={catalog} showRadar={false} />}
    </div>
  );
}
