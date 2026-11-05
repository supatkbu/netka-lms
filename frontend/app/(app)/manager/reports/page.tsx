"use client";

import { useUiV2 } from "@/lib/ui-v2";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, AlertTriangle, Download, TrendingUp, User } from "lucide-react";
import { LineChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from "recharts";
import { api, MemberHealth, TeamDashboardSummary } from "@/lib/api";
import { Pill } from "@/components/ui/Pill";
import { GroupScoreDisplay } from "@/components/ui/GroupScorePanel";
import { ManagerPreviewBanner } from "@/components/ui/ManagerPreviewBanner";
import { Combobox } from "@/components/ui/Combobox";
import { useEffectiveManagerId } from "@/lib/useEffectiveManagerId";
import { scoreLabel, statusMeta } from "@/lib/progressStatus";
import { safeDisplayName } from "@/lib/displayName";

const HEALTH_META: Record<MemberHealth, { label: string; tone: "teal" | "amber" | "red" | "neutral" }> = {
  normal: { label: "ปกติ", tone: "teal" },
  watch: { label: "ต้องติดตาม", tone: "amber" },
  "at-risk": { label: "เสี่ยง", tone: "amber" },
  urgent: { label: "เร่งด่วน", tone: "red" },
};
const HEALTH_RANK: Record<MemberHealth, number> = { normal: 0, watch: 1, "at-risk": 2, urgent: 3 };

function downloadCsv(filename: string, rows: (string | number)[][]) {
  const csv = rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// Reuses the exact same real aggregations already computed by
// team.service.ts's getTeamDashboard() (monthlyCompletion, skillCoverage,
// productReadiness) — a dedicated, larger view of the same real numbers,
// not a second data source.
export default function ManagerReportsPage() {
  const uiV2 = useUiV2();
  const { managerId, isPreviewing, managers: managerOptions, selected: selectedManager, setSelected: setSelectedManager } = useEffectiveManagerId();
  const [summary, setSummary] = useState<TeamDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedMemberId, setSelectedMemberId] = useState("");

  useEffect(() => {
    if (!managerId) return;
    setLoading(true);
    api.team.getDashboard(managerId, "all").then(setSummary).finally(() => setLoading(false));
  }, [managerId]);

  // Per-individual report — same real individualProgress rows already
  // powering the Team Dashboard table (one row per member×course), just
  // filtered down to one person and re-shown as their full learning/exam
  // history so a manager can analyze one team member's whole record
  // instead of only the team-wide aggregates above.
  const selectedMember = summary?.members.find((m) => m.userId === selectedMemberId);
  const memberRows = summary?.individualProgress.filter((p) => p.userId === selectedMemberId) ?? [];
  const memberPassed = memberRows.filter((r) => r.status === "passed");
  const memberScored = memberRows.filter((r) => r.latestScore !== undefined);
  const memberAvgScore = memberScored.length
    ? Math.round((memberScored.reduce((s, r) => s + (r.latestScore ?? 0), 0) / memberScored.length) * 10) / 10
    : 0;
  const memberTotalAttempts = memberRows.reduce((s, r) => s + r.totalAttempts, 0);
  const memberTotalResets = memberRows.reduce((s, r) => s + r.resetCount, 0);

  // Team roster sorted by real risk (worst health across each member's own
  // rows, same rank order /manager/members uses) — previously this page
  // only had an empty dropdown to pick someone from, so a manager with a
  // large team had to already know who needed attention before they could
  // even look. Real data, not a new metric: same health field
  // getTeamDashboard already computes per individualProgress row.
  const roster = useMemo(() => {
    if (!summary) return [];
    return summary.members
      .map((m) => {
        const rows = summary.individualProgress.filter((p) => p.userId === m.userId);
        const worstHealth = rows.reduce<MemberHealth>((worst, r) => (HEALTH_RANK[r.health] > HEALTH_RANK[worst] ? r.health : worst), "normal");
        return { userId: m.userId, userDisplayName: safeDisplayName(m.userDisplayName), position: m.position, health: worstHealth };
      })
      .sort((a, b) => HEALTH_RANK[b.health] - HEALTH_RANK[a.health]);
  }, [summary]);

  const exportMemberReport = () => {
    if (!selectedMember) return;
    downloadCsv(`member-report-${safeDisplayName(selectedMember.userDisplayName)}.csv`, [
      ["พนักงาน", safeDisplayName(selectedMember.userDisplayName)],
      ["ตำแหน่ง", selectedMember.position ?? "-"],
      ["รายวิชาที่ผ่านแล้ว", `${memberPassed.length}/${memberRows.length}`],
      ["คะแนนเฉลี่ย", memberAvgScore],
      ["จำนวนครั้งที่ทำแบบทดสอบรวม", memberTotalAttempts],
      ["จำนวนครั้งที่ถูกรีเซ็ตรวม", memberTotalResets],
      [],
      ["รหัสวิชา", "ชื่อรายวิชา", "สถานะ", "ความคืบหน้า %", "คะแนนล่าสุด", "คะแนนสูงสุด", "จำนวนครั้งที่ทำ", "จำนวนครั้งที่รีเซ็ต", "กำหนดส่ง", "อัปเดตล่าสุด"],
      ...memberRows.map((r) => [
        r.courseCode,
        r.courseTitle,
        statusMeta(r).label,
        r.progressPercent,
        r.latestScore ?? "-",
        r.bestScore ?? "-",
        r.totalAttempts,
        r.resetCount,
        r.dueDate ?? "-",
        r.updatedAt,
      ]),
    ]);
  };

  const exportReport = () => {
    if (!summary) return;
    downloadCsv(`team-report-full.csv`, [
      ["ตัวชี้วัด", "ค่า"],
      ["จำนวนสมาชิกในทีม", summary.teamSize],
      ["อัตราเรียนจบ", `${summary.completionRate}%`],
      ["เกินกำหนด", summary.overdueCount],
      ["การปฏิบัติตามรายวิชาบังคับ", `${summary.mandatoryCompliance.rate}%`],
      ["Group Score", summary.groupScore ?? "ยังไม่มีวิชาบังคับ"],
      ["X/Y คนสถานะปกติ (ไม่เกินกำหนด/ไม่สอบตกซ้ำ)", `${summary.passedMemberCount}/${summary.mandatoryMemberCount}`],
      ["คะแนนเฉลี่ย", summary.avgScore],
      ["ชั่วโมงการเรียน", summary.learningHours],
      [],
      ["Skill", "Coverage %", "จำนวนคนผ่าน"],
      ...summary.skillCoverage.map((s) => [s.skillTag, s.coveragePct, s.membersCovered]),
      [],
      ["รายวิชา", "อัตราเรียนจบ", "จำนวนคนผ่าน"],
      ...summary.productReadiness.map((p) => [p.tag, p.completionRate, p.passedCount]),
    ]);
  };

  if (!managerId || loading) return <div className="p-8 text-sm text-muted">กำลังโหลด...</div>;
  if (!summary) return null;

  return (
    <div className="p-8 max-w-6xl mx-auto">
      {isPreviewing && <ManagerPreviewBanner managers={managerOptions} selected={selectedManager} onChange={setSelectedManager} />}
      <Link href="/manager" className="flex items-center gap-1.5 text-[12px] font-semibold text-teal mb-3">
        <ArrowLeft size={13} /> ดูแดชบอร์ดทีมแบบเต็ม
      </Link>
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="font-bold text-2xl text-ink">รายงานและการวิเคราะห์</h1>
          <p className="text-[13px] text-muted">รายงานรายบุคคลเชิงลึกและส่งออกข้อมูล — ดูกราฟภาพรวมทีมที่แดชบอร์ดทีม</p>
        </div>
        <button onClick={exportReport} className="flex items-center gap-2 rounded-lg px-4 py-2 border border-gray-200 text-[12.5px] font-semibold">
          <Download size={14} /> ส่งออกรายงานทีม (CSV)
        </button>
      </div>

      <div className="grid grid-cols-3 gap-5 mb-6">
        {/* Roster sorted by real risk — previously this page only had an
            empty "เลือกพนักงาน" dropdown with no way to tell who needed
            attention first; a manager with a large team had to already
            know that before even opening this page. */}
        <div className="col-span-2 rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="text-muted" />
              <span className="text-[13.5px] font-bold text-ink">ทีมของฉัน — เรียงตามความเสี่ยง</span>
            </div>
            {/* Group Score (TEAM_GROUP_SCORING_DESIGN.md §5.3) — same
                shared formula the executive sees for this same team. */}
            <GroupScoreDisplay
              compact
              groupScore={summary.groupScore}
              passedMemberCount={summary.passedMemberCount}
              mandatoryMemberCount={summary.mandatoryMemberCount}
            />
          </div>
          {roster.length === 0 ? (
            <div className="text-[12px] text-muted text-center py-4">ยังไม่มีสมาชิกในทีม</div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              {roster.map((m) => (
                <button
                  key={m.userId}
                  onClick={() => setSelectedMemberId(m.userId)}
                  className={`text-left rounded-xl border p-3 ${
                    selectedMemberId === m.userId ? "border-teal bg-tealbg" : "border-gray-100 hover:bg-gray-50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-semibold text-ink truncate">{m.userDisplayName}</span>
                    <Pill tone={HEALTH_META[m.health].tone}>{HEALTH_META[m.health].label}</Pill>
                  </div>
                  {m.position && <div className="text-[11px] text-muted mt-0.5">{m.position}</div>}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* แนวโน้มอัตราเรียนจบ 6 เดือน — same monthlyCompletion data /manager
            already computes, no new backend query. Under ui_v2 the team dashboard owns this
            chart, so this page keeps only the individual report and the export. */}
        {!uiV2 && (
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center gap-2 mb-3">
            <TrendingUp size={16} className="text-teal" />
            <span className="text-[13.5px] font-bold text-ink">แนวโน้มอัตราเรียนจบ 6 เดือน</span>
          </div>
          {summary.monthlyCompletion.every((m) => m.completionRate === null) ? (
            <div className="text-[12px] text-muted text-center py-6">ยังไม่มีข้อมูลย้อนหลังพอ</div>
          ) : (
            <ResponsiveContainer width="100%" height={190}>
              <LineChart data={summary.monthlyCompletion} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="rgb(var(--c-line))" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} width={40} unit="%" />
                <Tooltip formatter={(v) => `${v ?? 0}%`} labelFormatter={(label) => `เดือน ${label}`} />
                <Line type="monotone" dataKey="completionRate" stroke="rgb(var(--c-ok))" strokeWidth={2.5} dot={{ r: 3 }} connectNulls={false} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
        )}
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white p-5 mb-6">
        <div className="flex items-center gap-2 mb-3">
          <User size={16} className="text-teal" />
          <span className="text-[13.5px] font-bold text-ink">รายงานรายบุคคล</span>
        </div>
        <p className="text-[12px] text-muted mb-3">เลือกพนักงานในทีมเพื่อดูขั้นตอนการเรียนและผลการเรียนทั้งหมดของคนนั้น (หรือคลิกที่การ์ดด้านบน)</p>
        <div className="mb-4">
          <Combobox
            items={summary.members.map((m) => ({ key: m.userId, label: safeDisplayName(m.userDisplayName), subLabel: m.position }))}
            value={selectedMemberId}
            onChange={setSelectedMemberId}
            placeholder="ค้นหาพนักงาน..."
            clearLabel="— เลือกพนักงาน —"
          />
        </div>

        {selectedMember && (
          <>
            <div className="flex items-center justify-between mb-3">
              <div className="grid grid-cols-4 gap-3 flex-1">
                <div className="rounded-xl bg-surface px-3 py-2.5 text-center">
                  <div className="text-[16px] font-bold text-ink">{memberPassed.length}/{memberRows.length}</div>
                  <div className="text-[10.5px] text-muted mt-0.5">รายวิชาที่ผ่านแล้ว</div>
                </div>
                <div className="rounded-xl bg-surface px-3 py-2.5 text-center">
                  <div className="text-[16px] font-bold text-ink">{memberAvgScore}</div>
                  <div className="text-[10.5px] text-muted mt-0.5">คะแนนเฉลี่ย</div>
                </div>
                <div className="rounded-xl bg-surface px-3 py-2.5 text-center">
                  <div className="text-[16px] font-bold text-ink">{memberTotalAttempts}</div>
                  <div className="text-[10.5px] text-muted mt-0.5">ครั้งที่ทำแบบทดสอบรวม</div>
                </div>
                <div className="rounded-xl bg-surface px-3 py-2.5 text-center">
                  <div className="text-[16px] font-bold" style={{ color: memberTotalResets > 0 ? "rgb(var(--c-red))" : "rgb(var(--c-ink))" }}>
                    {memberTotalResets}
                  </div>
                  <div className="text-[10.5px] text-muted mt-0.5">ครั้งที่ถูกรีเซ็ตรวม</div>
                </div>
              </div>
              <button
                onClick={exportMemberReport}
                className="ml-4 flex items-center gap-1.5 rounded-lg px-3 py-2 border border-gray-200 text-[12px] font-semibold shrink-0"
              >
                <Download size={13} /> ส่งออก
              </button>
            </div>

            {memberRows.length === 0 ? (
              <div className="text-[12px] text-muted py-3 text-center">ยังไม่มีข้อมูลการเรียนของพนักงานคนนี้</div>
            ) : (
              <div className="overflow-y-auto" style={{ maxHeight: 360 }}>
              <table className="w-full text-[12px]">
                <thead className="sticky top-0 bg-white">
                  <tr className="text-left text-muted border-b border-gray-100">
                    <th className="pb-2">รายวิชา</th>
                    <th className="pb-2">สถานะ</th>
                    <th className="pb-2">ความคืบหน้า</th>
                    <th className="pb-2">คะแนนล่าสุด</th>
                    <th className="pb-2">ทำแบบทดสอบ</th>
                    <th className="pb-2">รีเซ็ต</th>
                    <th className="pb-2">อัปเดตล่าสุด</th>
                  </tr>
                </thead>
                <tbody>
                  {memberRows.map((r) => (
                    <tr key={r.enrollmentId} className="border-b border-gray-50 last:border-0">
                      <td className="py-1.5">
                        <div className="font-semibold text-ink">{r.courseCode}</div>
                        <div className="text-[11px] text-muted">{r.courseTitle}</div>
                      </td>
                      <td className="py-1.5">
                        <Pill tone={statusMeta(r).tone}>{statusMeta(r).label}</Pill>
                      </td>
                      <td className="py-1.5">{r.progressPercent}%</td>
                      <td className="py-1.5">{scoreLabel(r)}</td>
                      <td className="py-1.5">{r.totalAttempts} ครั้ง</td>
                      <td className="py-1.5">
                        {r.resetCount > 0 ? <Pill tone="red">{r.resetCount} ครั้ง</Pill> : "-"}
                      </td>
                      <td className="py-1.5 text-muted">{new Date(r.updatedAt).toLocaleDateString("th-TH")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
