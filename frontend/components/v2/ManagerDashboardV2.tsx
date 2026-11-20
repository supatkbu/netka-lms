"use client";

import Link from "next/link";
import { useState } from "react";
import { Download } from "lucide-react";
import type { MemberHealth, TeamDashboardSummary, TeamSkillRow } from "@/lib/api";
import {
  HEALTH_LABEL, buildCareCards, buildKpis, buildMemberRows, monthlyPoints, topSkillGaps, COMPLETION_TARGET,
} from "@/lib/manager-dashboard-v2";
import { statusFromPercent, type Status } from "@/lib/status-v2";
import { ThaiDateInput } from "@/components/ui/ThaiDateInput";
import { KpiCard } from "./KpiCard";
import { ProgressBar } from "./ProgressBar";
import { EmptyState } from "./EmptyState";
import { LineChart } from "./LineChart";

export const RANGES = [
  { value: "last-month", label: "เดือน", text: "1 เดือนล่าสุด" },
  { value: "last-quarter", label: "ไตรมาส", text: "ไตรมาสล่าสุด" },
  { value: "last-year", label: "ปี", text: "1 ปีล่าสุด" },
] as const;

export interface ManagerDashboardV2Props {
  summary: TeamDashboardSummary;
  skillRows: TeamSkillRow[] | null;
  managerName: string;
  position?: string;
  loadedAt: Date | null;
  dateRange: string;
  onDateRange: (v: string) => void;
  onExport: () => void;
  onExtend: (enrollmentId: string, date: string) => Promise<void>;
}

const CARD = "rounded-[20px] border border-v2-border bg-v2-surface p-6";
const H2 = "v2-head text-[20px] font-semibold";
const BTN = "inline-flex min-h-[40px] items-center rounded-[10px] bg-v2-muted px-4 text-[14px] font-medium hover:bg-v2-border";
const HEALTH_BADGE: Record<MemberHealth, string> = {
  urgent: "bg-v2-danger/10 text-v2-danger",
  "at-risk": "bg-v2-danger/10 text-v2-danger",
  watch: "bg-v2-warning/10 text-v2-warning",
  normal: "bg-v2-success/10 text-v2-success",
};

function lastActivityText(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });
}

export function ManagerDashboardV2(p: ManagerDashboardV2Props) {
  const { summary } = p;
  const kpis = buildKpis(summary);
  const care = buildCareCards(summary);
  const members = buildMemberRows(summary);
  const gaps = topSkillGaps(p.skillRows);
  const points = monthlyPoints(summary.monthlyCompletion);
  const hasMonthly = points.some((x) => x.value !== null);
  const range = RANGES.find((r) => r.value === p.dateRange);
  const [extending, setExtending] = useState<string | null>(null);
  const [extendDate, setExtendDate] = useState("");
  const [extendError, setExtendError] = useState<string | null>(null);

  const saveExtend = async (enrollmentId: string) => {
    if (!extendDate) return;
    setExtendError(null);
    try { await p.onExtend(enrollmentId, extendDate); setExtending(null); setExtendDate(""); }
    catch { setExtendError("ขยายกำหนดไม่สำเร็จ ลองอีกครั้ง"); }
  };

  return (
    <div className="mx-auto flex max-w-[1360px] flex-col gap-6 px-4 py-6 md:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="v2-head text-[28px] font-semibold leading-tight">ภาพรวมทีม</h1>
          <div className="text-[15px] text-v2-sub">
            ทีมของ {p.managerName}{p.position ? ` (${p.position})` : ""} · {summary.teamSize} คน ·{" "}
            {range ? range.text : "ทุกช่วงเวลา"}
            {p.loadedAt ? ` · อัปเดต ${p.loadedAt.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })} น.` : ""}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div role="group" aria-label="ช่วงเวลา" className="inline-flex rounded-[12px] bg-v2-muted p-1">
            {RANGES.map((r) => (
              <button key={r.value} type="button" aria-pressed={p.dateRange === r.value} onClick={() => p.onDateRange(r.value)}
                className={`min-h-[40px] rounded-[10px] px-4 text-[14px] font-medium ${p.dateRange === r.value ? "bg-v2-surface shadow-sm" : "text-v2-sub"}`}>
                {r.label}
              </button>
            ))}
          </div>
          <button type="button" onClick={p.onExport} className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] bg-v2-brand px-5 text-[15px] font-semibold text-v2-on-brand">
            <Download size={16} aria-hidden="true" /> ส่งออก CSV
          </button>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((k) => (
          <KpiCard key={k.key} label={k.label} value={k.value} def={k.def}
            status={(k.percent === null ? "none" : statusFromPercent(k.percent)) as Status}
            percent={k.percent === null && k.key === "hours" ? undefined : k.percent} target={k.target} />
        ))}
      </div>

      <section className={CARD} aria-labelledby="v2-care">
        <h2 id="v2-care" className={H2}>ต้องดูแลสัปดาห์นี้</h2>
        <p className="mt-1 text-[13px] text-v2-sub">
          ระบบเลือกคนที่เกินกำหนด สอบไม่ผ่านซ้ำ หรือเริ่มเรียนเกิน 14 วันแล้วยังก้าวหน้าช้า เรียงจากเร่งด่วนที่สุด
        </p>
        {care.length === 0 ? (
          <div className="mt-3"><EmptyState>ทุกคนในทีมอยู่ในเกณฑ์ปกติ</EmptyState></div>
        ) : (
          <ul className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {care.map((c) => (
              <li key={c.userId} className="flex flex-col gap-2 rounded-[16px] border border-v2-border p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-[15px] font-semibold">{c.name}</div>
                    {c.position && <div className="truncate text-[12px] text-v2-sub">{c.position}</div>}
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${HEALTH_BADGE[c.health]}`}>{c.reason}</span>
                </div>
                <div className="text-[13px] text-v2-sub">{c.detail}</div>
                <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
                  {c.extendEnrollmentId && extending !== c.extendEnrollmentId && (
                    <button type="button" className={BTN} onClick={() => { setExtending(c.extendEnrollmentId!); setExtendDate(c.extendFrom ?? ""); setExtendError(null); }}>ขยายกำหนด</button>
                  )}
                  <Link href="/manager/coaching" className={BTN}>ให้ Feedback</Link>
                </div>
                {extending === c.extendEnrollmentId && c.extendEnrollmentId && (
                  <div className="flex flex-wrap items-center gap-2">
                    <ThaiDateInput aria-label={`วันครบกำหนดใหม่ของ ${c.name}`} value={extendDate} onChange={(e) => setExtendDate(e.target.value)}
                      className="min-h-[40px] rounded-[10px] border border-v2-border px-3 text-[14px]" />
                    <button type="button" onClick={() => saveExtend(c.extendEnrollmentId!)} className="min-h-[40px] rounded-[10px] bg-v2-ink px-4 text-[14px] font-semibold text-v2-on-ink">บันทึก</button>
                    <button type="button" onClick={() => setExtending(null)} className="min-h-[40px] rounded-[10px] bg-v2-muted px-4 text-[14px]">ยกเลิก</button>
                    {extendError && <div role="alert" className="w-full text-[13px] text-v2-danger">{extendError}</div>}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
        <section className={`${CARD} min-w-0`} aria-labelledby="v2-members">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="v2-members" className={H2}>สมาชิกในทีม</h2>
            <Link href="/manager/members" className="min-h-[40px] content-center text-[14px] font-medium text-v2-accent underline">ดูรายละเอียดสมาชิก</Link>
          </div>
          {members.length === 0 ? (
            <div className="mt-3"><EmptyState>ยังไม่มีสมาชิกในทีม ติดต่อแอดมินเพื่อกำหนดโครงสร้างทีม</EmptyState></div>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-[14px]">
                <thead>
                  <tr className="border-b border-v2-border text-[13px] text-v2-sub">
                    <th scope="col" className="py-2 pr-3 font-medium">สมาชิก</th>
                    <th scope="col" className="py-2 pr-3 font-medium">รายวิชาบังคับ</th>
                    <th scope="col" className="py-2 pr-3 font-medium">กำลังเรียน</th>
                    <th scope="col" className="py-2 pr-3 font-medium">เรียนล่าสุด</th>
                    <th scope="col" className="py-2 font-medium">สถานะ</th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((m) => {
                    const mp = m.mandatoryTotal > 0 ? (m.mandatoryPassed / m.mandatoryTotal) * 100 : null;
                    return (
                      <tr key={m.userId} className="border-b border-v2-border last:border-0 align-top">
                        <td className="py-3 pr-3">
                          <Link href="/manager/members" className="font-medium hover:underline">{m.name}</Link>
                          {m.position && <div className="text-[12px] text-v2-sub">{m.position}</div>}
                        </td>
                        <td className="py-3 pr-3" style={{ minWidth: 140 }}>
                          {mp === null ? <span className="text-v2-sub">—</span> : (
                            <>
                              <div className="mb-1 text-[13px]">ผ่าน {m.mandatoryPassed}/{m.mandatoryTotal}</div>
                              <ProgressBar value={mp} height={6} label={`ผ่านรายวิชาบังคับ ${m.mandatoryPassed} จาก ${m.mandatoryTotal}`} />
                            </>
                          )}
                        </td>
                        <td className="py-3 pr-3" style={{ minWidth: 150 }}>
                          {m.learning ? (
                            <>
                              <div className="truncate text-[13px]" title={m.learning.title}>{m.learning.code}</div>
                              <div className="text-[12px] text-v2-sub">
                                {m.learning.notStarted ? "ยังไม่เริ่ม" : `${Math.round(m.learning.progress)}%`}
                                {m.learning.otherOpen > 0 && ` · อีก ${m.learning.otherOpen} วิชา`}
                              </div>
                            </>
                          ) : <span className="text-v2-sub">—</span>}
                        </td>
                        <td className="py-3 pr-3 text-[13px]">{lastActivityText(m.lastActivity)}</td>
                        <td className="py-3">
                          <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${HEALTH_BADGE[m.health]}`}>{HEALTH_LABEL[m.health]}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="flex flex-col gap-6">
          <section className={CARD} aria-labelledby="v2-trend">
            <h2 id="v2-trend" className={H2}>อัตราเรียนจบรายเดือน</h2>
            <p className="mt-1 text-[13px] text-v2-sub">% ของคนที่เริ่มเรียนในเดือนนั้นที่เรียนจบแล้ว ณ ปัจจุบัน</p>
            {hasMonthly ? (
              <div className="mt-3">
                <LineChart
                  points={points.map((x) => ({ label: x.month, value: x.value, open: x.current }))}
                  target={COMPLETION_TARGET}
                  ariaLabel={`อัตราเรียนจบรายเดือน ${points.map((x) => `${x.month} ${x.value === null ? "ไม่มีข้อมูล" : `${x.value}%`}`).join(" ")} เป้า ${COMPLETION_TARGET}%`}
                />
                <div className="text-[12px] text-v2-sub">* เดือนล่าสุดยังเรียนไม่จบ ค่าจึงมักต่ำกว่าความจริง</div>
              </div>
            ) : (
              <div className="mt-3"><EmptyState>ยังไม่มีข้อมูลการเรียนรายเดือนในช่วงเวลาที่เลือก</EmptyState></div>
            )}
          </section>

          <section className={CARD} aria-labelledby="v2-gaps">
            <h2 id="v2-gaps" className={H2}>ทักษะที่ทีมยังขาดมากที่สุด</h2>
            {p.skillRows === null ? (
              <div className="mt-3"><EmptyState>โหลดข้อมูลทักษะไม่สำเร็จ ลองรีเฟรชหน้านี้</EmptyState></div>
            ) : gaps.length === 0 ? (
              <div className="mt-3"><EmptyState>ยังไม่มีทักษะที่ต่ำกว่าเป้า หรือยังไม่ได้ตั้งเป้าทักษะของตำแหน่ง</EmptyState></div>
            ) : (
              <ol className="mt-3 flex flex-col gap-3">
                {gaps.map((g, i) => (
                  <li key={g.skill}>
                    <div className="mb-1 flex justify-between gap-2 text-[14px]">
                      <span className="min-w-0 truncate"><span className="text-v2-sub">{i + 1}.</span> {g.skill}</span>
                      <span className="shrink-0 text-[13px] text-v2-sub">{g.missing}/{g.total} คน</span>
                    </div>
                    <ProgressBar value={g.total ? (g.missing / g.total) * 100 : null} status="danger" height={6} label={`${g.skill} ยังไม่ถึงเป้า ${g.missing} จาก ${g.total} คน`} />
                  </li>
                ))}
              </ol>
            )}
            <Link href="/manager/skills" className="mt-3 inline-flex min-h-[40px] items-center text-[14px] font-medium text-v2-accent underline">ดูทักษะของทีมทั้งหมด</Link>
          </section>
        </div>
      </div>
    </div>
  );
}
