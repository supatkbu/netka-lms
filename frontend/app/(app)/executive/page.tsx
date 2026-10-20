"use client";

import { Fragment, useEffect, useState } from "react";
import { useAsyncData } from "@/hooks/useAsyncData";
import { SkeletonCards, SkeletonRows } from "@/components/ui/Skeleton";
import {
  Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, PolarAngleAxis, PolarGrid, Radar, RadarChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import {
  AlertTriangle, Award, Briefcase, CheckCircle2, Clock, Download, ShieldAlert, ShieldCheck, Sparkles, TrendingDown, TrendingUp, Users, X,
} from "lucide-react";
import { api, CourseCategory, DEPARTMENTS, ExecutiveSummary } from "@/lib/api";
import { Pill } from "@/components/ui/Pill";
import { AtRiskMembersList, GroupScoreDisplay } from "@/components/ui/GroupScorePanel";
import { useUiV2 } from "@/lib/ui-v2";
import { ExecutiveDashboardV2 } from "@/components/v2/ExecutiveDashboardV2";

const COMPLIANCE_META: Record<
  ExecutiveSummary["employeeResults"][number]["complianceStatus"],
  { label: string; tone: "teal" | "red" | "neutral" }
> = {
  compliant: { label: "ตรงตามกำหนด", tone: "teal" },
  overdue: { label: "เกินกำหนด", tone: "red" },
  "no-mandatory": { label: "ไม่มีรายวิชาบังคับ", tone: "neutral" },
};

const DATE_RANGES = [
  { value: "last-month", label: "เดือนล่าสุด" },
  { value: "last-quarter", label: "ไตรมาสล่าสุด" },
  { value: "last-year", label: "ปีล่าสุด" },
  { value: "all", label: "ทั้งหมด" },
];
const CATEGORIES: CourseCategory[] = ["Product", "Technical", "Sales", "Support", "Management"];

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

// Trend arrow — real "เทียบช่วงก่อน" delta (see dashboard.module.ts's
// summarizeScalars/prevCutoff), not a hardcoded number. Hidden entirely
// when dateRange="all" (no previous period to compare against) or the
// metric has no trend entry.
function Trend({ value, unit }: { value?: number; unit: "%" | "" }) {
  if (value === undefined) return null;
  const up = value >= 0;
  return (
    <div className={`flex items-center gap-1 mt-1 text-[11px] font-semibold ${up ? "text-teal" : "text-red"}`}>
      {up ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
      {up ? "+" : ""}
      {value}
      {unit} เทียบช่วงก่อน
    </div>
  );
}

function TeamKpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-surface px-2.5 py-2 text-center">
      <div className="text-[14px] font-bold text-ink">{value}</div>
      <div className="text-[10px] text-muted mt-0.5">{label}</div>
    </div>
  );
}

export default function ExecutivePage() {
  const uiV2 = useUiV2();
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [dateRange, setDateRange] = useState("last-quarter");
  const [department, setDepartment] = useState("");
  const [product, setProduct] = useState("");
  const [category, setCategory] = useState("");
  const [showAtRiskManagersOnly, setShowAtRiskManagersOnly] = useState(false);
  const [showOverdueList, setShowOverdueList] = useState(false);
  const DEFAULT_DATE_RANGE = "last-quarter";
  const hasActiveFilters = dateRange !== DEFAULT_DATE_RANGE || department !== "" || product !== "" || category !== "";
  const clearFilters = () => {
    setDateRange(DEFAULT_DATE_RANGE);
    setDepartment("");
    setProduct("");
    setCategory("");
  };
  const { data: summary, loading, loadError: error } = useAsyncData<ExecutiveSummary>(
    () => api.dashboard.executive(dateRange, department || undefined, product || undefined, category || undefined),
    [dateRange, department, product, category]
  );
  const [deptCompetency, setDeptCompetency] = useState<
    { competencyName: string; category: string; avgReadiness: number; employeeCount: number }[]
  >([]);
  const [competencyLoading, setCompetencyLoading] = useState(false);

  // Competency Framework / Skill Gap — real per-department rollup (same
  // source as the manager/employee views, see SkillGapService.
  // getDepartmentCompetencySummary), scoped by the same department filter
  // as the rest of this dashboard. Needs one specific department picked,
  // same reasoning as Department Insights' equivalent report.
  useEffect(() => {
    if (!department) {
      setDeptCompetency([]);
      return;
    }
    setCompetencyLoading(true);
    api.skillGap
      .departmentSummary(department)
      .then(setDeptCompetency)
      .finally(() => setCompetencyLoading(false));
  }, [department]);

  useEffect(() => {
    if (summary) setLoadedAt(new Date());
  }, [summary]);

  const radarData = deptCompetency.map((c) => ({ skill: c.competencyName, readiness: c.avgReadiness }));

  // Real grouping key from the backend (SkillGapService.resolveCategory) —
  // same admin-authored CompetencySkill catalog category the "แท็กทักษะ"
  // step uses, so this reads as sections instead of one long mixed list.
  const deptCompetencyByCategory = new Map<string, typeof deptCompetency>();
  for (const c of deptCompetency) {
    const key = c.category ?? "อื่นๆ";
    if (!deptCompetencyByCategory.has(key)) deptCompetencyByCategory.set(key, []);
    deptCompetencyByCategory.get(key)!.push(c);
  }

  if (loading && !summary) return (
    <div className="p-8 max-w-6xl mx-auto">
      <SkeletonCards count={6} className="mb-6" />
      <SkeletonRows count={5} />
    </div>
  );
  if (error) return <div className="p-8 text-sm text-red">โหลดข้อมูลไม่สำเร็จ: {error}</div>;
  if (!summary) return null;

  // Window the KPI cards below are computed over, shown on the cards that are
  // range-dependent so they cannot be mistaken for the 90-day Reports figures.
  const rangeLabel = DATE_RANGES.find((r) => r.value === dateRange)?.label ?? "";
  const cards = [
    {
      label: "อัตราเรียนจบ", v: `${summary.completionRate}%`, icon: TrendingUp, bg: "rgb(var(--c-blue-50))", color: "#4F46E5",
      trend: summary.trends?.completionRate,
    },
    {
      label: "ผู้เรียนที่มีกิจกรรม", v: `${summary.activeLearners.active}/${summary.activeLearners.total}`, icon: Users, bg: "rgb(var(--c-blue-50))", color: "rgb(var(--c-accent))",
      trend: summary.trends?.activeLearners, unit: "" as const, sub: `ทำข้อสอบ เรียนจบบทเรียน หรือมีเวลาเรียนใน${rangeLabel}`,
    },
    {
      label: "ชั่วโมงหลักสูตรที่เรียนจบ", v: summary.learningHours.toLocaleString(), icon: Clock, bg: "rgb(var(--c-amberbg))", color: "rgb(var(--c-amber))",
      trend: summary.trends?.learningHours, unit: "" as const, sub: `ผลรวมชั่วโมงของรายวิชาที่จบ (${rangeLabel}) ไม่ใช่เวลาเรียนจริง`,
    },
    {
      label: "การปฏิบัติตามรายวิชาบังคับ", v: `${summary.mandatoryCompliance.rate}%`, icon: ShieldCheck, bg: "rgb(var(--c-okbg))", color: "rgb(var(--c-ok))",
      trend: summary.trends?.mandatoryComplianceRate, sub: `เหลือ ${summary.mandatoryCompliance.notPassed} คนยังไม่ผ่าน`,
    },
    {
      label: "อัตราสอบผ่าน", v: `${summary.assessmentPassRate}%`, icon: CheckCircle2, bg: "rgb(var(--c-okbg))", color: "#0D9488",
      trend: summary.trends?.assessmentPassRate, sub: `ทุกครั้งที่สอบ · ผ่านครั้งแรก ${summary.firstAttemptPassRate}%`,
    },
    {
      label: "ผู้เรียนที่เกินกำหนด", v: `${summary.overdueLearners} คน`, icon: AlertTriangle, bg: "rgb(var(--c-redbg))", color: "rgb(var(--c-red))",
      onClick: summary.overdueLearners > 0 ? () => setShowOverdueList(true) : undefined,
      sub: summary.overdueLearners > 0 ? "กดเพื่อดูรายชื่อ" : undefined,
    },
  ];

  // Ranks the worst-off teams first instead of whatever order the backend
  // happened to return — with 20-30 managers, scanning every card to find
  // who's actually struggling doesn't scale. Same "ต้องติดตาม" signal the
  // red pill already uses (atRiskMembers.length), then teamOverdue, then
  // completion rate as tiebreakers — never a fabricated risk score.
  const atRiskManagerCount = summary.managerSummary.filter((m) => m.atRiskMembers.length > 0).length;
  const rankedManagerSummary = [...summary.managerSummary]
    .filter((m) => !showAtRiskManagersOnly || m.atRiskMembers.length > 0)
    .sort((a, b) =>
      b.atRiskMembers.length - a.atRiskMembers.length ||
      b.teamOverdue - a.teamOverdue ||
      a.teamCompletionRate - b.teamCompletionRate
    );

  const funnelSteps = [
    { label: "มอบหมายแล้ว", value: summary.learningFunnel.assigned },
    { label: "พยายามทำแบบทดสอบ", value: summary.learningFunnel.attempted },
    { label: "ผ่านแล้ว", value: summary.learningFunnel.passed },
  ];
  const funnelMax = Math.max(1, funnelSteps[0]?.value ?? 1);

  const exportReport = () =>
    downloadCsv(`executive-summary-${dateRange}.csv`, [
      ["ตัวชี้วัด", "ค่า"],
      ["อัตราเรียนจบ", `${summary.completionRate}%`],
      ["ผู้เรียนที่ลงทะเบียนเรียน", `${summary.activeLearners.active}/${summary.activeLearners.total}`],
      ["ชั่วโมงหลักสูตรที่เรียนจบ", summary.learningHours],
      ["การปฏิบัติตามรายวิชาบังคับ", `${summary.mandatoryCompliance.rate}%`],
      ["อัตราสอบผ่าน", `${summary.assessmentPassRate}%`],
      ["ผู้เรียนที่เกินกำหนด", summary.overdueLearners],
      ...summary.departmentPerformance.map((d) => [`Department: ${d.department}`, `${d.completionRate}%`]),
      ...summary.coursePerformance.map((c) => [`Course: ${c.code}`, `${c.completionRate}%`]),
      [],
      ["แผนก", "Product", "อัตราเรียนจบ", "จำนวน enrollment"],
      ...summary.departmentProductMatrix.map((c) => [c.department, c.product, c.completionRate === null ? "ไม่มีข้อมูล" : `${c.completionRate}%`, c.enrollmentCount]),
      [],
      ["หัวหน้างาน", "แผนก", "จำนวนทีม", "อัตราเรียนจบทีม", "ปฏิบัติตามบังคับทีม", "คะแนนเฉลี่ยทีม", "ชั่วโมงเรียนทีม", "เกินกำหนด"],
      ...summary.managerSummary.map((m) => [
        m.name,
        m.department ?? "-",
        m.teamSize,
        `${m.teamCompletionRate}%`,
        `${m.teamComplianceRate}%`,
        m.teamAvgScore,
        m.teamLearningHours,
        m.teamOverdue,
      ]),
      [],
      ["พนักงาน", "แผนก", "หัวหน้างาน", "มอบหมาย", "ผ่านแล้ว", "คะแนนเฉลี่ย", "สถานะ"],
      ...summary.employeeResults.map((e) => [
        e.name,
        e.department ?? "-",
        e.managerName ?? "-",
        e.coursesAssigned,
        e.coursesPassed,
        e.avgScore,
        COMPLIANCE_META[e.complianceStatus].label,
      ]),
    ]);

  if (uiV2) {
    return (
      <ExecutiveDashboardV2
        summary={summary}
        dateRange={dateRange}
        department={department}
        product={product}
        departments={DEPARTMENTS}
        onDateRange={setDateRange}
        onDepartment={setDepartment}
        onProduct={setProduct}
        loadedAt={loadedAt}
        onExport={exportReport}
      />
    );
  }

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
        <div>
          <h1 className="font-bold text-2xl text-ink">แดชบอร์ดผู้บริหาร</h1>
          <p className="text-[13px] text-muted">ภาพรวมการเรียนรู้ทั้งองค์กร</p>
        </div>
        <button
          onClick={exportReport}
          className="flex items-center gap-2 rounded-lg px-4 py-2 border border-gray-200 text-[12.5px] font-semibold"
        >
          <Download size={14} /> ส่งออกรายงาน
        </button>
      </div>

      <div className="flex items-center gap-2 mb-6 flex-wrap">
        <select value={dateRange} onChange={(e) => setDateRange(e.target.value)} className="rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]">
          {DATE_RANGES.map((r) => (
            <option key={r.value} value={r.value}>ช่วงเวลา: {r.label}</option>
          ))}
        </select>
        <select value={department} onChange={(e) => setDepartment(e.target.value)} className="rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]">
          <option value="">แผนก: ทั้งหมด</option>
          {DEPARTMENTS.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
        <select value={product} onChange={(e) => setProduct(e.target.value)} className="rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]">
          <option value="">Product: ทั้งหมด</option>
          {summary.availableProducts.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]">
          <option value="">หมวดหมู่รายวิชา: ทั้งหมด</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        {hasActiveFilters && (
          <button
            onClick={clearFilters}
            className="flex items-center gap-1.5 rounded-lg px-3 py-2 border border-gray-200 bg-white text-gray-700 text-[12.5px] font-semibold hover:bg-gray-50"
          >
            <X size={13} /> ล้างตัวกรองทั้งหมด
          </button>
        )}
      </div>

      <div className="grid grid-cols-3 md:grid-cols-6 gap-4 mb-6">
        {cards.map((c) => {
          const body = (
            <>
              <div className="rounded-xl w-8 h-8 flex items-center justify-center mb-2" style={{ background: c.bg }}>
                <c.icon size={16} color={c.color} />
              </div>
              <div className="text-[11.5px] text-muted">{c.label}</div>
              <div className="text-2xl font-bold text-ink mt-1">{c.v}</div>
              {c.sub && <div className={`text-[11px] mt-1 ${c.onClick ? "text-red font-semibold underline" : "text-muted"}`}>{c.sub}</div>}
              <Trend value={c.trend} unit={c.unit ?? "%"} />
            </>
          );
          return c.onClick ? (
            <button
              key={c.label}
              type="button"
              onClick={c.onClick}
              className="rounded-2xl p-5 border border-gray-200 bg-white text-left hover:border-red hover:shadow-sm transition"
            >
              {body}
            </button>
          ) : (
            <div key={c.label} className="rounded-2xl p-5 border border-gray-200 bg-white">
              {body}
            </div>
          );
        })}
      </div>

      {showOverdueList && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setShowOverdueList(false)}>
          <div
            role="dialog"
            aria-label="รายชื่อผู้เรียนที่เกินกำหนด"
            className="rounded-xl bg-white p-5 w-[640px] max-w-[calc(100vw-32px)] max-h-[80vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <div className="text-[14px] font-bold text-ink flex items-center gap-1.5">
                <AlertTriangle size={15} className="text-red" /> ผู้เรียนที่เกินกำหนด ({summary.overdueLearners} คน)
              </div>
              <button onClick={() => setShowOverdueList(false)} aria-label="ปิดรายชื่อผู้เรียนที่เกินกำหนด" className="text-muted">
                <X size={16} />
              </button>
            </div>
            <div className="overflow-y-auto">
              {(summary.overdueLearnerList ?? []).length === 0 ? (
                <div className="text-[12px] text-muted py-6 text-center">ไม่พบรายชื่อ</div>
              ) : (
                <table className="w-full text-[12px]">
                  <thead className="sticky top-0 bg-white">
                    <tr className="text-left text-muted border-b border-gray-100">
                      <th className="pb-2">พนักงาน</th>
                      <th className="pb-2">แผนก</th>
                      <th className="pb-2">หัวหน้างาน</th>
                      <th className="pb-2">รายวิชาที่เกินกำหนด</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(summary.overdueLearnerList ?? []).map((p) => (
                      <tr key={p.userId} className="border-b border-gray-50 last:border-0 align-top">
                        <td className="py-2">
                          <div className="font-semibold text-ink">{p.name}</div>
                          {p.accountDeleted && <div className="text-[10.5px] text-muted">บัญชีถูกลบแล้ว</div>}
                          {p.excludedFromReports && <div className="text-[10.5px] text-muted" title="บัญชีนี้ถูกตั้งให้ไม่นับในรายงานและ KPI จึงไม่ปรากฏในหน้ารายงาน">ไม่นับในหน้ารายงาน</div>}
                        </td>
                        <td className="py-2">{p.department ?? "ไม่ระบุแผนก"}</td>
                        <td className="py-2">{p.managerName ?? "-"}</td>
                        <td className="py-2">
                          {p.courses.map((c) => (
                            <div key={c.courseId} className="mb-1 last:mb-0">
                              <div className="text-ink">{c.title}</div>
                              <div className="text-[11px] text-red">เกินกำหนด {c.daysOverdue} วัน (ครบ {c.dueDate})</div>
                            </div>
                          ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-3 gap-5 mb-6">
        <div className="rounded-2xl p-5 border border-gray-200 bg-white">
          <div className="text-[13.5px] font-bold text-ink mb-3">อัตราเรียนจบรายเดือน</div>
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={summary.monthlyCompletion}>
              <CartesianGrid stroke="rgb(var(--c-line))" />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Line type="monotone" dataKey="completionRate" stroke="rgb(var(--c-amber))" strokeWidth={2.5} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="rounded-2xl p-5 border border-gray-200 bg-white">
          <div className="text-[13.5px] font-bold text-ink mb-3">อัตราเรียนจบแยกแผนก</div>
          {summary.departmentPerformance.length === 0 ? (
            <div className="text-[12px] text-muted flex items-center justify-center" style={{ height: 200 }}>ยังไม่มีข้อมูล</div>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={summary.departmentPerformance} margin={{ top: 18, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="rgb(var(--c-line))" />
                {/* interval={0}: show every department name (Recharts otherwise
                    skips labels it thinks overlap, leaving bars under the wrong
                    name); long names are tilted instead of dropped. */}
                <XAxis dataKey="department" tick={{ fontSize: 11 }} interval={0} angle={-25} textAnchor="end" height={60} />
                <YAxis tick={{ fontSize: 11 }} domain={[0, 100]} unit="%" width={44} />
                <Tooltip />
                {/* completionRate can legitimately be 0 for a department with
                    no enrollments in the selected range — a 0-height bar
                    reads as "missing" rather than "zero", so always label
                    the real value on top regardless of bar height. */}
                <Bar dataKey="completionRate" fill="rgb(var(--c-ok))" radius={[6, 6, 0, 0]}>
                  <LabelList dataKey="completionRate" position="top" style={{ fontSize: 11, fill: "rgb(var(--c-muted))" }} formatter={(v) => `${v ?? 0}%`} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <ShieldAlert size={16} className="text-muted" />
              <span className="text-[13.5px] font-bold text-ink">การแจ้งเตือนผู้บริหาร</span>
            </div>
            {summary.alerts.length > 0 && <Pill tone="red">{summary.alerts.length}</Pill>}
          </div>
          {summary.alerts.length === 0 ? (
            <div className="text-[12px] text-muted">ไม่มีการแจ้งเตือน</div>
          ) : (
            <div className="flex flex-col gap-2 overflow-y-auto pr-1" style={{ maxHeight: 320 }}>
              {summary.alerts.map((a, i) => (
                <div
                  key={i}
                  className="flex items-start gap-2 rounded-lg px-3 py-2 text-[12px]"
                  style={{ background: a.severity === "critical" ? "rgb(var(--c-redbg))" : "rgb(var(--c-amberbg))", color: a.severity === "critical" ? "rgb(var(--c-red))" : "rgb(var(--c-amberfg))" }}
                >
                  <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                  <div className="flex-1">{a.message}</div>
                  <span className="text-[9.5px] font-bold uppercase shrink-0">{a.severity === "critical" ? "เร่งด่วน" : "สำคัญ"}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white p-5 mb-6">
        <div className="flex items-center gap-2 mb-1">
          <Sparkles size={16} className="text-teal" />
          <span className="text-[13.5px] font-bold text-ink">Competency Framework / Skill Gap</span>
        </div>
        <p className="text-[12px] text-muted mb-3">
          ความพร้อมด้านทักษะเฉลี่ยของทั้งแผนก (รวมจากช่องว่างทักษะจริงของพนักงานทุกคนในแผนกที่เลือก)
        </p>
        {!department ? (
          <div className="text-[12px] text-muted py-8 text-center">เลือกแผนกด้านบนเพื่อดูรายงาน Competency Framework / Skill Gap</div>
        ) : competencyLoading ? (
          <div className="text-[12px] text-muted py-8 text-center">กำลังโหลด...</div>
        ) : deptCompetency.length === 0 ? (
          <div className="text-[12px] text-muted py-8 text-center">
            ยังไม่มีข้อมูลจริง — พนักงานในแผนก {department} ยังไม่มีใครลงทะเบียนรายวิชาที่ผูกกับ Competency Framework
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 items-center">
            <div style={{ height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radarData}>
                  <PolarGrid />
                  <PolarAngleAxis dataKey="skill" tick={{ fontSize: 10 }} />
                  <Radar dataKey="readiness" stroke="rgb(var(--c-ok))" fill="rgb(var(--c-ok))" fillOpacity={0.35} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
            <div className="overflow-y-auto" style={{ maxHeight: 220 }}>
              <table className="w-full text-[12px]">
                <thead className="sticky top-0 bg-white">
                  <tr className="text-left text-muted border-b border-gray-100">
                    <th className="pb-1.5 font-medium">ทักษะ</th>
                    <th className="pb-1.5 font-medium">ความพร้อม</th>
                    <th className="pb-1.5 font-medium">ช่องว่าง</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from(deptCompetencyByCategory.entries()).map(([category, items]) => (
                    <Fragment key={category}>
                      <tr>
                        <td colSpan={3} className="pt-2.5 pb-1 text-[10.5px] font-bold uppercase tracking-wide text-teal">
                          {category}
                        </td>
                      </tr>
                      {items.map((c) => (
                        <tr key={c.competencyName} className="border-b border-gray-50">
                          <td className="py-1.5">{c.competencyName}</td>
                          <td className="py-1.5">{c.avgReadiness}%</td>
                          <td className="py-1.5">
                            <span className={100 - c.avgReadiness > 40 ? "text-red font-semibold" : "text-muted"}>
                              {100 - c.avgReadiness}%
                            </span>
                          </td>
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Department x Product heatmap — same underlying data as the
          department bar chart and "ความพร้อมของ Product" list below, just
          cross-tabulated so "which department is behind on which specific
          product" doesn't need toggling both filters one at a time to find
          out. Gray dash cell = genuinely no enrollment data yet, never a
          fabricated 0%. Only worth showing once there are >=2 real products
          to actually cross-tabulate — with only 1 (e.g. this org today,
          real data only has "NDPP"), a 1-column "heatmap" adds nothing
          over the bar chart/product list already below, so hide it rather
          than show a table that looks broken/pointless. */}
      {new Set(summary.departmentProductMatrix.map((c) => c.product)).size > 1 && (() => {
        const heatmapDepartments = [...new Set(summary.departmentProductMatrix.map((c) => c.department))];
        const heatmapProducts = [...new Set(summary.departmentProductMatrix.map((c) => c.product))];
        const cellByKey = new Map(summary.departmentProductMatrix.map((c) => [`${c.department}::${c.product}`, c]));
        const cellTone = (rate: number): string =>
          rate >= 80 ? "rgb(var(--c-ok))" : rate >= 48 ? "rgb(var(--c-amber))" : "rgb(var(--c-red))";
        return (
          <div className="rounded-2xl p-5 border border-gray-200 bg-white mb-6 overflow-x-auto">
            <div className="text-[13.5px] font-bold text-ink mb-3">อัตราเรียนจบ: แผนก × Product</div>
            <table className="min-w-full text-[11.5px]">
              <thead>
                <tr>
                  <th className="text-left px-2 py-1.5 text-muted font-semibold">แผนก</th>
                  {heatmapProducts.map((p) => (
                    <th key={p} className="text-center px-2 py-1.5 text-muted font-semibold whitespace-nowrap">{p}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {heatmapDepartments.map((d) => (
                  <tr key={d} className="border-t border-line">
                    <td className="px-2 py-1.5 font-semibold text-ink whitespace-nowrap">{d}</td>
                    {heatmapProducts.map((p) => {
                      const cell = cellByKey.get(`${d}::${p}`);
                      const rate = cell?.completionRate ?? null;
                      return (
                        <td key={p} className="text-center px-2 py-1.5">
                          {rate === null ? (
                            <span className="text-gray-300" title="ยังไม่มีข้อมูล">—</span>
                          ) : (
                            <span
                              className="inline-flex items-center justify-center rounded-lg px-2 py-1 font-semibold text-white min-w-[3rem]"
                              style={{ background: cellTone(rate) }}
                              title={`${d} · ${p}: ${cell?.enrollmentCount ?? 0} enrollment`}
                            >
                              {rate}%
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })()}

      <div className="grid grid-cols-2 gap-5 mb-6">
        <div className="rounded-2xl p-5 border border-gray-200 bg-white">
          <div className="text-[13.5px] font-bold text-ink mb-3">ความพร้อมของ Product</div>
          {summary.productReadiness.length === 0 ? (
            <div className="text-[12px] text-muted">ยังไม่มีข้อมูล</div>
          ) : (
            <div className="flex flex-col gap-3">
              {summary.productReadiness.map((p) => (
                <div key={p.tag}>
                  <div className="flex justify-between text-[12px] mb-1">
                    <span className="font-semibold text-ink">{p.tag}</span>
                    <span className="text-muted">{p.passedCount} คนผ่าน · {p.completionRate}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                    <div className="h-full bg-ink rounded-full" style={{ width: `${p.completionRate}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl p-5 border border-gray-200 bg-white">
          <div className="text-[13.5px] font-bold text-ink mb-3 flex items-center gap-1.5">
            <TrendingUp size={15} className="text-teal" /> ขั้นตอนความคืบหน้าการเรียน
          </div>
          <div className="flex flex-col gap-2">
            {funnelSteps.map((s) => (
              <div key={s.label} className="flex items-center gap-3">
                <div className="w-32 text-[11.5px] text-muted shrink-0">{s.label}</div>
                <div className="flex-1 h-6 rounded-md bg-gray-100 overflow-hidden">
                  <div
                    className="h-full bg-ink rounded-md"
                    style={{ width: `${Math.max(2, (s.value / funnelMax) * 100)}%` }}
                  />
                </div>
                {/* ตัวเลขแยกออกมานอกหลอดเสมอ — เดิมวางไว้ในหลอดสีที่มีความ
                    กว้างขั้นต่ำ 6% ทำให้ค่า 0 ถูก overflow-hidden ตัดจนมองไม่
                    เห็นตัวเลข แยกออกมาแก้ปัญหานี้ถาวรไม่ว่าหลอดจะแคบแค่ไหน */}
                <div className="w-10 text-[11px] font-bold text-ink shrink-0 text-right">{s.value}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-5">
        <div className="col-span-2 rounded-2xl p-5 border border-gray-200 bg-white">
          <div className="text-[13.5px] font-bold text-ink mb-3">Course Performance</div>
          {summary.coursePerformance.length === 0 ? (
            <div className="text-[12px] text-muted">ยังไม่มีข้อมูล</div>
          ) : (
            <div className="overflow-y-auto" style={{ maxHeight: 360 }}>
            <table className="w-full text-[12px]">
              <thead className="sticky top-0 bg-white">
                <tr className="text-left text-muted border-b border-gray-100">
                  <th className="pb-2">รายวิชา</th>
                  <th className="pb-2">ผู้เรียน</th>
                  <th className="pb-2">อัตราเรียนจบ</th>
                  <th className="pb-2">อัตราผ่าน</th>
                  <th className="pb-2">สถานะ</th>
                </tr>
              </thead>
              <tbody>
                {summary.coursePerformance.map((c) => {
                  const status =
                    c.passRate >= 80 ? { label: "ดีที่สุด", tone: "teal" as const }
                    : c.passRate >= 60 ? { label: "ดี", tone: "teal" as const }
                    : c.passRate >= 40 ? { label: "ควรปรับปรุง", tone: "amber" as const }
                    : { label: "เสี่ยง", tone: "red" as const };
                  return (
                    <tr key={c.courseId} className="border-b border-gray-50 last:border-0">
                      <td className="py-1.5">
                        <div className="font-semibold text-ink">{c.code}</div>
                        <div className="text-[11px] text-muted">{c.title}</div>
                      </td>
                      <td className="py-1.5">{c.learners}</td>
                      <td className="py-1.5">
                        <div className="flex items-center gap-2">
                          <div className="w-16 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                            <div className="h-full bg-ink rounded-full" style={{ width: `${c.completionRate}%` }} />
                          </div>
                          <span className="text-teal font-semibold">{c.completionRate}%</span>
                        </div>
                      </td>
                      <td className="py-1.5">
                        <div className="flex items-center gap-2">
                          <div className="w-16 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                            <div className="h-full bg-ink rounded-full" style={{ width: `${c.passRate}%` }} />
                          </div>
                          <span>{c.passRate}%</span>
                        </div>
                      </td>
                      <td className="py-1.5">
                        <Pill tone={status.tone}>{status.label}</Pill>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          )}
        </div>

        <div className="rounded-2xl p-5 border border-gray-200 bg-white">
          <div className="text-[13.5px] font-bold text-ink mb-3 flex items-center gap-1.5">
            <Award size={15} className="text-teal" /> สถานะใบประกาศนียบัตร
          </div>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div>
              <div className="text-xl font-bold text-teal">{summary.certification.active}</div>
              <div className="text-[11px] text-muted">ยังไม่หมดอายุ</div>
            </div>
            <div>
              <div className="text-xl font-bold text-amber">{summary.certification.expiring}</div>
              <div className="text-[11px] text-muted">ใกล้หมดอายุ (≤30 วัน)</div>
            </div>
            <div>
              <div className="text-xl font-bold text-red">{summary.certification.expired}</div>
              <div className="text-[11px] text-muted">หมดอายุแล้ว</div>
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-2xl p-5 border border-gray-200 bg-white mb-6">
        <div className="text-[13.5px] font-bold text-ink mb-3">ภาพรวมแต่ละแผนก</div>
        {summary.departmentPerformance.length === 0 ? (
          <div className="text-[12px] text-muted py-4 text-center">ยังไม่มีข้อมูล</div>
        ) : (
          <table className="w-full text-[12px]">
            <thead>
              <tr className="text-left text-muted border-b border-gray-100">
                <th className="pb-2">แผนก</th>
                <th className="pb-2">พนักงาน</th>
                <th className="pb-2">อัตราเรียนจบ</th>
                <th className="pb-2">คะแนนเฉลี่ย</th>
                <th className="pb-2">ชั่วโมงเรียนรวม</th>
                <th className="pb-2">ปฏิบัติตามรายวิชาบังคับ</th>
                <th className="pb-2">Group Score</th>
              </tr>
            </thead>
            <tbody>
              {summary.departmentPerformance.map((d) => (
                <tr key={d.department} className="border-b border-gray-50 last:border-0">
                  <td className="py-1.5 font-semibold text-ink">{d.department}</td>
                  <td className="py-1.5">{d.employeeCount} คน</td>
                  <td className="py-1.5">{d.completionRate}%</td>
                  <td className="py-1.5">{d.avgScore}</td>
                  <td className="py-1.5">{d.learningHours} ชม.</td>
                  <td className="py-1.5">{d.mandatoryComplianceRate}%</td>
                  <td className="py-1.5">
                    <GroupScoreDisplay
                      compact
                      groupScore={d.groupScore}
                      passedMemberCount={d.passedMemberCount}
                      mandatoryMemberCount={d.mandatoryMemberCount}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="mb-6">
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <div className="text-[13.5px] font-bold text-ink flex items-center gap-1.5">
            <Briefcase size={15} className="text-teal" /> Dashboard KPI รายทีม
            {atRiskManagerCount > 0 && <Pill tone="red">{atRiskManagerCount} จาก {summary.managerSummary.length} ทีมต้องติดตาม</Pill>}
          </div>
          {atRiskManagerCount > 0 && (
            <button
              onClick={() => setShowAtRiskManagersOnly((v) => !v)}
              className="rounded-lg px-3 py-1.5 text-[11.5px] font-semibold border"
              style={{
                borderColor: showAtRiskManagersOnly ? "rgb(var(--c-red))" : "rgb(var(--c-line))",
                background: showAtRiskManagersOnly ? "rgb(var(--c-redbg))" : "#fff",
                color: showAtRiskManagersOnly ? "rgb(var(--c-red))" : "rgb(var(--c-muted))",
              }}
            >
              แสดงเฉพาะทีมที่มีปัญหา
            </button>
          )}
        </div>
        {summary.managerSummary.length === 0 ? (
          <div className="rounded-2xl p-5 border border-gray-200 bg-white text-[12px] text-muted py-4 text-center">
            ยังไม่มีหัวหน้างานในระบบ
          </div>
        ) : rankedManagerSummary.length === 0 ? (
          <div className="rounded-2xl p-5 border border-gray-200 bg-white text-[12px] text-muted py-4 text-center">
            ไม่มีทีมที่ต้องติดตามในตัวกรองนี้
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4">
            {rankedManagerSummary.map((m) => (
              <div key={m.managerId} className="rounded-2xl p-5 border border-gray-200 bg-white">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <div className="text-[13.5px] font-bold text-ink">{m.name}</div>
                    <div className="text-[11px] text-muted">{m.department ?? "-"} · ทีม {m.teamSize} คน</div>
                  </div>
                  {m.atRiskMembers.length > 0 && <Pill tone="red">{m.atRiskMembers.length} คนต้องติดตาม</Pill>}
                </div>
                {m.teamSize === 0 ? (
                  <div className="text-[12px] text-muted py-2">ยังไม่มีสมาชิกในทีม</div>
                ) : (
                  <>
                    <div className="mb-3">
                      <GroupScoreDisplay
                        groupScore={m.groupScore}
                        passedMemberCount={m.passedMemberCount}
                        mandatoryMemberCount={m.mandatoryMemberCount}
                        smallGroup={m.mandatoryMemberCount > 0 && m.mandatoryMemberCount <= 2}
                      />
                      <AtRiskMembersList members={m.atRiskMembers} />
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      <TeamKpi label="Completion" value={`${m.teamCompletionRate}%`} />
                      <TeamKpi label="ปฏิบัติตามบังคับ" value={`${m.teamComplianceRate}%`} />
                      <TeamKpi label="คะแนนเฉลี่ย" value={`${m.teamAvgScore}`} />
                      <TeamKpi label="ชั่วโมงเรียน" value={`${m.teamLearningHours}`} />
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl p-5 border border-gray-200 bg-white mb-6">
        <div className="text-[13.5px] font-bold text-ink mb-3">ผลการเรียนและสอบรายบุคคล</div>
        {summary.employeeResults.length === 0 ? (
          <div className="text-[12px] text-muted py-4 text-center">ยังไม่มีข้อมูลพนักงาน</div>
        ) : (
          <div className="max-h-[420px] overflow-y-auto">
            <table className="w-full text-[12px]">
              <thead className="sticky top-0 bg-white">
                <tr className="text-left text-muted border-b border-gray-100">
                  <th className="pb-2">พนักงาน</th>
                  <th className="pb-2">แผนก</th>
                  <th className="pb-2">หัวหน้างาน</th>
                  <th className="pb-2">มอบหมาย</th>
                  <th className="pb-2">ผ่านแล้ว</th>
                  <th className="pb-2">คะแนนเฉลี่ย</th>
                  <th className="pb-2">สถานะ</th>
                </tr>
              </thead>
              <tbody>
                {summary.employeeResults.map((e) => (
                  <tr key={e.userId} className="border-b border-gray-50 last:border-0">
                    <td className="py-1.5 font-semibold text-ink">{e.name}</td>
                    <td className="py-1.5">{e.department ?? "-"}</td>
                    <td className="py-1.5">{e.managerName ?? "-"}</td>
                    <td className="py-1.5">{e.coursesAssigned}</td>
                    <td className="py-1.5">{e.coursesPassed}</td>
                    <td className="py-1.5">{e.avgScore}</td>
                    <td className="py-1.5">
                      <Pill tone={COMPLIANCE_META[e.complianceStatus].tone}>{COMPLIANCE_META[e.complianceStatus].label}</Pill>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
