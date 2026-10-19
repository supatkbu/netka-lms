import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import axe from "axe-core";
import type { TeamDashboardSummary } from "@/lib/api";
import { ManagerDashboardV2, type ManagerDashboardV2Props } from "./ManagerDashboardV2";

const summary = {
  teamSize: 2,
  members: [{ userId: "u1", userDisplayName: "Anna", position: "Engineer" }, { userId: "u2", userDisplayName: "Boon" }],
  completionRate: 50, learningHours: 10, activeLearners: 2, overdueCount: 1,
  monthlyCompletion: [{ month: "ส.ค.", completionRate: 80 }, { month: "ก.ย.", completionRate: 60 }, { month: "ต.ค.", completionRate: 10 }],
  watchList: [{ userId: "u2", userDisplayName: "Boon", health: "urgent", courses: [{ courseId: "c1", courseCode: "NDPP100", courseTitle: "t", health: "urgent", progressPercent: 0, failedAttempts: 0, dueDate: "2026-10-01", daysOverdue: 18 }] }],
  individualProgress: [
    { enrollmentId: "e1", userId: "u1", userDisplayName: "Anna", courseId: "c1", courseCode: "NDPP100", courseTitle: "t", progressPercent: 100, type: "assigned", status: "passed", health: "normal", totalAttempts: 1, attemptsPassed: 1, updatedAt: "2026-10-05T00:00:00Z" },
    { enrollmentId: "e2", userId: "u2", userDisplayName: "Boon", courseId: "c1", courseCode: "NDPP100", courseTitle: "t", progressPercent: 0, type: "assigned", status: "overdue", health: "urgent", dueDate: "2026-10-01", totalAttempts: 0, attemptsPassed: 0, updatedAt: "2026-10-02T00:00:00Z" },
  ],
} as unknown as TeamDashboardSummary;

const props: ManagerDashboardV2Props = {
  summary, skillRows: [], managerName: "หัวหน้า", position: "Manager", loadedAt: new Date("2026-10-19T04:00:00Z"),
  dateRange: "last-quarter", onDateRange: vi.fn(), onExport: vi.fn(), onExtend: vi.fn().mockResolvedValue(undefined),
};

describe("ManagerDashboardV2", () => {
  it("shows four KPI tiles that each state their definition, and no Group Score", () => {
    const { container } = render(<ManagerDashboardV2 {...props} />);
    expect(screen.getByText("1/2 คน")).toBeTruthy();
    expect(screen.getByText(/1 จาก 2 คนที่มีรายวิชาบังคับ/)).toBeTruthy();
    expect(screen.getByText(/1 จาก 1 ครั้งที่สอบ/)).toBeTruthy();
    expect(container.textContent).not.toMatch(/Group Score/);
  });

  it("lists one row per member and a care card with the reason and actions", () => {
    render(<ManagerDashboardV2 {...props} />);
    expect(screen.getAllByRole("row")).toHaveLength(3); // header + 2 members
    expect(screen.getByText("NDPP100 เกินกำหนด 18 วัน (ครบ 2026-10-01)")).toBeTruthy();
    expect(screen.getByRole("button", { name: "ขยายกำหนด" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "ให้ Feedback" })).toBeTruthy();
  });

  it("draws the monthly chart with Y labels, the 80% target and the open-month note", () => {
    render(<ManagerDashboardV2 {...props} />);
    const svg = screen.getByRole("img", { name: /อัตราเรียนจบรายเดือน/ });
    expect(svg.textContent).toContain("0%");
    expect(svg.textContent).toContain("50%");
    expect(svg.textContent).toContain("100%");
    expect(svg.textContent).toContain("เป้า 80%");
    expect(svg.textContent).toContain("10%*");
    expect(screen.getByText(/เดือนล่าสุดยังเรียนไม่จบ/)).toBeTruthy();
  });

  it("changes the period from the segmented control", () => {
    const onDateRange = vi.fn();
    render(<ManagerDashboardV2 {...props} onDateRange={onDateRange} />);
    fireEvent.click(screen.getByRole("button", { name: "ปี" }));
    expect(onDateRange).toHaveBeenCalledWith("last-year");
  });

  it("has no detectable accessibility violations", async () => {
    const { container } = render(<ManagerDashboardV2 {...props} />);
    const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });
});
