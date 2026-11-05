import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import axe from "axe-core";
import type { ExecutiveSummary } from "@/lib/api";
import { ExecutiveDashboardV2, type ExecutiveDashboardV2Props } from "./ExecutiveDashboardV2";

const dept = (department: string, enrollmentCount: number, completionRate: number, attemptCount = 0) => ({
  department, employeeCount: 3, enrollmentCount, completionRate, avgScore: 0, attemptCount, learningHours: 0, mandatoryComplianceRate: 0,
});

const summary = {
  completionRate: 60, activeLearners: { active: 12, total: 18 }, mandatoryCompliance: { rate: 40, notPassed: 3 },
  assessmentPassRate: 93.5, firstAttemptPassRate: 80, overdueLearners: 1,
  overdueLearnerList: [{ userId: "u1", name: "Thodsapol", department: "Solution", courses: [{ courseId: "1", title: "NDPP100", dueDate: "2026-10-01", daysOverdue: 18 }] }],
  certification: { active: 1, expiring: 0, expired: 0 },
  departmentPerformance: [
    dept("Professional Service", 20, 100, 31), dept("Solution", 10, 66.7), dept("Sustainability", 12, 58.6),
    dept("Marketing", 0, 0), dept("Sales", 5, 20), dept("Admin", 4, 0),
  ],
  departmentProductMatrix: [
    { department: "Solution", product: "NDPP", completionRate: 66.7, enrollmentCount: 10 },
    { department: "Marketing", product: "NDPP", completionRate: 0, enrollmentCount: 0 },
  ],
  availableProducts: ["NDPP"], alerts: [{ severity: "critical", message: "พนักงานเกินกำหนด" }],
  coursePerformance: [{ courseId: "3", code: "NDPP300", title: "ขั้นสูง", learners: 4, completionRate: 0, passRate: 0 }],
} as unknown as ExecutiveSummary;

const props: ExecutiveDashboardV2Props = {
  summary, dateRange: "last-quarter", department: "", product: "", departments: ["Solution", "Sales"],
  onDateRange: vi.fn(), onDepartment: vi.fn(), onProduct: vi.fn(), loadedAt: new Date("2026-10-19T04:00:00Z"), onExport: vi.fn(),
};

describe("ExecutiveDashboardV2", () => {
  it("states the period, head-count and that test accounts are excluded", () => {
    render(<ExecutiveDashboardV2 {...props} />);
    expect(screen.getByText(/ไตรมาสล่าสุด · 18 พนักงาน · ไม่รวมบัญชีทดสอบ/)).toBeTruthy();
  });

  it("shows five KPIs with numerator/denominator definitions", () => {
    render(<ExecutiveDashboardV2 {...props} />);
    expect(screen.getByText(/29 จาก 31 ครั้งที่สอบ \(นับทุกครั้ง\)/)).toBeTruthy();
    expect(screen.getByText("12/18")).toBeTruthy();
  });

  it("draws a bar for every department, with — for the one that has no learners", () => {
    render(<ExecutiveDashboardV2 {...props} />);
    for (const name of ["Professional Service", "Solution", "Sustainability", "Marketing", "Sales", "Admin"]) {
      expect(screen.getAllByText(name).length).toBeGreaterThan(0);
    }
    expect(screen.getByRole("img", { name: "Marketing — เป้า 80%" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Admin 0% เป้า 80%" })).toBeTruthy();
  });

  it("opens the overdue list from the KPI and keeps filters labelled", () => {
    render(<ExecutiveDashboardV2 {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "ดูรายชื่อ" }));
    expect(screen.getByText("Thodsapol")).toBeTruthy();
    expect(screen.getByLabelText("ช่วงเวลา")).toBeTruthy();
    expect(screen.getByLabelText("แผนก")).toBeTruthy();
    expect(screen.getByLabelText("Program")).toBeTruthy();
  });

  it("does not render the removed blocks", () => {
    const { container } = render(<ExecutiveDashboardV2 {...props} />);
    expect(container.textContent).not.toMatch(/Group Score|ผลการเรียนและสอบรายบุคคล|Competency Framework/);
  });

  it("has no detectable accessibility violations", async () => {
    const { container } = render(<ExecutiveDashboardV2 {...props} />);
    const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });
});
