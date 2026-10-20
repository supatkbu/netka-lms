import { describe, expect, it } from "vitest";
import type { ExecutiveSummary } from "@/lib/api";
import { buildDecisions, buildDeptBars, buildExecKpis, buildHeatmap, buildImproveRows } from "./executive-dashboard-v2";

const dept = (o: Partial<ExecutiveSummary["departmentPerformance"][number]>) => ({
  department: "A", employeeCount: 5, enrollmentCount: 10, completionRate: 50, avgScore: 0, attemptCount: 0, learningHours: 0,
  mandatoryComplianceRate: 0, assignedCount: 0, groupScore: null, groupScoreModel: "hybrid" as const, passedMemberCount: 0, mandatoryMemberCount: 0, atRiskMembers: [], ...o,
});

const base = (o: Partial<ExecutiveSummary> = {}): ExecutiveSummary => ({
  completionRate: 60, learningHours: 0, skillGapAvg: 0, trainingRoi: 0, compliance: 0,
  activeLearners: { active: 12, total: 18 }, mandatoryCompliance: { rate: 40, notPassed: 3 },
  assessmentPassRate: 93.5, firstAttemptPassRate: 80, overdueLearners: 3,
  overdueLearnerList: [{ userId: "u1", name: "X", courses: [{ courseId: "1", title: "t", dueDate: "d", daysOverdue: 2 }, { courseId: "2", title: "t2", dueDate: "d", daysOverdue: 5 }] }],
  certification: { active: 4, expiring: 1, expired: 0 },
  departmentPerformance: [dept({ department: "A", enrollmentCount: 20, completionRate: 50, attemptCount: 31 }), dept({ department: "B", enrollmentCount: 10, completionRate: 80, attemptCount: 0 })],
  employeeResults: [], managerSummary: [], productReadiness: [], departmentProductMatrix: [], availableProducts: [], monthlyCompletion: [],
  coursePerformance: [], learningFunnel: { assigned: 0, attempted: 0, passed: 0 }, alerts: [], ...o,
}) as unknown as ExecutiveSummary;

describe("buildExecKpis", () => {
  it("gives five KPIs, each with a definition containing its numbers", () => {
    const k = Object.fromEntries(buildExecKpis(base(), "ไตรมาสล่าสุด").map((x) => [x.key, x]));
    expect(Object.keys(k)).toEqual(["completion", "mandatory", "pass", "active", "overdue"]);
    expect(k.pass.def).toContain("29 จาก 31 ครั้งที่สอบ (นับทุกครั้ง)");
    expect(k.completion.def).toContain("≈ 18 จาก 30 รายวิชาที่ลงทะเบียน");
    expect(k.active.value).toBe("12/18");
    expect(k.active.def).toContain("มีกิจกรรมเรียนในไตรมาสล่าสุด");
    expect(k.overdue.def).toContain("นับเป็นคน");
    expect(k.overdue.def).toContain("ไม่รวมบัญชีทดสอบ");
    expect(k.overdue.def).toContain("รวม 2 รายวิชา");
    expect(k.overdue.action).toBe("overdue-list");
  });

  it("colours by the shared thresholds and shows — when there is no data", () => {
    const k = Object.fromEntries(buildExecKpis(base({ departmentPerformance: [dept({ enrollmentCount: 0, attemptCount: 0, completionRate: 0 })] }), "x").map((y) => [y.key, y]));
    expect(k.completion).toMatchObject({ value: "—", status: "none" });
    expect(k.pass).toMatchObject({ value: "—", status: "none" });
    const ok = Object.fromEntries(buildExecKpis(base({ overdueLearners: 0 }), "x").map((y) => [y.key, y]));
    expect(ok.overdue).toMatchObject({ status: "success", action: undefined });
    expect(ok.pass.status).toBe("success");
    expect(ok.mandatory.status).toBe("danger");
  });
});

describe("buildDeptBars", () => {
  it("keeps every department and shows — instead of 0% for one with no enrolments", () => {
    const bars = buildDeptBars(base({ departmentPerformance: [dept({ department: "A", completionRate: 100 }), dept({ department: "Z", enrollmentCount: 0, completionRate: 0 })] }));
    expect(bars.map((b) => b.department)).toEqual(["A", "Z"]);
    expect(bars[1]).toMatchObject({ value: null, status: "none" });
  });
});

describe("buildDecisions", () => {
  it("orders urgent, important, opportunity and always gives a link", () => {
    const d = buildDecisions(base({
      alerts: [{ severity: "warning", message: "w" }, { severity: "critical", message: "c" }],
      certification: { active: 0, expiring: 2, expired: 0 },
      departmentPerformance: [dept({ department: "Z", enrollmentCount: 0 })],
    }));
    expect(d.map((x) => x.level)).toEqual(["urgent", "important", "important", "opportunity"]);
    expect(d.every((x) => x.href.startsWith("/executive"))).toBe(true);
  });
});

describe("buildHeatmap", () => {
  it("returns null for cells without enrolments", () => {
    const h = buildHeatmap(base({ departmentProductMatrix: [
      { department: "A", product: "P", completionRate: 70, enrollmentCount: 3 },
      { department: "A", product: "Q", completionRate: 0, enrollmentCount: 0 },
    ] }));
    expect(h.cell("A", "P")).toMatchObject({ value: 70, status: "warning" });
    expect(h.cell("A", "Q")).toMatchObject({ value: null, status: "none" });
    expect(h.cell("B", "P").value).toBeNull();
  });
});

describe("buildImproveRows", () => {
  it("lists only courses with learners below target, worst first, at most 6", () => {
    const rows = buildImproveRows(base({ coursePerformance: [
      { courseId: "1", code: "OK", title: "t", learners: 5, completionRate: 90, passRate: 90 },
      { courseId: "2", code: "NOBODY", title: "t", learners: 0, completionRate: 0, passRate: 0 },
      { courseId: "3", code: "ZERO", title: "t", learners: 4, completionRate: 0, passRate: 0 },
      { courseId: "4", code: "FAILS", title: "t", learners: 4, completionRate: 60, passRate: 40 },
      { courseId: "5", code: "SLOW", title: "t", learners: 4, completionRate: 60, passRate: 90 },
    ] }));
    expect(rows.map((r) => r.code)).toEqual(["ZERO", "FAILS", "SLOW"]);
    expect(rows.map((r) => r.cause)).toEqual(["ยังไม่มีผู้เรียนจบ", "ผู้สอบผ่านน้อย", "เรียนจบช้า"]);
  });
});
