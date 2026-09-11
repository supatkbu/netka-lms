"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Award, HelpCircle, MessageSquare, ShieldCheck, TrendingUp } from "lucide-react";
import { api, DiscussionManagerDashboard } from "@/lib/api";
import { Pill } from "@/components/ui/Pill";
import { ManagerPreviewBanner } from "@/components/ui/ManagerPreviewBanner";
import { useEffectiveManagerId } from "@/lib/useEffectiveManagerId";
import { safeDisplayName } from "@/lib/displayName";

export default function ManagerDiscussionDashboardPage() {
  const { managerId, isPreviewing, managers, selected, setSelected } = useEffectiveManagerId();
  const [data, setData] = useState<DiscussionManagerDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!managerId) return;
    setLoading(true);
    setLoadError(null);
    api.discussion.moderation
      .managerDashboard(managerId)
      .then(setData)
      .catch((err) => setLoadError(err.message))
      .finally(() => setLoading(false));
  }, [managerId]);

  if (!managerId || loading) return <div className="p-8 text-sm text-muted">กำลังโหลด...</div>;
  if (loadError) return <div className="p-8 text-sm text-red">โหลดข้อมูลไม่สำเร็จ: {loadError}</div>;
  if (!data) return null;

  return (
    <div className="p-8 max-w-6xl mx-auto">
      {isPreviewing && <ManagerPreviewBanner managers={managers} selected={selected} onChange={setSelected} />}
      <h1 className="font-bold text-2xl text-ink mb-1">ข้อมูลเชิงลึกกระดานสนทนา — ทีมของฉัน</h1>
      <p className="text-[13px] text-muted mb-6">ภาพรวมการมีส่วนร่วมของทีมในกระดานสนทนา</p>

      {data.teamSize === 0 ? (
        <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center text-[13px] text-muted">
          ยังไม่มีสมาชิกในทีม กรุณาติดต่อ Admin เพื่อกำหนดโครงสร้างทีม
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
            <StatCard label="สมาชิกในทีม" value={data.teamSize} />
            <StatCard label="กระทู้ทั้งหมด" value={data.totalQuestions} />
            <StatCard label="ยังไม่มีคำตอบ" value={data.unansweredCount} tone={data.unansweredCount > 0 ? "amber" : undefined} />
            <StatCard label="เกิน SLA" value={data.overSlaCount} tone={data.overSlaCount > 0 ? "red" : undefined} />
            <StatCard label="คำตอบยืนยันแล้ว" value={data.verifiedCount} tone="teal" />
          </div>

          <div className="grid grid-cols-2 gap-5 mb-6">
            <div className="rounded-2xl border border-gray-200 bg-white p-5">
              <div className="flex items-center gap-2 mb-3">
                <TrendingUp size={15} className="text-teal" />
                <span className="text-[13.5px] font-bold text-ink">ทักษะที่ถูกถามบ่อยที่สุด</span>
              </div>
              {data.topSkills.length === 0 ? (
                <div className="text-[12px] text-muted">ยังไม่มีข้อมูล</div>
              ) : (
                <div className="flex flex-col gap-2">
                  {data.topSkills.map((s) => (
                    <div key={s.key} className="flex justify-between text-[12.5px]">
                      <span className="text-ink">{s.key}</span>
                      <span className="text-muted">{s.count} ครั้ง</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-gray-200 bg-white p-5">
              <div className="flex items-center gap-2 mb-3">
                <MessageSquare size={15} className="text-teal" />
                <span className="text-[13.5px] font-bold text-ink">Product ที่ถูกถามบ่อยที่สุด</span>
              </div>
              {data.topProducts.length === 0 ? (
                <div className="text-[12px] text-muted">ยังไม่มีข้อมูล</div>
              ) : (
                <div className="flex flex-col gap-2">
                  {data.topProducts.map((p) => (
                    <div key={p.key} className="flex justify-between text-[12.5px]">
                      <span className="text-ink">{p.key}</span>
                      <span className="text-muted">{p.count} ครั้ง</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-5 mb-6">
            <div className="rounded-2xl border border-gray-200 bg-white p-5">
              <div className="text-[13.5px] font-bold text-ink mb-3">ผู้ตอบยอดเยี่ยมในทีม</div>
              {data.topAnswerers.length === 0 ? (
                <div className="text-[12px] text-muted">ยังไม่มีข้อมูล</div>
              ) : (
                <div className="flex flex-col gap-2">
                  {data.topAnswerers.map((a) => (
                    <div key={a.userId} className="flex justify-between text-[12.5px]">
                      <span className="text-ink">{safeDisplayName(a.displayName)}</span>
                      <span className="text-muted">{a.count} คำตอบ</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-gray-200 bg-white p-5">
              <div className="flex items-center gap-2 mb-3">
                <HelpCircle size={15} className="text-amber" />
                <span className="text-[13.5px] font-bold text-ink">ผู้ที่ถามซ้ำบ่อย (3 ครั้งขึ้นไป)</span>
              </div>
              {data.repeatAskers.length === 0 ? (
                <div className="text-[12px] text-muted">ไม่มี</div>
              ) : (
                <div className="flex flex-col gap-2">
                  {data.repeatAskers.map((a) => (
                    <div key={a.userId} className="flex justify-between text-[12.5px]">
                      <span className="text-ink">{safeDisplayName(a.displayName)}</span>
                      <Pill tone="amber">{a.count} กระทู้</Pill>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <div className="flex items-center gap-2 mb-3">
              <Award size={15} className="text-teal" />
              <span className="text-[13.5px] font-bold text-ink">กระทู้ที่แก้ปัญหาแล้ว — ควรโปรโมทเป็น Knowledge Base</span>
              {data.kbCandidates.length > 0 && <Pill tone="teal">{data.kbCandidates.length}</Pill>}
            </div>
            {data.kbCandidates.length === 0 ? (
              <div className="text-[12px] text-muted">ไม่มีกระทู้ที่รอโปรโมท</div>
            ) : (
              <div className="flex flex-col gap-2">
                {data.kbCandidates.map((k) => (
                  <Link key={k.topicId} href={`/discussion/${k.topicId}`} className="flex items-center gap-2 text-[12.5px] text-teal hover:underline">
                    <ShieldCheck size={13} /> {k.title}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function StatCard({ label, value, tone }: { label: string; value: number; tone?: "amber" | "red" | "teal" }) {
  const color = tone === "red" ? "#B3261E" : tone === "amber" ? "#C88A00" : tone === "teal" ? "#0F766E" : "#14213D";
  return (
    <div className="rounded-2xl p-4 border border-gray-200 bg-white">
      <div className="text-[11.5px] text-muted">{label}</div>
      <div className="text-2xl font-bold mt-1" style={{ color }}>{value}</div>
    </div>
  );
}
