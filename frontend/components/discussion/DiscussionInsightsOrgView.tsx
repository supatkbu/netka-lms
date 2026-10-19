"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Eye, MessageSquare, TrendingUp, Users } from "lucide-react";
import { api, DiscussionExecutiveInsights } from "@/lib/api";
import { Pill } from "@/components/ui/Pill";
import { safeDisplayName } from "@/lib/displayName";

// Shared by executive (/executive/discussion-insights) and admin
// (/admin/discussion-insights) — same org-wide read-only data and
// rendering; discussionBasePath only changes which zone's topic detail
// route the "กระทู้ที่มีคนดูมากที่สุด" links point into.
export function DiscussionInsightsOrgView({ discussionBasePath }: { discussionBasePath: string }) {
  const [data, setData] = useState<DiscussionExecutiveInsights | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setLoadError(null);
    api.discussion.moderation
      .executiveInsights()
      .then(setData)
      .catch((err) => setLoadError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="p-8 text-sm text-muted">กำลังโหลด...</div>;
  if (loadError) return <div className="p-8 text-sm text-red">โหลดข้อมูลไม่สำเร็จ: {loadError}</div>;
  if (!data) return null;

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <h1 className="font-bold text-2xl text-ink mb-1">ข้อมูลเชิงลึกกระดานสนทนา — ทั้งองค์กร</h1>
      <p className="text-[13px] text-muted mb-6">ภาพรวม Q&A / Knowledge-sharing ทั้งบริษัท (อ่านอย่างเดียว)</p>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-6">
        <StatCard label="กระทู้ทั้งหมด" value={data.totalTopics} />
        <StatCard label="ยังไม่มีคำตอบ" value={data.unansweredCount} tone={data.unansweredCount > 0 ? "amber" : undefined} />
        <StatCard label="เวลาตอบสนองเฉลี่ย" value={data.avgResponseHours === null ? "—" : `${data.avgResponseHours} ชม.`} />
      </div>

      <div className="grid grid-cols-2 gap-5 mb-6">
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center gap-2 mb-3">
            <Eye size={15} className="text-teal" />
            <span className="text-[13.5px] font-bold text-ink">กระทู้ที่มีคนดูมากที่สุด</span>
          </div>
          {data.topFrequentTopics.length === 0 ? (
            <div className="text-[12px] text-muted">ยังไม่มีข้อมูล</div>
          ) : (
            <div className="flex flex-col gap-2">
              {data.topFrequentTopics.map((t) => (
                <Link key={t.topicId} href={`${discussionBasePath}/${t.topicId}`} className="flex justify-between text-[12.5px] text-teal hover:underline">
                  <span className="truncate">{t.title}</span>
                  <span className="text-muted shrink-0 ml-2">{t.viewCount} ครั้ง</span>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center gap-2 mb-3">
            <TrendingUp size={15} className="text-muted" />
            <span className="text-[13.5px] font-bold text-ink">Skill Gap จากกระทู้ (ถูกถามบ่อย)</span>
          </div>
          {data.topSkillGaps.length === 0 ? (
            <div className="text-[12px] text-muted">ยังไม่มีข้อมูล</div>
          ) : (
            <div className="flex flex-col gap-2">
              {data.topSkillGaps.map((s) => (
                <div key={s.skill} className="flex justify-between text-[12.5px]">
                  <span className="text-ink">{s.skill}</span>
                  <Pill tone="amber">{s.count} ครั้ง</Pill>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-5">
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center gap-2 mb-3">
            <MessageSquare size={15} className="text-teal" />
            <span className="text-[13.5px] font-bold text-ink">Product ที่มีปัญหาถูกถามบ่อยที่สุด</span>
          </div>
          {data.topProductIssues.length === 0 ? (
            <div className="text-[12px] text-muted">ยังไม่มีข้อมูล</div>
          ) : (
            <div className="flex flex-col gap-2">
              {data.topProductIssues.map((p) => (
                <div key={p.product} className="flex justify-between text-[12.5px]">
                  <span className="text-ink">{p.product}</span>
                  <span className="text-muted">{p.count} ครั้ง</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center gap-2 mb-3">
            <Users size={15} className="text-teal" />
            <span className="text-[13.5px] font-bold text-ink">ผู้ตอบยอดเยี่ยม (ทั้งองค์กร)</span>
          </div>
          {data.topContributors.length === 0 ? (
            <div className="text-[12px] text-muted">ยังไม่มีข้อมูล</div>
          ) : (
            <div className="flex flex-col gap-2">
              {data.topContributors.map((c) => (
                <div key={c.userId} className="flex justify-between text-[12.5px]">
                  <span className="text-ink">{safeDisplayName(c.displayName)}</span>
                  <span className="text-muted">{c.count} คำตอบ</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, tone }: { label: string; value: number | string; tone?: "amber" | "red" | "teal" }) {
  const color = tone === "red" ? "rgb(var(--c-red))" : tone === "amber" ? "rgb(var(--c-amber))" : tone === "teal" ? "rgb(var(--c-ok))" : "rgb(var(--c-ink))";
  return (
    <div className="rounded-2xl p-4 border border-gray-200 bg-white">
      <div className="text-[11.5px] text-muted">{label}</div>
      <div className="text-2xl font-bold mt-1" style={{ color }}>{value}</div>
    </div>
  );
}
