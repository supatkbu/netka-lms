"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import {
  AlertTriangle, CalendarClock, ClipboardList, Download, FileBarChart, MessageSquare, Search, ShieldAlert, ThumbsUp, TrendingDown, TrendingUp, X,
} from "lucide-react";
import { ResponsiveContainer, BarChart, Bar, Cell, LabelList, CartesianGrid, XAxis, YAxis, Tooltip } from "recharts";
import { api, MemberHealth, ProfileSummary, TeamDashboardSummary, TeamSkillRow } from "@/lib/api";
import { AtRiskMembersList, GroupScoreDisplay } from "@/components/ui/GroupScorePanel";
import { Pill } from "@/components/ui/Pill";
import { ManagerPreviewBanner } from "@/components/ui/ManagerPreviewBanner";
import { KebabMenu, KebabMenuItem } from "@/components/ui/KebabMenu";
import { Combobox } from "@/components/ui/Combobox";
import { useEffectiveManagerId } from "@/lib/useEffectiveManagerId";
import { scoreLabel, statusMeta } from "@/lib/progressStatus";
import { safeDisplayName } from "@/lib/displayName";
import { useAsyncData } from "@/hooks/useAsyncData";
import { SkeletonCards, SkeletonRows } from "@/components/ui/Skeleton";
import { ThaiDateInput } from "@/components/ui/ThaiDateInput";
import { useUiV2 } from "@/lib/ui-v2";
import { ManagerDashboardV2 } from "@/components/v2/ManagerDashboardV2";

const DATE_RANGES = [
  { value: "last-month", label: "เดือนล่าสุด" },
  { value: "last-quarter", label: "ไตรมาสล่าสุด" },
  { value: "last-year", label: "ปีล่าสุด" },
  { value: "all", label: "ทั้งหมด" },
];
const STATUSES = [
  { value: "", label: "สถานะ: ทั้งหมด" },
  { value: "in-progress", label: "กำลังเรียน" },
  { value: "overdue", label: "เกินกำหนด" },
  { value: "passed", label: "เสร็จแล้ว" },
];

const HEALTH_META: Record<MemberHealth, { label: string; tone: "teal" | "amber" | "red" | "neutral"; color: string }> = {
  normal: { label: "ปกติ", tone: "teal", color: "rgb(var(--c-ok))" },
  watch: { label: "ต้องติดตาม", tone: "amber", color: "rgb(var(--c-amber))" },
  "at-risk": { label: "เสี่ยง", tone: "amber", color: "rgb(var(--c-red))" },
  urgent: { label: "เร่งด่วน", tone: "red", color: "rgb(var(--c-red))" },
};

// Real "เทียบช่วงก่อน" delta from the backend (see team.service.ts's
// summarizeScalars/prevCutoff) — undefined (hidden) when dateRange="all",
// since there's no previous period to compare against.
function Trend({ value, unit }: { value?: number; unit: "%" | "" }) {
  if (value === undefined) return null;
  const up = value >= 0;
  return (
    <div className={`flex items-center gap-1 mt-1 text-[11px] font-semibold ${up ? "text-teal" : "text-red"}`}>
      {up ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
      {up ? "+" : ""}
      {value}
      {unit} จากช่วงก่อน
    </div>
  );
}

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

// Why a course put this member on the "ต้องติดตาม" list — same thresholds as
// backend common/member-health.ts classifyHealth.
function watchReason(c: { health: MemberHealth; daysOverdue?: number; dueDate?: string; failedAttempts: number; progressPercent: number }): string {
  if (c.health === "urgent") return `เกินกำหนด ${c.daysOverdue ?? "-"} วัน${c.dueDate ? ` (ครบ ${c.dueDate})` : ""}`;
  if (c.health === "at-risk") return `สอบไม่ผ่าน ${c.failedAttempts} ครั้ง`;
  if (c.health === "watch") return `เรียนช้า — เริ่มเกิน 14 วัน ความคืบหน้า ${c.progressPercent}%`;
  return "ปกติ";
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div
        role="dialog"
        aria-label={title}
        className="rounded-xl bg-white p-5 w-[680px] max-w-[calc(100vw-32px)] max-h-[80vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3 gap-3">
          <div className="text-[14px] font-bold text-ink">{title}</div>
          <button onClick={onClose} aria-label={`ปิด ${title}`} className="text-muted shrink-0">
            <X size={16} />
          </button>
        </div>
        <div className="overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export default function ManagerPage() {
  const { data: session } = useSession();
  const uiV2 = useUiV2();
  const { managerId, isPreviewing, managers, selected, setSelected } = useEffectiveManagerId();

  const [dateRange, setDateRange] = useState("last-quarter");
  const [product, setProduct] = useState("");
  const [status, setStatus] = useState("");
  const [healthFilter, setHealthFilter] = useState<MemberHealth | null>(null);
  const [progressSearch, setProgressSearch] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);

  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [rosterSelectedId, setRosterSelectedId] = useState("");
  const [showWatchList, setShowWatchList] = useState(false);
  const [showMandatoryList, setShowMandatoryList] = useState(false);
  const [showSkillMatrix, setShowSkillMatrix] = useState(false);
  const [detailUserId, setDetailUserId] = useState<string | null>(null);

  const [extendingId, setExtendingId] = useState<string | null>(null);
  const [extendDate, setExtendDate] = useState("");

  // Workflow 28 ("การประเมินโดยหัวหน้า") — Manager Assessment เต็มรูปแบบ: 3
  // มิติ (การนำไปใช้งานจริง/คุณภาพงาน/พฤติกรรม) + คะแนน Skill รายวิชา (ตาม
  // CourseMeta.skillTags) + ข้อเสนอแนะ. `score` เฉลี่ยจาก 3 มิติ ป้อนเข้า
  // Workflow 27's Overall Progress ถ่วงน้ำหนัก (10%); skillScores เขียนเข้า
  // ManagerSkillEvaluation แยก ทำให้ Skill Report อัปเดตอัตโนมัติ (ดู
  // ProgressService.createCourseEvaluation)
  const [evaluatingKey, setEvaluatingKey] = useState<string | null>(null);
  const [evaluateSkillTags, setEvaluateSkillTags] = useState<string[]>([]);
  const [evaluateApplication, setEvaluateApplication] = useState("");
  const [evaluateQuality, setEvaluateQuality] = useState("");
  const [evaluateBehavior, setEvaluateBehavior] = useState("");
  const [evaluateSkillScores, setEvaluateSkillScores] = useState<Record<string, string>>({});
  const [evaluateComment, setEvaluateComment] = useState("");
  const [evaluateSubmitting, setEvaluateSubmitting] = useState(false);
  const [evaluateError, setEvaluateError] = useState<string | null>(null);

  // Same real 3-request aggregation as before, now via the shared
  // useAsyncData hook (NETKA_IMPROVEMENTS.md item 4) instead of a page-local
  // load()/useState trio. `reloadTeam()` replaces the old manual `load()`
  // calls after a mutation (extend due date, submit Manager Assessment).
  const {
    data: teamLoad,
    loading,
    loadError,
    reload: reloadTeam,
  } = useAsyncData<{
    summary: TeamDashboardSummary;
    skillRows: TeamSkillRow[] | null;
    managerProfile: ProfileSummary;
  } | null>(async () => {
    if (!managerId) return null;
    // Skill readiness comes from Skill Workspace (real L0–L5 levels vs the
    // position's target) — the old skillGap.teamSummary endpoint returns
    // UNVERIFIED for everyone by design, so it could never show anything.
    // null = the request itself failed (shown as "โหลดไม่สำเร็จ", not as a gap).
    const [s, skillRows, profile] = await Promise.all([
      api.team.getDashboard(managerId, dateRange, product || undefined, status || undefined),
      api.skillWorkspace.team(managerId).catch(() => null),
      api.profile.getSummary(managerId),
    ]);
    return { summary: s, skillRows, managerProfile: profile };
  }, [managerId, dateRange, product, status]);
  const summary = teamLoad?.summary ?? null;
  const skillRows = teamLoad?.skillRows ?? null;
  const managerProfile = teamLoad?.managerProfile ?? null;
  // Real "อัปเดตล่าสุด" timestamp — set only when a real load actually
  // completed (teamLoad is null while managerId isn't ready yet), same as
  // the previous load()'s setLoadedAt(new Date()) inside its .then().
  useEffect(() => {
    if (teamLoad) setLoadedAt(new Date());
  }, [teamLoad]);

  const handleExtend = async (enrollmentId: string) => {
    if (!extendDate) return;
    await api.enrollments.updateDueDate(enrollmentId, extendDate);
    setExtendingId(null);
    setExtendDate("");
    reloadTeam();
  };

  // Workflow 28 ขั้นตอน 3 "หัวหน้าเปิด Manager Assessment" — โหลด skillTags
  // จริงของวิชานี้มาเป็นช่องให้คะแนนทักษะ (ขั้นตอน 7 "ให้คะแนน Skill"), ไม่
  // เดา/ฮาร์ดโค้ดชื่อทักษะ
  const openEvaluateForm = async (enrollmentId: string, courseId: string) => {
    if (evaluatingKey === enrollmentId) {
      setEvaluatingKey(null);
      return;
    }
    setEvaluatingKey(enrollmentId);
    setEvaluateApplication("");
    setEvaluateQuality("");
    setEvaluateBehavior("");
    setEvaluateComment("");
    setEvaluateError(null);
    const course = await api.courses.get(courseId).catch(() => null);
    const tags = course?.skillTags ?? [];
    setEvaluateSkillTags(tags);
    setEvaluateSkillScores(Object.fromEntries(tags.map((t) => [t, ""])));
  };

  const handleEvaluateCourse = async (userId: string, courseId: string) => {
    const dims = { applicationScore: Number(evaluateApplication), qualityScore: Number(evaluateQuality), behaviorScore: Number(evaluateBehavior) };
    const rawDims = [evaluateApplication, evaluateQuality, evaluateBehavior];
    if (rawDims.some((v) => !v.trim()) || Object.values(dims).some((v) => Number.isNaN(v) || v < 0 || v > 100)) {
      setEvaluateError("กรอกคะแนนทั้ง 3 มิติ (0-100)");
      return;
    }
    const skillScores = Object.entries(evaluateSkillScores)
      .filter(([, v]) => v.trim())
      .map(([skillName, v]) => ({ skillName, score: Number(v) }));
    if (skillScores.some((s) => Number.isNaN(s.score) || s.score < 0 || s.score > 100)) {
      setEvaluateError("คะแนน Skill ต้องอยู่ระหว่าง 0-100");
      return;
    }
    setEvaluateSubmitting(true);
    setEvaluateError(null);
    try {
      await api.progress.createCourseEvaluation({
        userId,
        courseId,
        ...dims,
        comment: evaluateComment.trim() || undefined,
        skillScores: skillScores.length ? skillScores : undefined,
      });
      setEvaluatingKey(null);
      reloadTeam();
    } catch (err: any) {
      setEvaluateError(err.message);
    } finally {
      setEvaluateSubmitting(false);
    }
  };

  const exportReport = () => {
    if (!summary) return;
    downloadCsv(`team-report-${dateRange}.csv`, [
      ["ตัวชี้วัด", "ค่า"],
      ["จำนวนสมาชิกในทีม", summary.teamSize],
      ["อัตราเรียนจบ", `${summary.completionRate}%`],
      ["เกินกำหนด", summary.overdueCount],
      ["การปฏิบัติตามรายวิชาบังคับ", `${summary.mandatoryCompliance.rate}%`],
      ["คะแนนเฉลี่ย", summary.avgScore],
      ["ชั่วโมงการเรียน", summary.learningHours],
      ...summary.individualProgress.map((r) => [
        `${safeDisplayName(r.userDisplayName)} — ${r.courseCode}`,
        `${r.progressPercent}% (${statusMeta(r).label})`,
      ]),
    ]);
  };

  if (!managerId || loading) return (
    <div className="p-4 lg:p-8 max-w-6xl mx-auto min-w-0">
      <SkeletonCards count={6} className="mb-6" />
      <SkeletonRows count={5} />
    </div>
  );
  if (loadError) return <div className="p-4 lg:p-8 text-sm text-red">โหลดข้อมูลไม่สำเร็จ: {loadError}</div>;
  if (!summary) return null;

  const funnelSteps = [
    { label: "มอบหมายแล้ว", value: summary.learningFunnel.assigned },
    { label: "พยายามทำแบบทดสอบ", value: summary.learningFunnel.attempted },
    { label: "ผ่านแล้ว", value: summary.learningFunnel.passed },
  ];
  const funnelMax = Math.max(1, funnelSteps[0]?.value ?? 1);

  const watchAndUp = summary.healthSummary.watch + summary.healthSummary["at-risk"] + summary.healthSummary.urgent;

  // Same 80%-target scale used on the Executive dashboards (Learning
  // Overview / Department Insights) — teal meets target, amber behind but
  // not critical, red well below. Reused here so "good/bad" reads
  // consistently across every KPI card, not just the two that already had
  // an ad hoc red-if-nonzero rule.
  const TARGET = 80;
  const rateTone = (rate: number): "teal" | "amber" | "red" =>
    rate >= TARGET ? "teal" : rate >= TARGET * 0.6 ? "amber" : "red";

  // --- KPI cards ---------------------------------------------------------
  // Everything below is derived from summary.individualProgress — the same
  // enrollment set completionRate/mandatoryCompliance are computed from on
  // the backend — so the X/Y counts can never disagree with the percentages.
  const progressRows = summary.individualProgress;
  const passedRowCount = progressRows.filter((r) => r.status === "passed").length;

  // รายวิชาบังคับ: counted per PERSON for the headline (a manager acts on
  // people), with the per-course % kept as the secondary line.
  const assignedByUser = new Map<string, typeof progressRows>();
  for (const r of progressRows) {
    if (r.type !== "assigned") continue;
    assignedByUser.set(r.userId, [...(assignedByUser.get(r.userId) ?? []), r]);
  }
  const mandatoryNotPassed = Array.from(assignedByUser.entries())
    .map(([userId, rows]) => ({ userId, name: safeDisplayName(rows[0].userDisplayName), position: rows[0].position, rows: rows.filter((r) => r.status !== "passed") }))
    .filter((m) => m.rows.length > 0)
    .sort((a, b) => b.rows.length - a.rows.length);
  const mandatoryPeople = assignedByUser.size;
  const mandatoryPeoplePassed = mandatoryPeople - mandatoryNotPassed.length;

  // ต้องติดตาม: tone follows the worst level present, not just "any > 0".
  const hs = summary.healthSummary;
  const watchTone: "red" | "amber" | "teal" = hs.urgent + hs["at-risk"] > 0 ? "red" : hs.watch > 0 ? "amber" : "teal";
  const watchBreakdown = [
    hs.urgent > 0 ? `เร่งด่วน ${hs.urgent}` : null,
    hs["at-risk"] > 0 ? `เสี่ยง ${hs["at-risk"]}` : null,
    hs.watch > 0 ? `ต้องติดตาม ${hs.watch}` : null,
  ].filter(Boolean).join(" · ");

  // ความพร้อมทักษะ (Skill Workspace): ready=null means the member's
  // department has no approved skill policy yet — shown grey as "ไม่มีข้อมูล",
  // never red, because it is a setup gap, not the employee's shortfall.
  const skillState = (row: TeamSkillRow): "ready" | "gap1" | "gap2" | "none" => {
    if (row.ready === null) return "none";
    if (row.ready) return "ready";
    const missing = row.skills.filter((sk) => sk.targetLevel !== null && !sk.passed).length;
    return missing >= 2 ? "gap2" : "gap1";
  };
  const skillCounts = { ready: 0, gap1: 0, gap2: 0, none: 0 };
  const missingBySkill = new Map<string, number>();
  let staleMembers = 0;
  for (const row of skillRows ?? []) {
    skillCounts[skillState(row)]++;
    if (row.skills.some((sk) => sk.stale)) staleMembers++;
    for (const sk of row.skills) {
      if (sk.targetLevel !== null && !sk.passed) missingBySkill.set(sk.skillName, (missingBySkill.get(sk.skillName) ?? 0) + 1);
    }
  }
  const skillRated = (skillRows?.length ?? 0) - skillCounts.none;
  const topMissing = Array.from(missingBySkill.entries()).sort((a, b) => b[1] - a[1])[0];
  const skillTone: "teal" | "amber" | "red" | undefined =
    skillRated === 0 ? undefined : skillCounts.gap2 > 0 ? "red" : skillCounts.gap1 > 0 ? "amber" : "teal";

  type Card = {
    label: string;
    v: string;
    tone?: "teal" | "amber" | "red";
    subs?: string[];
    bar?: { color: string; count: number; label: string }[];
    onClick?: () => void;
    linkText?: string;
    trend?: number;
    unit?: "%" | "";
  };
  const cards: Card[] = [
    {
      label: "พนักงานต้องติดตาม",
      v: `${watchAndUp} คน`,
      tone: watchTone,
      subs: watchBreakdown ? [watchBreakdown] : ["ทุกคนอยู่ในเกณฑ์ปกติ"],
      onClick: watchAndUp > 0 ? () => setShowWatchList(true) : undefined,
      linkText: watchAndUp > 0 ? "กดเพื่อดูรายชื่อ" : undefined,
    },
    mandatoryPeople === 0
      ? { label: "รายวิชาบังคับ", v: "ยังไม่มีวิชาบังคับ", subs: ["ยังไม่ได้มอบหมายรายวิชาบังคับในช่วงนี้"] }
      : {
          label: "รายวิชาบังคับ",
          v: `ผ่านครบ ${mandatoryPeoplePassed}/${mandatoryPeople} คน`,
          tone: rateTone(summary.mandatoryCompliance.rate),
          subs: [`${summary.mandatoryCompliance.rate}% ของรายวิชาบังคับ`],
          trend: summary.trends?.mandatoryComplianceRate,
          onClick: mandatoryNotPassed.length > 0 ? () => setShowMandatoryList(true) : undefined,
          linkText: mandatoryNotPassed.length > 0 ? "กดเพื่อดูคนที่ยังไม่ผ่าน" : undefined,
        },
    skillRows === null
      ? { label: "ความพร้อมทักษะ", v: "โหลดไม่สำเร็จ", subs: ["ลองรีเฟรชหน้าอีกครั้ง"] }
      : skillRated === 0
        ? {
            label: "ความพร้อมทักษะ",
            v: "ยังไม่ได้ตั้งเป้าทักษะ",
            subs: ["แจ้งแอดมินตั้งนโยบายทักษะแผนก หรือ Target Level ตามตำแหน่ง"],
            linkText: skillRows.length > 0 ? "ดูรายละเอียด" : undefined,
            onClick: skillRows.length > 0 ? () => setShowSkillMatrix(true) : undefined,
          }
        : {
            label: "ความพร้อมทักษะ",
            v: `ถึงเป้า ${skillCounts.ready}/${skillRows.length} คน`,
            tone: skillTone,
            bar: [
              { color: "rgb(var(--c-ok))", count: skillCounts.ready, label: "ถึงเป้า" },
              { color: "rgb(var(--c-amber))", count: skillCounts.gap1, label: "ยังไม่ถึงเป้า 1 ทักษะ" },
              { color: "rgb(var(--c-red))", count: skillCounts.gap2, label: "ยังไม่ถึงเป้า 2 ทักษะขึ้นไป" },
              { color: "rgb(var(--c-gray-300))", count: skillCounts.none, label: "ยังไม่มีข้อมูล" },
            ],
            subs: [
              topMissing ? `ยังไม่ถึงเป้ามากสุด: ${topMissing[0]} (${topMissing[1]} คน)` : "",
              staleMembers > 0 ? `ต้องประเมินใหม่ ${staleMembers} คน` : "",
            ].filter(Boolean),
            onClick: () => setShowSkillMatrix(true),
            linkText: "กดเพื่อดูรายละเอียด",
          },
    {
      label: "อัตราเรียนจบ",
      v: `${summary.completionRate}%`,
      tone: rateTone(summary.completionRate),
      subs: [`ผ่าน ${passedRowCount} จาก ${progressRows.length} รายวิชา · เป้า ${TARGET}%`],
      trend: summary.trends?.completionRate,
    },
    {
      label: "ชั่วโมงหลักสูตรที่เรียนจบ",
      v: `${summary.learningHours.toLocaleString()} ชม.`,
      subs: summary.teamSize > 0 ? [`เฉลี่ย ${(summary.learningHours / summary.teamSize).toFixed(1)} ชม./คน`] : undefined,
      trend: summary.trends?.learningHours,
      unit: "",
    },
    {
      label: "สมาชิกในทีม",
      v: `${summary.teamSize} คน`,
      subs: [`มีรายวิชาในช่วงนี้ ${summary.activeLearners} คน`],
      trend: summary.trends?.activeLearners,
      unit: "",
    },
  ];

  const filteredProgress = summary.individualProgress
    .filter((r) => !healthFilter || r.health === healthFilter)
    .filter((r) => !overdueOnly || r.status === "overdue")
    .filter(
      (r) =>
        !progressSearch ||
        safeDisplayName(r.userDisplayName).toLowerCase().includes(progressSearch.toLowerCase()) ||
        r.courseCode.toLowerCase().includes(progressSearch.toLowerCase())
    )
    // แถวที่เกินกำหนดขึ้นก่อนเสมอ แทนการติดป้ายแดงกระจายทุกแถวเท่าๆ กัน — ใช้
    // Array.prototype.sort ซึ่ง stable ในเอนจิน JS สมัยใหม่ จึงไม่กระทบลำดับเดิม
    // ภายในกลุ่มเดียวกัน
    .sort((a, b) => Number(b.status === "overdue") - Number(a.status === "overdue"));

  const overdueCount = summary.individualProgress.filter((r) => r.status === "overdue").length;

  // Real per-member "last update" — the most recent updatedAt across all of
  // that member's own enrollment rows (same real timestamps individualProgress
  // already carries), not a fabricated "last seen" — undefined if this
  // member has no enrollments to derive one from yet.
  const lastActivityByUser: Record<string, string> = {};
  for (const r of summary.individualProgress) {
    if (!lastActivityByUser[r.userId] || new Date(r.updatedAt) > new Date(lastActivityByUser[r.userId])) {
      lastActivityByUser[r.userId] = r.updatedAt;
    }
  }

  if (uiV2) {
    return (
      <ManagerDashboardV2
        summary={summary}
        skillRows={skillRows}
        managerName={(isPreviewing ? managers.find((m) => m.managerId === managerId)?.managerDisplayName : session?.user?.name) ?? "-"}
        position={managerProfile?.teamInfo?.position}
        loadedAt={loadedAt}
        dateRange={dateRange}
        onDateRange={setDateRange}
        onExport={exportReport}
        onExtend={async (enrollmentId, date) => { await api.enrollments.updateDueDate(enrollmentId, date); reloadTeam(); }}
      />
    );
  }

  return (
    <div className="p-4 lg:p-8 max-w-6xl mx-auto min-w-0">
      {isPreviewing && <ManagerPreviewBanner managers={managers} selected={selected} onChange={setSelected} />}
      <div className="flex items-center justify-between mb-1 flex-wrap gap-3">
        <div>
          <h1 className="font-bold text-2xl text-ink">แดชบอร์ดทีม</h1>
          {/* While an admin previews a manager, the header names that manager
              (whose team and position are shown), not the admin's session. */}
          <div className="text-[14px] font-semibold text-ink mt-1 break-words">
            {(isPreviewing ? managers.find((m) => m.managerId === managerId)?.managerDisplayName : session?.user?.name) ?? "-"}
          </div>
          <div className="text-[12px] text-muted">{managerProfile?.teamInfo?.position ?? "-"}</div>
          <p className="text-[13px] text-muted mt-1">
            {summary.teamSize === 0
              ? "ยังไม่มีสมาชิกในทีม — กรุณาติดต่อ Admin เพื่อกำหนดโครงสร้างทีม"
              : `ทีมของคุณ ${summary.teamSize} คน · อัปเดตล่าสุด ${loadedAt?.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })} น.`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={exportReport}
            className="flex items-center gap-2 rounded-lg px-4 py-2 border border-gray-200 text-[12.5px] font-semibold"
          >
            <Download size={14} /> ส่งออกรายงานทีม
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white p-5 mb-6 mt-4">
        <div className="flex items-center justify-between mb-3">
          <span className="text-[13.5px] font-bold text-ink">รายชื่อทีม</span>
          <div className="flex items-center gap-2">
            <Pill tone="neutral">{summary.teamSize} คน</Pill>
            {loadedAt && (
              <span className="text-[11px] text-muted">
                อัปเดตล่าสุด {loadedAt.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })} น.
              </span>
            )}
          </div>
        </div>
        {summary.teamSize === 0 ? (
          <div className="text-[12px] text-muted text-center py-4">ยังไม่มีสมาชิกในทีม กรุณาติดต่อ Admin เพื่อกำหนดโครงสร้างทีม</div>
        ) : (
          <>
            <div className="mb-3">
              <Combobox
                items={summary.members.map((m) => ({ key: m.userId, label: safeDisplayName(m.userDisplayName), subLabel: m.position }))}
                value={rosterSelectedId}
                onChange={(id) => {
                  setRosterSelectedId(id);
                  if (id) setDetailUserId(id);
                }}
                ariaLabel="ค้นหาพนักงานเพื่อดูรายละเอียด"
                placeholder="ค้นหาพนักงานเพื่อดูรายละเอียด..."
                clearLabel="— เลือกพนักงานเพื่อดูรายละเอียด —"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
              {summary.members.map((m) => {
                const health: MemberHealth = summary.watchList?.find((w) => w.userId === m.userId)?.health ?? "normal";
                return (
                  <button
                    key={m.userId}
                    type="button"
                    onClick={() => setDetailUserId(m.userId)}
                    className="flex items-center justify-between gap-2 rounded-xl border border-gray-100 px-3 py-2 text-left hover:border-teal transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-semibold text-ink truncate">{safeDisplayName(m.userDisplayName)}</div>
                      <div className="text-[10.5px] text-muted truncate">{m.position ?? "-"}</div>
                    </div>
                    {health !== "normal" && <Pill tone={HEALTH_META[health].tone}>{HEALTH_META[health].label}</Pill>}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      <div className="flex items-center gap-2 mb-6 flex-wrap">
        <select aria-label="เลือกช่วงเวลา" value={dateRange} onChange={(e) => setDateRange(e.target.value)} className="max-w-full rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]">
          {DATE_RANGES.map((r) => (
            <option key={r.value} value={r.value}>ช่วงเวลา: {r.label}</option>
          ))}
        </select>
        <select aria-label="เลือก Product" value={product} onChange={(e) => setProduct(e.target.value)} className="max-w-full rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]">
          <option value="">Product: ทั้งหมด</option>
          {summary.availableProducts.map((p) => (
            <option key={p.code} value={p.code}>{p.title}</option>
          ))}
        </select>
        <select aria-label="เลือกสถานะการเรียน" value={status} onChange={(e) => setStatus(e.target.value)} className="max-w-full rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]">
          {STATUSES.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4 mb-6">
        {cards.map((c) => {
          // Pure figures ("3 คน", "39.3%", "57 ชม.") get the big size; values that
          // mix words and numbers ("ผ่านครบ 1/7 คน") a medium size; text-only
          // states ("ยังไม่ได้ตั้งเป้าทักษะ") a small one — so nothing wraps into a
          // tall block. The label reserves two lines so every value sits on the
          // same row, and the link is pinned to the bottom of the card.
          const valueSize = /^[\d.,]+\s*(%|คน|ชม\.)?$/.test(c.v)
            ? "text-2xl leading-tight"
            : /\d/.test(c.v)
              ? "text-[19px] leading-tight"
              : "text-[15px] leading-snug";
          const body = (
            <>
              <div className="text-[11.5px] leading-snug text-muted min-h-[2.6em]">{c.label}</div>
              <div
                className={`font-bold mt-1 ${valueSize}`}
                style={{ color: c.tone === "red" ? "rgb(var(--c-red))" : c.tone === "amber" ? "rgb(var(--c-amber))" : c.tone === "teal" ? "rgb(var(--c-ok))" : "rgb(var(--c-ink))" }}
              >
                {c.v}
              </div>
              {c.bar && (
                <div className="flex h-2 w-full rounded-full overflow-hidden mt-2 gap-px" aria-hidden="true">
                  {c.bar.filter((seg) => seg.count > 0).map((seg) => (
                    <div key={seg.label} title={`${seg.label} ${seg.count} คน`} style={{ flexGrow: seg.count, background: seg.color }} />
                  ))}
                </div>
              )}
              {c.subs?.map((line) => (
                <div key={line} className="text-[11px] leading-snug text-muted mt-1.5">{line}</div>
              ))}
              <Trend value={c.trend} unit={c.unit ?? "%"} />
              {c.linkText && <div className="text-[11px] leading-snug mt-auto pt-2 text-red font-semibold underline">{c.linkText}</div>}
            </>
          );
          return c.onClick ? (
            <button
              key={c.label}
              type="button"
              onClick={c.onClick}
              className="flex flex-col justify-start h-full rounded-2xl p-5 border border-gray-200 bg-white text-left hover:border-red hover:shadow-sm transition"
            >
              {body}
            </button>
          ) : (
            <div key={c.label} className="flex flex-col h-full rounded-2xl p-5 border border-gray-200 bg-white">
              {body}
            </div>
          );
        })}
      </div>

      {showMandatoryList && (
        <Modal title={`รายวิชาบังคับที่ยังไม่ผ่าน (${mandatoryNotPassed.length} คน)`} onClose={() => setShowMandatoryList(false)}>
          <table className="w-full text-[12px]">
            <thead className="sticky top-0 bg-white">
              <tr className="text-left text-muted border-b border-gray-100">
                <th className="pb-2">พนักงาน</th>
                <th className="pb-2">รายวิชาบังคับที่ยังไม่ผ่าน</th>
              </tr>
            </thead>
            <tbody>
              {mandatoryNotPassed.map((m) => (
                <tr key={m.userId} className="border-b border-gray-50 last:border-0 align-top">
                  <td className="py-2">
                    <button
                      type="button"
                      onClick={() => { setShowMandatoryList(false); setDetailUserId(m.userId); }}
                      className="font-semibold text-ink underline decoration-dotted text-left"
                    >
                      {m.name}
                    </button>
                    {m.position && <div className="text-[10.5px] text-muted">{m.position}</div>}
                  </td>
                  <td className="py-2">
                    {m.rows.map((r) => {
                      const meta = statusMeta(r);
                      return (
                        <div key={r.enrollmentId} className="mb-1 last:mb-0 flex items-center gap-2 flex-wrap">
                          <span className="text-ink">{r.courseCode} · {r.courseTitle}</span>
                          <span className="text-[11px] text-muted">{r.progressPercent}%{r.dueDate ? ` · ครบ ${r.dueDate}` : ""}</span>
                          <Pill tone={meta.tone}>{meta.label}</Pill>
                        </div>
                      );
                    })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Modal>
      )}

      {showSkillMatrix && skillRows && (
        <Modal title="ความพร้อมทักษะของทีม" onClose={() => setShowSkillMatrix(false)}>
          <div className="flex items-center gap-3 flex-wrap mb-3 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: "rgb(var(--c-ok))" }} /> ถึงเป้า</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: "rgb(var(--c-amber))" }} /> ต่ำกว่าเป้า</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: "rgb(var(--c-gray-300))" }} /> ยังไม่มีข้อมูล</span>
            <span>⏱ ต้องประเมินใหม่ · ตัวเลข = ระดับปัจจุบัน/เป้า (L0–L5)</span>
          </div>
          <table className="w-full text-[12px]">
            <thead className="sticky top-0 bg-white">
              <tr className="text-left text-muted border-b border-gray-100">
                <th className="pb-2">พนักงาน</th>
                <th className="pb-2">ทักษะ (ปัจจุบัน/เป้า)</th>
              </tr>
            </thead>
            <tbody>
              {skillRows.map((row) => {
                const state = skillState(row);
                const stateMeta = {
                  ready: { label: "ถึงเป้า", tone: "teal" as const },
                  gap1: { label: "ยังไม่ถึงเป้า 1 ทักษะ", tone: "amber" as const },
                  gap2: { label: "ยังไม่ถึงเป้า 2 ทักษะขึ้นไป", tone: "red" as const },
                  none: { label: "ยังไม่มีข้อมูล", tone: "neutral" as const },
                }[state];
                const targeted = row.skills.filter((sk) => sk.targetLevel !== null);
                return (
                  <tr key={row.userId} className="border-b border-gray-50 last:border-0 align-top">
                    <td className="py-2 pr-3 w-[38%]">
                      <div className="font-semibold text-ink">{safeDisplayName(row.userDisplayName)}</div>
                      {row.position && <div className="text-[10.5px] text-muted">{row.position}</div>}
                      <div className="mt-1"><Pill tone={stateMeta.tone}>{stateMeta.label}</Pill></div>
                    </td>
                    <td className="py-2">
                      {state === "none" || targeted.length === 0 ? (
                        <div className="text-[11px] text-muted">ยังไม่มีนโยบายทักษะแผนกหรือ Target Level ตามตำแหน่ง</div>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {targeted.map((sk) => (
                            <span
                              key={sk.skillName}
                              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px]"
                              style={{ background: sk.passed ? "rgb(var(--c-okbg))" : "rgb(var(--c-amberbg))", color: sk.passed ? "rgb(var(--c-ok))" : "#8A5A00" }}
                            >
                              {sk.skillName} <b>L{sk.level}/L{sk.targetLevel}</b>{sk.stale && " ⏱"}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="mt-3 text-right">
            <Link href="/manager/skills" className="text-[12px] font-semibold text-teal underline">ไปที่หน้าทักษะของทีม →</Link>
          </div>
        </Modal>
      )}

      {showWatchList && (
        <Modal title={`พนักงานต้องติดตาม (${watchAndUp} คน)`} onClose={() => setShowWatchList(false)}>
          {(summary.watchList ?? []).length === 0 ? (
            <div className="text-[12px] text-muted py-6 text-center">ไม่พบรายชื่อ</div>
          ) : (
            <table className="w-full text-[12px]">
              <thead className="sticky top-0 bg-white">
                <tr className="text-left text-muted border-b border-gray-100">
                  <th className="pb-2">พนักงาน</th>
                  <th className="pb-2">สถานะ</th>
                  <th className="pb-2">รายวิชาที่ต้องติดตาม</th>
                </tr>
              </thead>
              <tbody>
                {(summary.watchList ?? []).map((p) => (
                  <tr key={p.userId} className="border-b border-gray-50 last:border-0 align-top">
                    <td className="py-2">
                      <button
                        type="button"
                        onClick={() => { setShowWatchList(false); setDetailUserId(p.userId); }}
                        className="font-semibold text-ink underline decoration-dotted text-left"
                      >
                        {safeDisplayName(p.userDisplayName)}
                      </button>
                      {p.position && <div className="text-[10.5px] text-muted">{p.position}</div>}
                    </td>
                    <td className="py-2"><Pill tone={HEALTH_META[p.health].tone}>{HEALTH_META[p.health].label}</Pill></td>
                    <td className="py-2">
                      {p.courses.map((c) => (
                        <div key={c.courseId} className="mb-1 last:mb-0">
                          <div className="text-ink">{c.courseCode} · {c.courseTitle}</div>
                          <div className="text-[11px]" style={{ color: HEALTH_META[c.health].color }}>{watchReason(c)}</div>
                        </div>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Modal>
      )}

      {detailUserId && (() => {
        const m = summary.members.find((x) => x.userId === detailUserId);
        if (!m) return null;
        const watch = summary.watchList?.find((w) => w.userId === m.userId);
        const health: MemberHealth = watch?.health ?? "normal";
        const rows = summary.individualProgress.filter((r) => r.userId === m.userId);
        const lastUpdate = lastActivityByUser[m.userId];
        return (
          <Modal title={safeDisplayName(m.userDisplayName)} onClose={() => setDetailUserId(null)}>
            <div className="flex items-center gap-2 flex-wrap mb-3 text-[12px]">
              <span className="text-muted">{m.position ?? "-"}</span>
              <Pill tone={HEALTH_META[health].tone}>{HEALTH_META[health].label}</Pill>
              <span className="text-[11px] text-muted">
                อัปเดตล่าสุด: {lastUpdate ? new Date(lastUpdate).toLocaleDateString("th-TH") : "ยังไม่มีข้อมูล"}
              </span>
            </div>
            {watch && watch.courses.length > 0 && (
              <div className="rounded-lg bg-redbg px-3 py-2 mb-3 text-[11.5px]">
                <div className="font-semibold text-red mb-1">เรื่องที่ต้องติดตาม</div>
                {watch.courses.map((c) => (
                  <div key={c.courseId}>{c.courseCode} · {c.courseTitle} — {watchReason(c)}</div>
                ))}
              </div>
            )}
            <div className="text-[12.5px] font-semibold text-ink mb-1.5">รายวิชาที่ลงทะเบียน ({rows.length})</div>
            {rows.length === 0 ? (
              <div className="text-[12px] text-muted py-4 text-center">ไม่มีรายวิชาในช่วงเวลา/ตัวกรองที่เลือก</div>
            ) : (
              <table className="w-full text-[12px]">
                <thead className="sticky top-0 bg-white">
                  <tr className="text-left text-muted border-b border-gray-100">
                    <th className="pb-2">รายวิชา</th>
                    <th className="pb-2">ความคืบหน้า</th>
                    <th className="pb-2">คะแนนล่าสุด</th>
                    <th className="pb-2">กำหนดส่ง</th>
                    <th className="pb-2">สถานะ</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const meta = statusMeta(r);
                    return (
                      <tr key={r.enrollmentId} className="border-b border-gray-50 last:border-0">
                        <td className="py-1.5">
                          <div className="font-semibold text-ink">{r.courseCode}</div>
                          <div className="text-[11px] text-muted">{r.courseTitle}</div>
                        </td>
                        <td className="py-1.5">{r.progressPercent}%</td>
                        <td className="py-1.5">{scoreLabel(r)}{r.totalAttempts > 0 && <span className="text-[10.5px] text-muted"> (ทำ {r.totalAttempts} ครั้ง)</span>}</td>
                        <td className="py-1.5">{r.dueDate ?? "-"}</td>
                        <td className="py-1.5"><Pill tone={meta.tone}>{meta.label}</Pill></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            <div className="text-[10.5px] text-muted mt-2">รายวิชาแสดงตามช่วงเวลา/Product/สถานะที่เลือกไว้ด้านบน</div>
          </Modal>
        );
      })()}

      {/* Group Score (TEAM_GROUP_SCORING_DESIGN.md §5.3) — same shared
          formula/settings the executive sees for this same team in
          managerSummary[], computed by TeamService.getTeamDashboard. */}
      <div className="rounded-2xl border border-gray-200 bg-white p-5 mb-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="text-[13.5px] font-bold text-ink mb-2">Group Score ของทีม</div>
            <GroupScoreDisplay
              groupScore={summary.groupScore}
              passedMemberCount={summary.passedMemberCount}
              mandatoryMemberCount={summary.mandatoryMemberCount}
              smallGroup={summary.mandatoryMemberCount > 0 && summary.mandatoryMemberCount <= 2}
            />
          </div>
          <div className="flex-1 min-w-[220px]">
            <AtRiskMembersList members={summary.atRiskMembers} />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 mb-6">
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center gap-2 mb-3">
            <ShieldAlert size={16} className="text-muted" />
            <span className="text-[13.5px] font-bold text-ink">การแจ้งเตือนของทีม</span>
            {summary.alerts.length > 0 && <Pill tone="red">{summary.alerts.length}</Pill>}
          </div>
          {summary.alerts.length === 0 ? (
            <div className="text-[12px] text-muted">ไม่มีการแจ้งเตือน</div>
          ) : (
            <div className="flex flex-col gap-2">
              {summary.alerts.map((a, i) => (
                <div
                  key={i}
                  className="flex items-center gap-2 rounded-lg px-3 py-2 text-[12px]"
                  style={{ background: a.severity === "critical" ? "rgb(var(--c-redbg))" : "rgb(var(--c-amberbg))", color: a.severity === "critical" ? "rgb(var(--c-red))" : "rgb(var(--c-amberfg))" }}
                >
                  <AlertTriangle size={13} className="shrink-0" /> {a.message}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="text-[13.5px] font-bold text-ink mb-3">สรุปสุขภาพทีม</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(Object.keys(HEALTH_META) as MemberHealth[]).map((h) => (
              <button
                key={h}
                onClick={() => setHealthFilter(healthFilter === h ? null : h)}
                className="rounded-xl p-3 text-center border"
                style={{
                  borderColor: healthFilter === h ? HEALTH_META[h].color : "rgb(var(--c-line))",
                  background: healthFilter === h ? `color-mix(in srgb, ${HEALTH_META[h].color} 8%, transparent)` : "rgb(var(--c-card))",
                }}
              >
                <div className="text-xl font-bold" style={{ color: HEALTH_META[h].color }}>{summary.healthSummary[h]}</div>
                <div className="text-[10.5px] text-muted mt-0.5">{HEALTH_META[h].label}</div>
              </button>
            ))}
          </div>
          {healthFilter && (
            <div className="text-[11px] text-muted mt-2">
              กำลังกรองตารางด้านล่างเฉพาะสถานะ &quot;{HEALTH_META[healthFilter].label}&quot; —{" "}
              <button onClick={() => setHealthFilter(null)} className="underline">
                ล้างตัวกรอง
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 mb-6">
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="text-[13.5px] font-bold text-ink mb-1">แนวโน้มการเรียนรายเดือน</div>
          {/* Redesigned from a LineChart (connectNulls=false, no fixed 0-100
              scale, default tooltip showing the raw "completionRate" key
              name) to a bar chart — easier to compare 6 separate monthly
              rates as bars than as a line that visually implies continuous
              motion between sparse points. Explains what's actually being
              measured, since this is cohort-maturity ("% of people who
              STARTED that month who have finished as of today"), the same
              real bucketing as the Executive Dashboard's own monthly trend
              (dashboard.module.ts) — NOT a completion-event-per-month
              count, so a manager doesn't misread a low recent-month bar as
              declining performance when it's really just too early for
              that cohort to have finished yet. */}
          <div className="text-[10.5px] text-muted mb-3 leading-snug">
            % ของคนที่เริ่มเรียนเดือนนั้นที่เรียนจบแล้ว (คำนวณ ณ ปัจจุบัน) — เดือนล่าสุดมักต่ำเพราะยังเรียนไม่จบ ไม่ใช่ผลงานแย่ลง
          </div>
          {summary.monthlyCompletion.some((point) => point.completionRate !== null) ? (
            <ResponsiveContainer width="100%" height={190}>
              <BarChart data={summary.monthlyCompletion.map((p) => ({ ...p, barValue: p.completionRate ?? 0 }))} margin={{ top: 18, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="rgb(var(--c-line))" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} width={34} unit="%" />
                <Tooltip
                  cursor={{ fill: "rgba(0,0,0,0.03)" }}
                  labelFormatter={(label) => `เดือน ${label}`}
                  formatter={(_value: any, _name: any, item: any) => {
                    const rate = item?.payload?.completionRate;
                    return [rate === null ? "ไม่มีข้อมูล" : `${rate}%`, "อัตราเรียนจบของผู้เริ่มเรียนเดือนนี้"];
                  }}
                />
                <Bar dataKey="barValue" radius={[4, 4, 0, 0]} maxBarSize={36}>
                  {summary.monthlyCompletion.map((p, i) => (
                    <Cell key={i} fill={p.completionRate === null ? "rgb(var(--c-line))" : "rgb(var(--c-amber))"} />
                  ))}
                  {/* Explicit "ไม่มีข้อมูล" label for null months instead of a
                      silent gap/zero-height bar — a real 0% and "no one
                      started this course this month" previously looked
                      identical. */}
                  <LabelList
                    dataKey="completionRate"
                    position="top"
                    content={(props: any) => {
                      const { x, y, width, value } = props;
                      if (value === null || value === undefined) {
                        return (
                          <text x={x + width / 2} y={y - 4} textAnchor="middle" fontSize={9} fill="rgb(var(--c-gray-400))">
                            ไม่มีข้อมูล
                          </text>
                        );
                      }
                      return (
                        <text x={x + width / 2} y={y - 6} textAnchor="middle" fontSize={10} fontWeight={600} fill="rgb(var(--c-amberfg))">
                          {value}%
                        </text>
                      );
                    }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[190px] flex items-center justify-center text-center text-[12px] text-muted">
              ยังไม่มีข้อมูลการเรียนรายเดือนในช่วงเวลาที่เลือก
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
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
                <div className="w-10 text-[11px] font-bold text-ink shrink-0 text-right">{s.value}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 mb-6">
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="text-[13.5px] font-bold text-ink mb-3">ความครอบคลุมทักษะของทีม</div>
          {summary.skillCoverage.length === 0 ? (
            <div className="text-[12px] text-muted">ยังไม่มีข้อมูลทักษะ (ต้องแท็ก skillTags ให้รายวิชาก่อน)</div>
          ) : (
            <div className="flex flex-col gap-3">
              {summary.skillCoverage.slice(0, 6).map((s) => (
                <div key={s.skillTag}>
                  <div className="flex justify-between text-[12px] mb-1">
                    <span className="font-semibold text-ink">{s.skillTag}</span>
                    <span className="text-muted">{s.membersCovered}/{summary.teamSize} คน · {s.coveragePct}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${s.coveragePct}%`, background: s.coveragePct < 40 ? "rgb(var(--c-red))" : s.coveragePct < 70 ? "rgb(var(--c-amber))" : "rgb(var(--c-ok))" }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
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
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white overflow-hidden mb-6">
        <div className="px-5 py-3 border-b border-gray-200 flex items-center justify-between gap-3 flex-wrap">
          <div>
            <span className="text-[13.5px] font-bold text-ink">ความคืบหน้ารายบุคคล</span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setOverdueOnly((v) => !v)}
              className="rounded-lg px-3 py-1.5 text-[11.5px] font-semibold border"
              style={{
                borderColor: overdueOnly ? "rgb(var(--c-red))" : "rgb(var(--c-line))",
                background: overdueOnly ? "rgb(var(--c-redbg))" : "#fff",
                color: overdueOnly ? "rgb(var(--c-red))" : "rgb(var(--c-muted))",
              }}
            >
              เกินกำหนด ({overdueCount})
            </button>
            <div className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1.5" style={{ width: 220 }}>
              <Search size={13} className="text-muted shrink-0" />
              <input
                aria-label="ค้นหาความคืบหน้ารายบุคคล"
                value={progressSearch}
                onChange={(e) => setProgressSearch(e.target.value)}
                placeholder="ค้นหาพนักงานหรือรหัสวิชา..."
                className="text-[12px] outline-none flex-1 min-w-0"
              />
            </div>
            <Link href="/manager/reports" className="flex items-center gap-1.5 text-[11.5px] font-semibold text-teal whitespace-nowrap">
              <FileBarChart size={13} /> รายงานรายบุคคล/Export
            </Link>
          </div>
        </div>
        {summary.teamSize === 0 ? (
          <div className="px-5 py-8 text-center text-[13px] text-muted">ยังไม่มีสมาชิกในทีม กรุณาติดต่อ Admin เพื่อกำหนดโครงสร้างทีม</div>
        ) : filteredProgress.length === 0 ? (
          <div className="px-5 py-8 text-center text-[13px] text-muted">ไม่มีข้อมูลตรงกับตัวกรองนี้</div>
        ) : (
          <div className="overflow-y-auto" style={{ maxHeight: 480 }}>
          {filteredProgress.map((r, i) => (
            <div key={r.enrollmentId} className={`px-5 py-3 ${i > 0 ? "border-t border-line" : ""}`} style={{ background: r.health === "urgent" ? "rgb(var(--c-redbg))" : "transparent" }}>
              <div className="flex flex-wrap items-center gap-3 xl:gap-4">
                <div className="w-full sm:w-40">
                  <div className="text-[13px] font-semibold text-ink">{safeDisplayName(r.userDisplayName)}</div>
                  {r.position && <div className="text-[10.5px] text-muted">{r.position}</div>}
                </div>
                <div className="w-20 text-[11.5px] text-muted">{r.courseCode}</div>
                <div className="min-w-[140px] flex-1">
                  <div className="rounded-full h-1.5" style={{ background: "rgb(var(--c-line))" }}>
                    <div
                      className="rounded-full h-1.5"
                      style={{ width: `${r.progressPercent}%`, background: r.status === "overdue" ? "rgb(var(--c-red))" : r.progressPercent === 100 ? "rgb(var(--c-ok))" : "rgb(var(--c-ink))" }}
                    />
                  </div>
                  {/* Workflow 27 ("Course Progress") — Overall Progress ถ่วงน้ำหนัก
                      (Lesson/Assessment/Lab/Manager Assessment), แสดงคู่กับแถบด้านบน
                      ไม่ได้แทนที่: เกณฑ์ผ่านวิชาจริงยังอิงจาก progressPercent/status เดิม */}
                  <div className="text-[10px] text-muted mt-0.5" title="Overall Progress ถ่วงน้ำหนัก: Lesson/Assessment/Lab/ผลประเมินหัวหน้า">
                    ถ่วงน้ำหนัก {r.weightedOverallProgress}%
                  </div>
                </div>
                <div className="w-24 text-[11.5px] text-muted" title="คะแนนล่าสุด · คะแนนสูงสุด">{scoreLabel(r)}</div>
                <div className="w-16 text-[11.5px] text-muted" title="จำนวนครั้งที่ทำแบบทดสอบทั้งหมด">
                  ทำ {r.totalAttempts} ครั้ง
                </div>
                {r.resetCount > 0 && (
                  <Pill tone="red">
                    <span title="เฉลยข้อสอบแล้วและรีเซ็ตบทเรียนใหม่ (สอบไม่ผ่านครบ 3 ครั้ง)">รีเซ็ต {r.resetCount} ครั้ง</span>
                  </Pill>
                )}
                {(() => {
                  const meta = statusMeta(r);
                  return <Pill tone={meta.tone}>{meta.label}</Pill>;
                })()}
                <Pill tone={HEALTH_META[r.health].tone}>{HEALTH_META[r.health].label}</Pill>
                {/* "เกินกำหนด/สอบตกครั้งนี้ทำให้ทีมเสียไป N คะแนน" (design doc
                    §5.3 point 3) — same per-member Group Score penalty
                    formula, translated back into a concrete "because of you"
                    number for this specific row. */}
                {r.pointsLost != null && (
                  <span className="text-[10.5px] font-semibold text-red whitespace-nowrap">เสียคะแนนทีม {r.pointsLost} แต้ม</span>
                )}
                {r.dueDate && r.status !== "passed" && (
                  extendingId === r.enrollmentId ? (
                    <div className="flex items-center gap-1">
                      <ThaiDateInput aria-label={`วันครบกำหนดใหม่ของ ${safeDisplayName(r.userDisplayName)}`} value={extendDate} onChange={(e) => setExtendDate(e.target.value)} className="rounded border border-gray-200 px-1.5 py-1 text-[11px]" />
                      <button onClick={() => handleExtend(r.enrollmentId)} className="text-[11px] font-semibold text-teal">บันทึก</button>
                      <button onClick={() => setExtendingId(null)} aria-label="ยกเลิกการขยายกำหนด"><X size={13} className="text-muted" /></button>
                    </div>
                  ) : (
                    <button
                      onClick={() => { setExtendingId(r.enrollmentId); setExtendDate(r.dueDate ?? ""); }}
                      className="flex items-center gap-1 text-[11px] font-semibold text-ink"
                    >
                      <CalendarClock size={12} /> ขยายกำหนด
                    </button>
                  )
                )}
                <KebabMenu label="ตัวเลือกเพิ่มเติม">
                  <KebabMenuItem onClick={() => openEvaluateForm(r.enrollmentId, r.courseId)}>
                    <ThumbsUp size={12} /> ประเมินผลรายวิชา (Manager Assessment)
                  </KebabMenuItem>
                </KebabMenu>
              </div>
              {evaluatingKey === r.enrollmentId && (
                <div className="mt-2 rounded-lg bg-surface px-4 py-3">
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="text-[12.5px] font-semibold text-ink">
                      Manager Assessment — {safeDisplayName(r.userDisplayName)} · {r.courseCode}
                    </span>
                    <button onClick={() => setEvaluatingKey(null)} aria-label="ปิดฟอร์มประเมิน"><X size={14} className="text-muted" /></button>
                  </div>
                  {/* Workflow 28 ขั้นตอน 4-6 — 3 มิติจริง แยกกัน ไม่ใช่คะแนนรวมเดาเดียว */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-2.5">
                    <label className="text-[11px] text-muted">
                      การนำไปใช้งานจริง
                      <input type="number" min={0} max={100} value={evaluateApplication} onChange={(e) => setEvaluateApplication(e.target.value)}
                        placeholder="0-100" className="mt-1 w-full rounded border border-gray-200 px-2 py-1.5 text-[12px]" />
                    </label>
                    <label className="text-[11px] text-muted">
                      คุณภาพงาน
                      <input type="number" min={0} max={100} value={evaluateQuality} onChange={(e) => setEvaluateQuality(e.target.value)}
                        placeholder="0-100" className="mt-1 w-full rounded border border-gray-200 px-2 py-1.5 text-[12px]" />
                    </label>
                    <label className="text-[11px] text-muted">
                      พฤติกรรม/การทำงาน
                      <input type="number" min={0} max={100} value={evaluateBehavior} onChange={(e) => setEvaluateBehavior(e.target.value)}
                        placeholder="0-100" className="mt-1 w-full rounded border border-gray-200 px-2 py-1.5 text-[12px]" />
                    </label>
                  </div>
                  {/* Workflow 28 ขั้นตอน 7 "ให้คะแนน Skill" — ตาม skillTags จริงของวิชา, เขียนเข้า Skill Report (ManagerSkillEvaluation) */}
                  {evaluateSkillTags.length > 0 && (
                    <div className="mb-2.5">
                      <div className="text-[11px] text-muted mb-1">ให้คะแนน Skill (ไม่บังคับทุกช่อง)</div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {evaluateSkillTags.map((skill) => (
                          <label key={skill} className="text-[10.5px] text-muted">
                            {skill}
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={evaluateSkillScores[skill] ?? ""}
                              onChange={(e) => setEvaluateSkillScores((cur) => ({ ...cur, [skill]: e.target.value }))}
                              placeholder="0-100"
                              className="mt-1 w-full rounded border border-gray-200 px-2 py-1.5 text-[12px]"
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                  {/* Workflow 28 ขั้นตอน 8 "เขียนข้อเสนอแนะ" */}
                  <textarea
                    aria-label="ข้อเสนอแนะการประเมินรายวิชา"
                    value={evaluateComment}
                    onChange={(e) => setEvaluateComment(e.target.value)}
                    placeholder="ข้อเสนอแนะ (ถ้ามี)"
                    rows={2}
                    className="w-full rounded border border-gray-200 px-2.5 py-1.5 text-[12px] mb-2.5"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleEvaluateCourse(r.userId, r.courseId)}
                      disabled={evaluateSubmitting}
                      className="rounded-lg px-3.5 py-1.5 bg-teal text-white text-[12px] font-semibold disabled:opacity-50 whitespace-nowrap"
                    >
                      {evaluateSubmitting ? "กำลังบันทึก..." : "ส่งผลประเมิน"}
                    </button>
                    {evaluateError && <span className="text-[11px] text-red">{evaluateError}</span>}
                  </div>
                </div>
              )}
            </div>
          ))}
          </div>
        )}
      </div>

      {/* เดิมเป็นฟอร์ม Feedback/Development Plan แบบฝังในหน้านี้ (ไม่มีประวัติย้อนหลัง
          ให้ดู) — ย้ายไปเป็น /manager/coaching (มีประวัติ Feedback ที่เคยส่ง) และ
          /manager/idp (มีอยู่แล้ว จัดการเป้าหมายพัฒนาเต็มรูปแบบ) ทั้งสองหน้าตอนนี้
          เข้าถึงได้จาก nav จริงแล้ว จึงเหลือไว้แค่ทางลัดที่นี่ ไม่ต้องคงฟอร์มซ้ำ 2 ที่ */}
      <div className="rounded-2xl border border-gray-200 bg-white p-5 mt-6 flex flex-col sm:flex-row gap-3">
        <Link
          href="/manager/coaching"
          className="flex-1 flex items-center gap-3 rounded-xl border border-gray-100 px-4 py-3 hover:border-teal transition-colors"
        >
          <MessageSquare size={18} className="text-teal shrink-0" />
          <div>
            <div className="text-[12.5px] font-semibold text-ink">ให้ Feedback พนักงาน</div>
            <div className="text-[11px] text-muted">ส่งข้อความใหม่ + ดูประวัติ Feedback ที่เคยส่งไปแล้ว</div>
          </div>
        </Link>
        <Link
          href="/manager/idp"
          className="flex-1 flex items-center gap-3 rounded-xl border border-gray-100 px-4 py-3 hover:border-teal transition-colors"
        >
          <ClipboardList size={18} className="text-teal shrink-0" />
          <div>
            <div className="text-[12.5px] font-semibold text-ink">มอบหมายเป้าหมายพัฒนา</div>
            <div className="text-[11px] text-muted">จัดการแผนพัฒนา (IDP) ของพนักงานในทีม</div>
          </div>
        </Link>
      </div>
    </div>
  );
}
