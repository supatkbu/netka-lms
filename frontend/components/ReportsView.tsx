"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { AlertTriangle, ChevronDown, ChevronRight, Download, TrendingDown, TrendingUp } from "lucide-react";
import {
  AdminAnalytics, AnalyticsActivityStatus, AnalyticsComplianceStatus, AnalyticsDateRange, api,
} from "@/lib/api";
import { Pill } from "@/components/ui/Pill";
import { courseName } from "@/lib/course-name";

const DATE_RANGES: { value: AnalyticsDateRange; label: string }[] = [
  { value: "last-month", label: "30 วันล่าสุด" },
  { value: "last-quarter", label: "90 วันล่าสุด" },
  { value: "last-year", label: "365 วันล่าสุด" },
  { value: "all", label: "ทั้งหมด" },
];

type Tab = "overview" | "compliance" | "courses" | "people";
const TABS: [Tab, string][] = [
  ["overview", "ภาพรวมและแนวโน้ม"],
  ["compliance", "วิชาที่มอบหมาย / บังคับเรียน"],
  ["courses", "คุณภาพรายวิชาและข้อสอบ"],
  ["people", "รายบุคคล"],
];

const COMPLIANCE_META: Record<AnalyticsComplianceStatus, { label: string; tone: "teal" | "red" | "amber" | "sky" | "neutral" }> = {
  overdue: { label: "เกินกำหนด", tone: "red" },
  "due-soon": { label: "ใกล้ครบกำหนด", tone: "amber" },
  "not-started": { label: "ยังไม่เริ่ม", tone: "neutral" },
  "in-progress": { label: "กำลังเรียน", tone: "sky" },
  passed: { label: "ผ่านแล้ว", tone: "teal" },
};

const ACTIVITY_META: Record<AnalyticsActivityStatus, { label: string; tone: "teal" | "red" | "amber" | "sky" | "neutral"; color: string }> = {
  active: { label: "กำลังเรียนอยู่", tone: "teal", color: "rgb(var(--c-ok))" },
  stalled: { label: "หยุดเรียน > 14 วัน", tone: "red", color: "rgb(var(--c-red))" },
  "not-started": { label: "ลงทะเบียนแต่ยังไม่เริ่ม", tone: "amber", color: "rgb(var(--c-amber))" },
  completed: { label: "เรียนครบแล้ว", tone: "sky", color: "#0369A1" },
  "no-enrollment": { label: "ยังไม่มีรายวิชา", tone: "neutral", color: "rgb(var(--c-gray-400))" },
};

const fmtDate = (v?: string) =>
  v ? new Date(v).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: "Asia/Bangkok" }) : "-";
const fmtPct = (v: number | null | undefined) => (v === null || v === undefined ? "-" : `${v}%`);
const monthLabel = (m: string) => {
  const [y, mo] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString("th-TH", { month: "short", year: "2-digit", timeZone: "UTC" });
};

function Card({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5">
      <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
        <div className="text-[13.5px] font-bold text-ink">{title}</div>
        {right}
      </div>
      {children}
    </div>
  );
}

function Delta({ value, previous, unit, lowerIsBetter }: { value: number; previous: number | null; unit?: string; lowerIsBetter?: boolean }) {
  if (previous === null) return <div className="text-[11px] text-muted mt-1">ไม่มีช่วงก่อนหน้าให้เทียบ</div>;
  const diff = Math.round((value - previous) * 10) / 10;
  if (diff === 0) return <div className="text-[11px] text-muted mt-1">เท่ากับช่วงก่อนหน้า ({previous}{unit ?? ""})</div>;
  const good = lowerIsBetter ? diff < 0 : diff > 0;
  const Icon = diff > 0 ? TrendingUp : TrendingDown;
  return (
    <div className={`text-[11px] mt-1 flex items-center gap-1 ${good ? "text-teal" : "text-red"}`}>
      <Icon size={12} aria-hidden="true" />
      {diff > 0 ? "+" : ""}
      {diff}
      {unit ?? ""} จากช่วงก่อนหน้า ({previous}{unit ?? ""})
    </div>
  );
}

function RateBar({ rate }: { rate: number | null }) {
  if (rate === null) return <span className="text-muted">-</span>;
  const color = rate >= 80 ? "rgb(var(--c-ok))" : rate >= 50 ? "rgb(var(--c-amber))" : "rgb(var(--c-red))";
  return (
    <div className="flex items-center gap-2 min-w-[110px]">
      <div className="flex-1 h-1.5 rounded-full bg-gray-100 overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${Math.min(rate, 100)}%`, background: color }} />
      </div>
      <span className="text-[11.5px] font-semibold w-10 text-right">{rate}%</span>
    </div>
  );
}

const th = "text-left text-[11px] font-semibold text-muted px-3 py-2 whitespace-nowrap";
const td = "px-3 py-2 text-[12.5px] text-ink align-top";

function Chips<T extends string>({ value, options, onChange }: { value: T; options: [T, string, number?][]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(([v, label, n]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          aria-pressed={value === v}
          className={`rounded-full px-3 py-1 text-[11.5px] font-semibold border ${
            value === v ? "bg-ink text-page border-ink" : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
          }`}
        >
          {label}
          {n !== undefined && <span className="ml-1 opacity-70">{n}</span>}
        </button>
      ))}
    </div>
  );
}

// Shared by /admin/reports and /executive/reports (GET /admin/analytics is
// @Roles("executive","admin")). `adminLinks` turns names into links to the
// admin-only user/course pages, which executives can't open.
export function ReportsView({ adminLinks = false }: { adminLinks?: boolean }) {
  const [dateRange, setDateRange] = useState<AnalyticsDateRange>("last-quarter");
  const [department, setDepartment] = useState("");
  const [data, setData] = useState<AdminAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [tab, setTab] = useState<Tab>("overview");
  const [complianceFilter, setComplianceFilter] = useState<AnalyticsComplianceStatus | "all">("all");
  const [courseFilter, setCourseFilter] = useState<"all" | "flagged" | "empty">("all");
  const [openCourse, setOpenCourse] = useState<string | null>(null);
  const [activityFilter, setActivityFilter] = useState<AnalyticsActivityStatus | "all">("all");
  const [q, setQ] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.analytics
      .get({ dateRange, department })
      .then((d) => { if (!cancelled) setData(d); })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : "โหลดรายงานไม่สำเร็จ"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [dateRange, department]);

  const exportXlsx = async () => {
    setExporting(true);
    try {
      const blob = await api.analytics.exportXlsx({ dateRange, department });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `lms-analytics-${new Date().toISOString().slice(0, 10)}.xlsx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "ส่งออกไม่สำเร็จ");
    } finally {
      setExporting(false);
    }
  };

  const people = useMemo(() => {
    const needle = q.trim().toLocaleLowerCase("th");
    return (data?.people.rows ?? []).filter(
      (p) =>
        (activityFilter === "all" || p.activity === activityFilter) &&
        (!needle || p.name.toLocaleLowerCase("th").includes(needle) || (p.email ?? "").toLowerCase().includes(needle))
    );
  }, [data, activityFilter, q]);

  const userLink = (userId: string, name: string) =>
    adminLinks ? <Link href={`/admin/users/${userId}`} className="font-semibold hover:underline">{name}</Link> : <span className="font-semibold">{name}</span>;

  const goPeople = (a: AnalyticsActivityStatus | "all") => { setActivityFilter(a); setTab("people"); };
  const goCompliance = (s: AnalyticsComplianceStatus | "all") => { setComplianceFilter(s); setTab("compliance"); };
  const goCourses = (f: "all" | "flagged" | "empty") => { setCourseFilter(f); setTab("courses"); };

  return (
    <div className="p-4 md:p-8 max-w-6xl mx-auto">
      <div className="flex items-start justify-between mb-5 flex-wrap gap-3">
        <div>
          <h1 className="font-bold text-2xl text-ink">รายงาน / Analytics</h1>
          <p className="text-[13px] text-muted">
            ข้อมูลจริงจากระบบ — ภาพรวม แนวโน้ม การเรียนตามที่มอบหมาย คุณภาพรายวิชา และรายบุคคล
            {data && ` · อัปเดต ${new Date(data.generatedAt).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })}`}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <select aria-label="ช่วงเวลา" value={dateRange} onChange={(e) => setDateRange(e.target.value as AnalyticsDateRange)} className="rounded-lg border border-gray-200 px-3 py-2 text-[12.5px] bg-white">
            {DATE_RANGES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
          <select aria-label="แผนก" value={department} onChange={(e) => setDepartment(e.target.value)} className="rounded-lg border border-gray-200 px-3 py-2 text-[12.5px] bg-white">
            <option value="">ทุกแผนก</option>
            {(data?.options.departments ?? []).map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          <button
            type="button"
            onClick={exportXlsx}
            disabled={exporting || !data}
            className="flex items-center gap-2 rounded-lg px-4 py-2 bg-primary text-primary-fg text-[12.5px] font-semibold disabled:opacity-50"
          >
            <Download size={14} /> {exporting ? "กำลังส่งออก..." : "ส่งออก Excel (ทุกหัวข้อ)"}
          </button>
        </div>
      </div>

      {error && <div role="alert" className="mb-4 rounded-xl border border-red/30 bg-redbg px-4 py-3 text-[12.5px] text-red">{error}</div>}

      <div role="tablist" className="flex gap-1 border-b border-gray-200 mb-5 overflow-x-auto">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`px-4 py-2.5 text-[13px] font-semibold whitespace-nowrap border-b-2 -mb-px ${tab === key ? "border-teal text-ink" : "border-transparent text-muted hover:text-ink"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading && !data && <div className="text-sm text-muted">กำลังโหลด...</div>}
      {data && (
        <div className={loading ? "opacity-60 transition-opacity" : undefined}>
          {tab === "overview" && <Overview data={data} goPeople={goPeople} goCompliance={goCompliance} goCourses={goCourses} />}

          {tab === "compliance" && (
            <div className="flex flex-col gap-5">
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                {[
                  { label: "อัตราผ่านวิชาที่มอบหมาย", v: fmtPct(data.compliance.summary.rate) },
                  { label: "มอบหมายทั้งหมด", v: data.compliance.summary.required },
                  { label: "เกินกำหนด", v: data.compliance.summary.overdue, warn: true },
                  { label: "ใกล้ครบกำหนด (≤ 7 วัน)", v: data.compliance.summary.dueSoon },
                  { label: "ยังไม่เริ่มเรียน", v: data.compliance.summary.notStarted },
                ].map((c) => (
                  <div key={c.label} className="rounded-2xl border border-gray-200 bg-white p-4">
                    <div className="text-[11.5px] text-muted">{c.label}</div>
                    <div className={`text-2xl font-bold mt-1 ${c.warn && Number(c.v) > 0 ? "text-red" : "text-ink"}`}>{c.v}</div>
                  </div>
                ))}
              </div>

              <div className="grid md:grid-cols-2 gap-5">
                <Card title="แยกตามแผนก (เรียงจากอัตราผ่านต่ำสุด)">
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead><tr><th className={th}>แผนก</th><th className={th}>มอบหมาย</th><th className={th}>ค้าง</th><th className={th}>เกินกำหนด</th><th className={th}>อัตราผ่าน</th></tr></thead>
                      <tbody>
                        {data.compliance.departments.map((d) => (
                          <tr key={d.department} className="border-t border-gray-100">
                            <td className={td}>
                              <button type="button" className="hover:underline text-left" onClick={() => setDepartment(d.department)} title="กรองทั้งรายงานเฉพาะแผนกนี้">{d.department}</button>
                              <div className="text-[11px] text-muted">{d.employees} คน</div>
                            </td>
                            <td className={td}>{d.required}</td>
                            <td className={td}>{d.outstanding}</td>
                            <td className={`${td} ${d.overdue > 0 ? "text-red font-semibold" : ""}`}>{d.overdue}</td>
                            <td className={td}>{d.required === 0 ? <span className="text-[11.5px] text-muted">ยังไม่มีการมอบหมาย</span> : <RateBar rate={d.rate} />}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
                <Card title="แยกตามรายวิชาที่มอบหมาย">
                  {data.compliance.courses.length === 0 ? <div className="text-[12px] text-muted">ยังไม่มีรายวิชาที่มอบหมาย</div> : (
                    <div className="overflow-x-auto">
                      <table className="w-full">
                        <thead><tr><th className={th}>รายวิชา</th><th className={th}>มอบหมาย</th><th className={th}>เกินกำหนด</th><th className={th}>อัตราผ่าน</th></tr></thead>
                        <tbody>
                          {data.compliance.courses.map((c) => (
                            <tr key={c.courseId} className="border-t border-gray-100">
                              <td className={td}>{courseName(c)}</td>
                              <td className={td}>{c.required}</td>
                              <td className={`${td} ${c.overdue > 0 ? "text-red font-semibold" : ""}`}>{c.overdue}</td>
                              <td className={td}><RateBar rate={c.rate} /></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              </div>

              <Card
                title="รายชื่อที่ต้องติดตาม (ยังไม่ผ่าน)"
                right={
                  <Chips
                    value={complianceFilter}
                    onChange={setComplianceFilter}
                    options={[
                      ["all", "ทั้งหมด", data.compliance.items.length],
                      ...(["overdue", "due-soon", "not-started", "in-progress"] as AnalyticsComplianceStatus[]).map(
                        (s): [AnalyticsComplianceStatus, string, number] => [s, COMPLIANCE_META[s].label, data.compliance.items.filter((x) => x.status === s).length]
                      ),
                    ]}
                  />
                }
              >
                <ComplianceTable items={data.compliance.items.filter((x) => complianceFilter === "all" || x.status === complianceFilter)} userLink={userLink} />
              </Card>
            </div>
          )}

          {tab === "courses" && (
            <div className="flex flex-col gap-5">
              <Card
                title="ผลรายวิชา (คะแนนสอบตามช่วงเวลาที่เลือก · สถานะผู้เรียนเป็นปัจจุบัน)"
                right={
                  <Chips
                    value={courseFilter}
                    onChange={setCourseFilter}
                    options={[
                      ["all", "ทั้งหมด", data.courses.rows.length],
                      ["flagged", "มีข้อสังเกต", data.courses.rows.filter((r) => r.flags.length > 0).length],
                      ["empty", "ยังไม่มีผู้เรียน", data.courses.zeroLearnerCount],
                    ]}
                  />
                }
              >
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr>
                        <th className={th} /><th className={th}>รายวิชา</th><th className={th}>ผู้เรียน</th><th className={th}>จบ</th><th className={th}>ค้าง &gt;14 วัน</th>
                        <th className={th}>อัตราจบ</th><th className={th}>สอบ (ครั้ง)</th><th className={th}>ผ่าน</th><th className={th}>ผ่านครั้งแรก</th><th className={th}>คะแนนเฉลี่ย</th><th className={th}>ข้อสังเกต</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.courses.rows
                        .filter((r) => courseFilter === "all" || (courseFilter === "flagged" ? r.flags.length > 0 : r.learners === 0))
                        .map((r) => {
                          const isOpen = openCourse === r.courseId;
                          return (
                            <Fragment key={r.courseId}>
                              <tr className="border-t border-gray-100">
                                <td className={td}>
                                  {r.chapters.length > 0 && (
                                    <button type="button" aria-label={isOpen ? "ซ่อนรายบท" : "ดูรายบท"} aria-expanded={isOpen} onClick={() => setOpenCourse(isOpen ? null : r.courseId)} className="text-muted hover:text-ink">
                                      {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                                    </button>
                                  )}
                                </td>
                                <td className={td}>
                                  <div className="font-semibold">{r.title}</div>
                                  <div className="text-[11px] text-muted">{[r.code, r.status !== "published" ? r.status : null].filter(Boolean).join(" · ")}</div>
                                </td>
                                <td className={td}>{r.learners}</td>
                                <td className={td}>{r.passed}</td>
                                <td className={`${td} ${r.stalled > 0 ? "text-red" : ""}`}>{r.stalled}</td>
                                <td className={td}>{fmtPct(r.completionRate)}</td>
                                <td className={td}>{r.attempts}</td>
                                <td className={td}>{fmtPct(r.passRate)}</td>
                                <td className={td}>{fmtPct(r.firstAttemptPassRate)}</td>
                                <td className={td}>{r.avgScore === null ? "-" : `${r.avgScore}%`}{r.passScore ? <div className="text-[10.5px] text-muted">เกณฑ์ {r.passScore}%</div> : null}</td>
                                <td className={td}><div className="flex flex-wrap gap-1">{r.flags.map((f) => <Pill key={f} tone={f === "ยังไม่มีผู้เรียน" ? "neutral" : "amber"}>{f}</Pill>)}</div></td>
                              </tr>
                              {isOpen && (
                                <tr className="bg-gray-50">
                                  <td />
                                  <td colSpan={10} className="px-3 py-3">
                                    <div className="text-[11.5px] font-semibold text-muted mb-2">
                                      ความคืบหน้ารายบท (จากผู้เรียน {r.learners} คน){r.biggestDropChapter ? ` · คนหลุดมากที่สุดที่ "${r.biggestDropChapter}"` : ""}
                                    </div>
                                    <div className="flex flex-col gap-1.5">
                                      {r.chapters.map((ch) => (
                                        <div key={ch.chapterId} className="grid grid-cols-[minmax(0,1fr)_200px_110px] gap-3 items-center text-[12px]">
                                          <span className="truncate" title={ch.title}>{ch.title}</span>
                                          <RateBar rate={r.learners ? Math.round((ch.completed / r.learners) * 100) : null} />
                                          <span className="text-muted">เริ่ม {ch.started} · จบ {ch.completed}</span>
                                        </div>
                                      ))}
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </Fragment>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </Card>

              <Card title="หัวข้อที่ผู้เรียนตอบผิดบ่อย (จากข้อสอบที่ผูกทักษะไว้ · อย่างน้อย 5 คำตอบ)">
                {data.courses.weakSkills.length === 0 ? (
                  <div className="text-[12px] text-muted">ยังไม่มีข้อมูลพอ — ต้องมีคำถามที่ผูกทักษะไว้และมีผู้ตอบอย่างน้อย 5 ครั้งในช่วงเวลาที่เลือก</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead><tr><th className={th}>รายวิชา</th><th className={th}>ทักษะ</th><th className={th}>หัวข้อย่อย</th><th className={th}>ตอบ</th><th className={th}>ผิด</th><th className={th}>สัดส่วนผิด</th></tr></thead>
                      <tbody>
                        {data.courses.weakSkills.map((s) => (
                          <tr key={`${s.courseId}-${s.skill}-${s.subSkill}`} className="border-t border-gray-100">
                            <td className={td}>{s.courseTitle}</td><td className={td}>{s.skill}</td><td className={td}>{s.subSkill}</td>
                            <td className={td}>{s.answered}</td><td className={td}>{s.wrong}</td>
                            <td className={`${td} font-semibold ${s.wrongRate >= 50 ? "text-red" : ""}`}>{s.wrongRate}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>
          )}

          {tab === "people" && (
            <Card
              title={`พนักงาน ${people.length} คน`}
              right={
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="ค้นหาชื่อ / อีเมล"
                  aria-label="ค้นหาพนักงาน"
                  className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px] w-56 max-w-full"
                />
              }
            >
              <div className="mb-3">
                <Chips
                  value={activityFilter}
                  onChange={setActivityFilter}
                  options={[
                    ["all", "ทั้งหมด", data.people.rows.length],
                    ...(Object.keys(ACTIVITY_META) as AnalyticsActivityStatus[]).map(
                      (a): [AnalyticsActivityStatus, string, number] => [a, ACTIVITY_META[a].label, data.overview.activityMix[a]]
                    ),
                  ]}
                />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr>
                      <th className={th}>ชื่อ</th><th className={th}>แผนก</th><th className={th}>สถานะ</th><th className={th}>ลงทะเบียน</th><th className={th}>จบ</th>
                      <th className={th}>มอบหมายค้าง</th><th className={th}>เกินกำหนด</th><th className={th}>คะแนนเฉลี่ย</th><th className={th}>ชม.เรียน</th><th className={th}>เรียนล่าสุด</th><th className={th}>เข้าระบบล่าสุด</th>
                    </tr>
                  </thead>
                  <tbody>
                    {people.map((p) => (
                      <tr key={p.userId} className="border-t border-gray-100">
                        <td className={td}>{userLink(p.userId, p.name)}{p.position && <div className="text-[11px] text-muted">{p.position}</div>}</td>
                        <td className={td}>{p.department}</td>
                        <td className={td}><Pill tone={ACTIVITY_META[p.activity].tone}>{ACTIVITY_META[p.activity].label}</Pill></td>
                        <td className={td}>{p.enrolled}</td>
                        <td className={td}>{p.passed}</td>
                        <td className={td}>{p.requiredOutstanding}</td>
                        <td className={`${td} ${p.overdue > 0 ? "text-red font-semibold" : ""}`}>{p.overdue}</td>
                        <td className={td}>{p.avgScore === null ? "-" : `${p.avgScore}%`}</td>
                        <td className={td}>{p.learningHours}</td>
                        <td className={td}>{fmtDate(p.lastActivityAt)}</td>
                        <td className={td}>{fmtDate(p.lastSeenAt)}</td>
                      </tr>
                    ))}
                    {people.length === 0 && <tr><td colSpan={11} className="px-3 py-6 text-center text-[12px] text-muted">ไม่พบพนักงานตามตัวกรอง</td></tr>}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-muted mt-3">
                &quot;เรียนล่าสุด&quot; = เรียนจบบทเรียน ทำข้อสอบ หรือมีเวลาเรียนครั้งล่าสุด · &quot;เข้าระบบล่าสุด&quot; = ใช้งานหน้าเว็บครั้งล่าสุด ·
                ครั้งสอบ/คะแนน/เวลาเรียนจริงนับตามช่วงเวลาที่เลือก
              </p>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

function ComplianceTable({
  items,
  userLink,
}: {
  items: AdminAnalytics["compliance"]["items"];
  userLink: (userId: string, name: string) => React.ReactNode;
}) {
  if (items.length === 0) return <div className="text-[12px] text-muted">ไม่มีรายการค้าง 🎉</div>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr><th className={th}>ชื่อ</th><th className={th}>แผนก</th><th className={th}>รายวิชา</th><th className={th}>สถานะ</th><th className={th}>กำหนดส่ง</th><th className={th}>ความคืบหน้า</th><th className={th}>เรียนล่าสุด</th></tr>
        </thead>
        <tbody>
          {items.map((x) => (
            <tr key={`${x.userId}-${x.courseId}`} className="border-t border-gray-100">
              <td className={td}>{userLink(x.userId, x.name)}</td>
              <td className={td}>{x.department}</td>
              <td className={td}>{x.courseTitle}{x.mandatory && <span className="ml-1 text-[10.5px] text-red font-semibold">บังคับ</span>}</td>
              <td className={td}><Pill tone={COMPLIANCE_META[x.status].tone}>{COMPLIANCE_META[x.status].label}</Pill></td>
              <td className={td}>
                {x.dueDate ? fmtDate(x.dueDate) : "-"}
                {x.daysLeft !== null && x.status !== "passed" && (
                  <div className={`text-[11px] ${x.daysLeft < 0 ? "text-red" : "text-muted"}`}>
                    {x.daysLeft < 0 ? `เลยมา ${-x.daysLeft} วัน` : x.daysLeft === 0 ? "ครบกำหนดวันนี้" : `เหลือ ${x.daysLeft} วัน`}
                  </div>
                )}
              </td>
              <td className={td}><RateBar rate={x.progressPercent} /></td>
              <td className={td}>{fmtDate(x.lastActivityAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Overview({
  data,
  goPeople,
  goCompliance,
  goCourses,
}: {
  data: AdminAnalytics;
  goPeople: (a: AnalyticsActivityStatus | "all") => void;
  goCompliance: (s: AnalyticsComplianceStatus | "all") => void;
  goCourses: (f: "all" | "flagged" | "empty") => void;
}) {
  const k = data.overview.kpis;
  const mix = data.overview.activityMix;
  const lowPass = data.courses.rows.filter((r) => r.flags.includes("อัตราสอบผ่านต่ำ")).length;
  const actions = [
    { n: data.compliance.summary.overdue, text: "งานมอบหมายเกินกำหนด — ติดตามผู้เรียน/หัวหน้างาน", go: () => goCompliance("overdue") },
    { n: data.compliance.summary.dueSoon, text: "งานมอบหมายจะครบกำหนดใน 7 วัน", go: () => goCompliance("due-soon") },
    { n: mix.stalled, text: "คนหยุดเรียนเกิน 14 วันทั้งที่ยังมีวิชาค้าง", go: () => goPeople("stalled") },
    { n: mix["not-started"], text: "คนลงทะเบียนแล้วแต่ยังไม่เริ่มเรียนเลย", go: () => goPeople("not-started") },
    { n: mix["no-enrollment"], text: "คนยังไม่มีรายวิชาเลย — พิจารณามอบหมาย", go: () => goPeople("no-enrollment") },
    { n: lowPass, text: "รายวิชาที่อัตราสอบผ่านต่ำกว่า 50% — ทบทวนเนื้อหา/ข้อสอบ", go: () => goCourses("flagged") },
    { n: data.courses.zeroLearnerCount, text: "รายวิชาที่เผยแพร่แล้วแต่ยังไม่มีผู้เรียน — ประชาสัมพันธ์/มอบหมาย", go: () => goCourses("empty") },
  ].filter((a) => a.n > 0);

  const cards: { label: string; kpi: { value: number; previous: number | null }; unit?: string }[] = [
    { label: "ผู้เรียนที่มีกิจกรรม", kpi: k.activeLearners },
    { label: "ลงทะเบียนใหม่", kpi: k.enrollments },
    { label: "เรียนจบ", kpi: k.completions },
    { label: "ใบประกาศที่ออก", kpi: k.certificates },
    { label: "ครั้งที่สอบ", kpi: k.examAttempts },
    { label: "อัตราสอบผ่าน", kpi: k.examPassRate, unit: "%" },
    { label: "คะแนนสอบเฉลี่ย", kpi: k.avgScore, unit: "%" },
    { label: "เวลาเรียนจริง", kpi: k.learningHours, unit: " ชม." },
  ];
  const monthly = data.overview.monthly.map((m) => ({ ...m, label: monthLabel(m.month) }));
  const totalPeople = Object.values(mix).reduce((s, n) => s + n, 0);

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {cards.map((c) => (
          <div key={c.label} className="rounded-2xl border border-gray-200 bg-white p-4">
            <div className="text-[11.5px] text-muted">{c.label}</div>
            <div className="text-2xl font-bold text-ink mt-1">{c.kpi.value}{c.unit ?? ""}</div>
            <Delta value={c.kpi.value} previous={c.kpi.previous} unit={c.unit} />
          </div>
        ))}
      </div>

      <Card title="สิ่งที่ควรดำเนินการ">
        {actions.length === 0 ? <div className="text-[12.5px] text-muted">ไม่มีเรื่องเร่งด่วน</div> : (
          <ul className="flex flex-col divide-y divide-gray-100">
            {actions.map((a) => (
              <li key={a.text}>
                <button type="button" onClick={a.go} className="w-full flex items-center gap-3 py-2.5 text-left hover:bg-gray-50 rounded-lg px-2">
                  <AlertTriangle size={16} className="text-muted shrink-0" aria-hidden="true" />
                  <span className="text-lg font-bold text-ink w-10 text-right">{a.n}</span>
                  <span className="text-[12.5px] text-ink flex-1">{a.text}</span>
                  <ChevronRight size={16} className="text-muted" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid md:grid-cols-2 gap-5">
        <Card title="แนวโน้ม 12 เดือน: ลงทะเบียน / เรียนจบ / สอบผ่าน">
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={monthly}>
              <CartesianGrid stroke="rgb(var(--c-line))" />
              <XAxis dataKey="label" tick={{ fontSize: 10.5 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line type="monotone" dataKey="enrollments" name="ลงทะเบียน" stroke="rgb(var(--c-ink))" strokeWidth={2} dot={{ r: 2 }} />
              <Line type="monotone" dataKey="completions" name="เรียนจบ" stroke="rgb(var(--c-ok))" strokeWidth={2} dot={{ r: 2 }} />
              <Line type="monotone" dataKey="examPasses" name="สอบผ่าน" stroke="rgb(var(--c-amber))" strokeWidth={2} dot={{ r: 2 }} />
            </LineChart>
          </ResponsiveContainer>
        </Card>
        <Card title="แนวโน้ม 12 เดือน: ผู้เรียนที่มีกิจกรรม และเวลาเรียนจริง">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={monthly}>
              <CartesianGrid stroke="rgb(var(--c-line))" />
              <XAxis dataKey="label" tick={{ fontSize: 10.5 }} />
              <YAxis yAxisId="l" allowDecimals={false} tick={{ fontSize: 11 }} />
              <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar yAxisId="l" dataKey="activeLearners" name="ผู้เรียน (คน)" fill="rgb(var(--c-ok))" radius={[4, 4, 0, 0]} />
              <Bar yAxisId="r" dataKey="learningHours" name="เวลาเรียนจริง (ชม.)" fill="#C7D2FE" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>

      <Card title={`สถานะการเรียนของพนักงาน (${totalPeople} คน)`}>
        {totalPeople > 0 && (
          <div className="flex h-3 rounded-full overflow-hidden mb-3" aria-hidden="true">
            {(Object.keys(ACTIVITY_META) as AnalyticsActivityStatus[]).map((a) =>
              mix[a] > 0 ? <div key={a} style={{ width: `${(mix[a] / totalPeople) * 100}%`, background: ACTIVITY_META[a].color }} /> : null
            )}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {(Object.keys(ACTIVITY_META) as AnalyticsActivityStatus[]).map((a) => (
            <button key={a} type="button" onClick={() => goPeople(a)} className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-1.5 text-[12px] hover:bg-gray-50">
              <span className="w-2.5 h-2.5 rounded-full" style={{ background: ACTIVITY_META[a].color }} />
              {ACTIVITY_META[a].label}
              <span className="font-bold">{mix[a]}</span>
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}
