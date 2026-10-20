import type { ExecutiveSummary } from "@/lib/api";
import { statusFromPercent, type Status } from "@/lib/status-v2";

// View-model for the v2 executive dashboard (redesign spec §5). Pure functions
// over the existing executive summary; no new API. Where the summary has no
// raw count, the numerator is derived from the rate and the count it was
// computed over, and the definition line says so with "≈".

export const TARGET = 80;
type Summary = ExecutiveSummary;

export interface ExecKpi {
  key: string;
  label: string;
  value: string;
  def: string;
  status: Status;
  percent: number | null;
  /** Clicking opens the detail list (overdue people). */
  action?: "overdue-list";
}

const fmt = (v: number | null) => (v === null ? "—" : `${v}%`);

export function buildExecKpis(s: Summary, rangeText: string): ExecKpi[] {
  const enrollments = s.departmentPerformance.reduce((n, d) => n + d.enrollmentCount, 0);
  const completed = Math.round(s.departmentPerformance.reduce((n, d) => n + (d.completionRate / 100) * d.enrollmentCount, 0));
  const attempts = s.departmentPerformance.reduce((n, d) => n + d.attemptCount, 0);
  const passedAttempts = Math.round((s.assessmentPassRate / 100) * attempts);
  const completion = enrollments > 0 ? s.completionRate : null;
  const pass = attempts > 0 ? s.assessmentPassRate : null;
  const { active, total } = s.activeLearners;
  const activePct = total > 0 ? Math.round((active / total) * 1000) / 10 : null;
  const overdueCourses = (s.overdueLearnerList ?? []).reduce((n, p) => n + p.courses.length, 0);

  return [
    {
      key: "completion", label: "อัตราเรียนจบ", value: fmt(completion), percent: completion,
      status: statusFromPercent(completion),
      def: enrollments > 0 ? `≈ ${completed} จาก ${enrollments} รายวิชาที่ลงทะเบียน · เป้า ${TARGET}%` : "ยังไม่มีการลงทะเบียนในช่วงนี้",
    },
    {
      key: "mandatory", label: "ทำตามรายวิชาบังคับ", value: fmt(s.mandatoryCompliance.rate), percent: s.mandatoryCompliance.rate,
      status: statusFromPercent(s.mandatoryCompliance.rate),
      def: `ยังไม่ผ่าน ${s.mandatoryCompliance.notPassed} คน · เป้า ${TARGET}%`,
    },
    {
      key: "pass", label: "อัตราสอบผ่าน", value: fmt(pass), percent: pass, status: statusFromPercent(pass),
      def: attempts > 0
        ? `≈ ${passedAttempts} จาก ${attempts} ครั้งที่สอบ (นับทุกครั้ง) · ผ่านตั้งแต่ครั้งแรก ${s.firstAttemptPassRate}%`
        : "ยังไม่มีการสอบในช่วงนี้",
    },
    {
      key: "active", label: "ผู้เรียน active", value: total > 0 ? `${active}/${total}` : "—", percent: activePct,
      status: statusFromPercent(activePct),
      def: total > 0 ? `${active} จาก ${total} พนักงานมีกิจกรรมเรียนใน${rangeText} (ทำข้อสอบ เรียนจบบทเรียน หรือมีเวลาเรียน)` : "ยังไม่มีพนักงานในรายงาน",
    },
    {
      key: "overdue", label: "เกินกำหนด", value: `${s.overdueLearners} คน`, percent: null,
      status: s.overdueLearners > 0 ? "danger" : "success",
      def: s.overdueLearners > 0
        ? `นับเป็นคน ไม่ใช่รายวิชา ไม่รวมบัญชีทดสอบ${overdueCourses > 0 ? ` (รวม ${overdueCourses} รายวิชา)` : ""}`
        : "ไม่มีผู้เรียนเกินกำหนด",
      action: s.overdueLearners > 0 ? "overdue-list" : undefined,
    },
  ];
}

export interface DeptBar { department: string; enrollments: number; value: number | null; status: Status }

/** Every department, one bar each; a department with no enrolments is "—", not 0%. */
export function buildDeptBars(s: Summary): DeptBar[] {
  return s.departmentPerformance.map((d) => {
    const value = d.enrollmentCount > 0 ? d.completionRate : null;
    return { department: d.department, enrollments: d.enrollmentCount, value, status: statusFromPercent(value) };
  });
}

export type DecisionLevel = "urgent" | "important" | "opportunity";
export interface Decision { level: DecisionLevel; title: string; detail: string; href: string; linkLabel: string }
export const DECISION_LABEL: Record<DecisionLevel, string> = { urgent: "เร่งด่วน", important: "สำคัญ", opportunity: "โอกาส" };

/** Replaces the executive alert box: three levels, each with a link to look further. */
export function buildDecisions(s: Summary): Decision[] {
  const out: Decision[] = [];
  for (const a of s.alerts) {
    out.push({
      level: a.severity === "critical" ? "urgent" : "important",
      title: a.message, detail: "ระบบแจ้งเตือนจากเกณฑ์ที่ผู้ดูแลตั้งไว้",
      href: "/executive/reports", linkLabel: "ดูรายงาน",
    });
  }
  if (s.certification.expired > 0 || s.certification.expiring > 0) {
    out.push({
      level: s.certification.expired > 0 ? "urgent" : "important",
      title: `ใบประกาศหมดอายุ ${s.certification.expired} ใบ ใกล้หมดอายุ ${s.certification.expiring} ใบ`,
      detail: "ผู้ถือใบประกาศต้องเรียนทบทวนหรือสอบใหม่", href: "/executive/reports", linkLabel: "ดูรายงาน",
    });
  }
  for (const d of s.departmentPerformance) {
    if (d.enrollmentCount === 0) {
      out.push({
        level: "opportunity", title: `แผนก ${d.department} ยังไม่มีผู้เรียน`, detail: "ยังไม่มีการลงทะเบียนรายวิชาในช่วงนี้ ควรมอบหมายรายวิชา",
        href: "/executive/department-insights", linkLabel: "ดูข้อมูลแผนก",
      });
    } else if (d.completionRate >= TARGET) {
      out.push({
        level: "opportunity", title: `แผนก ${d.department} ถึงเป้าเรียนจบแล้ว (${d.completionRate}%)`, detail: "ใช้เป็นต้นแบบหรือต่อยอดหลักสูตรระดับถัดไป",
        href: "/executive/department-insights", linkLabel: "ดูข้อมูลแผนก",
      });
    }
  }
  const rank: Record<DecisionLevel, number> = { urgent: 0, important: 1, opportunity: 2 };
  return out.map((d, i) => ({ d, i })).sort((a, b) => rank[a.d.level] - rank[b.d.level] || a.i - b.i).map((x) => x.d);
}

export interface HeatCell { value: number | null; enrollments: number; status: Status }
export interface Heatmap { departments: string[]; products: string[]; cell: (d: string, p: string) => HeatCell }

export function buildHeatmap(s: Summary): Heatmap {
  const m = s.departmentProductMatrix;
  const by = new Map(m.map((c) => [`${c.department}::${c.product}`, c]));
  return {
    departments: [...new Set(m.map((c) => c.department))],
    products: [...new Set(m.map((c) => c.product))],
    cell: (d, p) => {
      const c = by.get(`${d}::${p}`);
      const value = c && c.enrollmentCount > 0 ? c.completionRate : null;
      return { value, enrollments: c?.enrollmentCount ?? 0, status: statusFromPercent(value) };
    },
  };
}

export interface ImproveRow { courseId: string; code: string; title: string; learners: number; completionRate: number; passRate: number; cause: string }

/** Courses with learners that are furthest from target, with a cause derived from the two rates. */
export function buildImproveRows(s: Summary, limit = 6): ImproveRow[] {
  return s.coursePerformance
    .filter((c) => c.learners > 0 && (c.completionRate < TARGET || c.passRate < TARGET))
    .map((c) => ({
      ...c,
      cause: c.completionRate === 0 ? "ยังไม่มีผู้เรียนจบ" : c.passRate < 60 ? "ผู้สอบผ่านน้อย" : "เรียนจบช้า",
    }))
    .sort((a, b) => a.completionRate + a.passRate - (b.completionRate + b.passRate))
    .slice(0, limit);
}
