"use client";

import Link from "next/link";
import { useState } from "react";
import { Download } from "lucide-react";
import type { ExecutiveSummary } from "@/lib/api";
import {
  DECISION_LABEL, TARGET, buildDecisions, buildDeptBars, buildExecKpis, buildHeatmap, buildImproveRows, type DecisionLevel,
} from "@/lib/executive-dashboard-v2";
import { STATUS_BG_CLASS, STATUS_TEXT_CLASS, formatPercent } from "@/lib/status-v2";
import { KpiCard } from "./KpiCard";
import { EmptyState } from "./EmptyState";

export const EXEC_RANGES = [
  { value: "last-month", label: "เดือนล่าสุด", text: "เดือนล่าสุด" },
  { value: "last-quarter", label: "ไตรมาสล่าสุด", text: "ไตรมาสล่าสุด" },
  { value: "last-year", label: "ปีล่าสุด", text: "ปีล่าสุด" },
  { value: "all", label: "ทั้งหมด", text: "ทุกช่วงเวลา" },
] as const;

export interface ExecutiveDashboardV2Props {
  summary: ExecutiveSummary;
  dateRange: string;
  department: string;
  product: string;
  departments: readonly string[];
  onDateRange: (v: string) => void;
  onDepartment: (v: string) => void;
  onProduct: (v: string) => void;
  loadedAt: Date | null;
  onExport: () => void;
}

const CARD = "rounded-[20px] border border-v2-border bg-v2-surface p-6";
const H2 = "v2-head text-[20px] font-semibold";
const SELECT = "mt-1 block min-h-[44px] rounded-[12px] border border-v2-border bg-v2-surface px-3 text-[14px] text-v2-text";
const LEVEL_STYLE: Record<DecisionLevel, string> = {
  urgent: "border-v2-danger/50 bg-v2-danger/10",
  important: "border-v2-warning/50 bg-v2-warning/10",
  opportunity: "border-v2-accent/50 bg-v2-accent/10",
};
const LEVEL_TEXT: Record<DecisionLevel, string> = { urgent: "text-v2-danger", important: "text-v2-warning", opportunity: "text-v2-accent" };
const HEAT_STYLE = {
  success: "bg-v2-success/10 text-v2-success",
  warning: "bg-v2-warning/10 text-v2-warning",
  danger: "bg-v2-danger/10 text-v2-danger",
  none: "bg-v2-muted text-v2-sub",
} as const;

export function ExecutiveDashboardV2(p: ExecutiveDashboardV2Props) {
  const { summary } = p;
  const range = EXEC_RANGES.find((r) => r.value === p.dateRange);
  const rangeText = range?.text ?? "ช่วงที่เลือก";
  const kpis = buildExecKpis(summary, rangeText);
  const bars = buildDeptBars(summary);
  const decisions = buildDecisions(summary);
  const heat = buildHeatmap(summary);
  const improve = buildImproveRows(summary);
  const [showOverdue, setShowOverdue] = useState(false);
  const overdueList = summary.overdueLearnerList ?? [];

  return (
    <div className="mx-auto flex max-w-[1360px] flex-col gap-6 px-4 py-6 md:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="v2-head text-[28px] font-semibold leading-tight">ภาพรวมองค์กร</h1>
          <div className="text-[15px] text-v2-sub">
            {rangeText} · {summary.activeLearners.total} พนักงาน · ไม่รวมบัญชีทดสอบ
            {p.loadedAt ? ` · อัปเดต ${p.loadedAt.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })} น.` : ""}
          </div>
        </div>
        <button type="button" onClick={p.onExport} className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] bg-v2-brand px-5 text-[15px] font-semibold text-v2-on-brand">
          <Download size={16} aria-hidden="true" /> ส่งออกรายงาน
        </button>
      </header>

      <div className="flex flex-wrap gap-4">
        <label className="text-[13px] text-v2-sub">ช่วงเวลา
          <select className={SELECT} value={p.dateRange} onChange={(e) => p.onDateRange(e.target.value)}>
            {EXEC_RANGES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </label>
        <label className="text-[13px] text-v2-sub">แผนก
          <select className={SELECT} value={p.department} onChange={(e) => p.onDepartment(e.target.value)}>
            <option value="">ทุกแผนก</option>
            {p.departments.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </label>
        <label className="text-[13px] text-v2-sub">Program
          <select className={SELECT} value={p.product} onChange={(e) => p.onProduct(e.target.value)}>
            <option value="">ทุก Program</option>
            {summary.availableProducts.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {kpis.map((k) => (
          <KpiCard key={k.key} label={k.label} value={k.value} def={k.def} status={k.status} topBar
            percent={k.percent === null ? undefined : k.percent} target={k.percent === null ? undefined : TARGET}
            action={k.action ? { label: showOverdue ? "ซ่อนรายชื่อ" : "ดูรายชื่อ", onClick: () => setShowOverdue((v) => !v), expanded: showOverdue } : undefined} />
        ))}
      </div>

      {showOverdue && (
        <section className={CARD} aria-labelledby="v2-overdue">
          <h2 id="v2-overdue" className={H2}>ผู้เรียนที่เกินกำหนด ({overdueList.length} คน)</h2>
          {overdueList.length === 0 ? (
            <div className="mt-3"><EmptyState>ไม่พบรายชื่อ</EmptyState></div>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-[14px]">
                <thead>
                  <tr className="border-b border-v2-border text-[13px] text-v2-sub">
                    <th scope="col" className="py-2 pr-3 font-medium">พนักงาน</th>
                    <th scope="col" className="py-2 pr-3 font-medium">แผนก</th>
                    <th scope="col" className="py-2 font-medium">รายวิชาที่เกินกำหนด</th>
                  </tr>
                </thead>
                <tbody>
                  {overdueList.map((o) => (
                    <tr key={o.userId} className="border-b border-v2-border align-top last:border-0">
                      <td className="py-3 pr-3 font-medium">
                        {o.name}
                        {o.excludedFromReports && <div className="text-[12px] font-normal text-v2-sub">ไม่นับในหน้ารายงาน</div>}
                      </td>
                      <td className="py-3 pr-3">{o.department ?? "ไม่ระบุแผนก"}</td>
                      <td className="py-3">
                        {o.courses.map((c) => (
                          <div key={c.courseId}>{c.title} <span className="text-[13px] text-v2-danger">เกินกำหนด {c.daysOverdue} วัน</span></div>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <div className="grid gap-6 xl:grid-cols-[1.2fr_1fr]">
        <section className={CARD} aria-labelledby="v2-depts">
          <h2 id="v2-depts" className={H2}>อัตราเรียนจบแยกแผนก</h2>
          <p className="mt-1 text-[13px] text-v2-sub">เส้นประคือเป้า {TARGET}% · แผนกที่ยังไม่มีผู้เรียนแสดง “—”</p>
          {bars.length === 0 ? (
            <div className="mt-3"><EmptyState>ยังไม่มีข้อมูลแผนก</EmptyState></div>
          ) : (
            <ul className="mt-4 flex flex-col gap-3">
              {bars.map((b) => (
                <li key={b.department} className="grid items-center gap-3" style={{ gridTemplateColumns: "minmax(110px, 160px) 1fr 52px" }}>
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-medium" title={b.department}>{b.department}</div>
                    <div className="text-[12px] text-v2-sub">{b.enrollments} รายวิชาที่ลงทะเบียน</div>
                  </div>
                  <div role="img" aria-label={`${b.department} ${formatPercent(b.value)} เป้า ${TARGET}%`} className="relative h-4 rounded-full bg-v2-muted">
                    {b.value !== null && <div className={`h-full rounded-full ${STATUS_BG_CLASS[b.status]}`} style={{ width: `${Math.min(100, Math.max(0, b.value))}%` }} />}
                    <div aria-hidden="true" className="absolute -bottom-1 -top-1 border-l-2 border-dashed border-v2-ink" style={{ left: `${TARGET}%` }} />
                  </div>
                  <div className={`text-right text-[14px] font-semibold ${STATUS_TEXT_CLASS[b.status]}`}>{formatPercent(b.value)}</div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={CARD} aria-labelledby="v2-decide">
          <h2 id="v2-decide" className={H2}>ต้องตัดสินใจ</h2>
          {decisions.length === 0 ? (
            <div className="mt-3"><EmptyState>ไม่มีเรื่องที่ต้องตัดสินใจตอนนี้</EmptyState></div>
          ) : (
            <ul className="mt-4 flex max-h-[420px] flex-col gap-3 overflow-y-auto pr-1">
              {decisions.map((d, i) => (
                <li key={i} className={`rounded-[14px] border p-4 ${LEVEL_STYLE[d.level]}`}>
                  <div className={`text-[12px] font-semibold ${LEVEL_TEXT[d.level]}`}>{DECISION_LABEL[d.level]}</div>
                  <div className="text-[15px] font-medium">{d.title}</div>
                  <div className="text-[13px] text-v2-sub">{d.detail}</div>
                  <Link href={d.href} className="mt-1 inline-flex min-h-[40px] items-center text-[14px] font-medium text-v2-accent underline">{d.linkLabel}</Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className={CARD} aria-labelledby="v2-heat">
        <h2 id="v2-heat" className={H2}>อัตราเรียนจบ: แผนก × Program</h2>
        <ul className="mt-2 flex flex-wrap gap-3 text-[12px] text-v2-sub" aria-label="คำอธิบายสี">
          <li><span className={`mr-1 inline-block rounded px-2 ${HEAT_STYLE.success}`}>≥ 80%</span>ถึงเป้า</li>
          <li><span className={`mr-1 inline-block rounded px-2 ${HEAT_STYLE.warning}`}>50–79%</span>ใกล้เป้า</li>
          <li><span className={`mr-1 inline-block rounded px-2 ${HEAT_STYLE.danger}`}>&lt; 50%</span>ต่ำกว่าเป้า</li>
          <li><span className={`mr-1 inline-block rounded px-2 ${HEAT_STYLE.none}`}>—</span>ไม่มีผู้เรียน</li>
        </ul>
        {heat.departments.length === 0 ? (
          <div className="mt-3"><EmptyState>ยังไม่มีข้อมูลแผนกและ Program</EmptyState></div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[480px] text-[14px]">
              <thead>
                <tr className="text-left text-[13px] text-v2-sub">
                  <th scope="col" className="py-2 pr-3 font-medium">แผนก</th>
                  {heat.products.map((x) => <th key={x} scope="col" className="px-2 py-2 text-center font-medium">{x}</th>)}
                </tr>
              </thead>
              <tbody>
                {heat.departments.map((d) => (
                  <tr key={d} className="border-t border-v2-border">
                    <th scope="row" className="py-2 pr-3 text-left font-medium">{d}</th>
                    {heat.products.map((x) => {
                      const c = heat.cell(d, x);
                      return (
                        <td key={x} className="px-2 py-2 text-center">
                          <span className={`inline-block min-w-[56px] rounded-[8px] px-2 py-1 font-semibold ${HEAT_STYLE[c.status]}`} title={`${d} · ${x}: ${c.enrollments} รายวิชาที่ลงทะเบียน`}>
                            {formatPercent(c.value)}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={CARD} aria-labelledby="v2-improve">
        <h2 id="v2-improve" className={H2}>รายวิชาที่ควรปรับปรุง</h2>
        {improve.length === 0 ? (
          <div className="mt-3"><EmptyState>ทุกรายวิชาที่มีผู้เรียนถึงเป้าแล้ว</EmptyState></div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[14px]">
              <thead>
                <tr className="border-b border-v2-border text-[13px] text-v2-sub">
                  <th scope="col" className="py-2 pr-3 font-medium">รายวิชา</th>
                  <th scope="col" className="py-2 pr-3 font-medium">ผู้เรียน</th>
                  <th scope="col" className="py-2 pr-3 font-medium">เรียนจบ</th>
                  <th scope="col" className="py-2 pr-3 font-medium">สอบผ่าน</th>
                  <th scope="col" className="py-2 font-medium">สาเหตุหลัก</th>
                </tr>
              </thead>
              <tbody>
                {improve.map((c) => (
                  <tr key={c.courseId} className="border-b border-v2-border last:border-0">
                    <td className="py-3 pr-3"><div className="font-medium">{c.code}</div><div className="text-[12px] text-v2-sub">{c.title}</div></td>
                    <td className="py-3 pr-3">{c.learners} คน</td>
                    <td className="py-3 pr-3">{formatPercent(c.completionRate)}</td>
                    <td className="py-3 pr-3">{formatPercent(c.passRate)}</td>
                    <td className="py-3">{c.cause}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
