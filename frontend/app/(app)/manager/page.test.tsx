import axe from "axe-core";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ManagerPage from "./page";

const mocks = vi.hoisted(() => ({
  setSelected: vi.fn(),
  reloadTeam: vi.fn(),
  summary: {
    teamSize: 1,
    members: [{ userId: "employee-1", userDisplayName: "Employee One", position: "Engineer" }],
    completionRate: 0,
    activeLearners: 0,
    overdueCount: 0,
    mandatoryCompliance: { rate: 0, notPassed: 0 },
    avgScore: 0,
    learningHours: 0,
    availableProducts: [],
    monthlyCompletion: [
      { month: "Apr", completionRate: null },
      { month: "May", completionRate: null },
      { month: "Jun", completionRate: null },
    ],
    skillCoverage: [],
    productReadiness: [],
    learningFunnel: { assigned: 0, attempted: 0, passed: 0 },
    healthSummary: { normal: 1, watch: 0, "at-risk": 0, urgent: 0 },
    groupScore: null,
    groupScoreModel: "hybrid" as const,
    passedMemberCount: 0,
    mandatoryMemberCount: 0,
    atRiskMembers: [],
    individualProgress: [],
    alerts: [],
  },
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: { user: { name: "Manager One" } } }),
}));

vi.mock("@/lib/useEffectiveManagerId", () => ({
  useEffectiveManagerId: () => ({
    managerId: "manager-1",
    isPreviewing: false,
    managers: [],
    selected: null,
    setSelected: mocks.setSelected,
  }),
}));

vi.mock("@/hooks/useAsyncData", () => ({
  useAsyncData: () => ({
    data: mocks,
    loading: false,
    loadError: null,
    reload: mocks.reloadTeam,
  }),
}));

describe("ManagerPage", () => {
  it("gives every filter and picker an accessible name and explains an empty monthly chart", () => {
    render(<ManagerPage />);

    expect(screen.getByRole("combobox", { name: "ค้นหาพนักงานเพื่อดูรายละเอียด" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "เลือกช่วงเวลา" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "เลือก Product" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "เลือกสถานะการเรียน" })).toBeInTheDocument();
    expect(screen.getByText("ยังไม่มีข้อมูลการเรียนรายเดือนในช่วงเวลาที่เลือก")).toBeInTheDocument();
    // Feedback/Development Plan composer moved to its own pages
    // (/manager/coaching, /manager/idp) instead of a duplicate inline form —
    // this dashboard now just links out to them.
    expect(screen.getByRole("link", { name: /ให้ Feedback พนักงาน/ })).toHaveAttribute("href", "/manager/coaching");
    expect(screen.getByRole("link", { name: /มอบหมายเป้าหมายพัฒนา/ })).toHaveAttribute("href", "/manager/idp");
  });

  it("has no detectable accessibility violations in the empty-data state", async () => {
    const { container } = render(<ManagerPage />);
    const results = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });
});