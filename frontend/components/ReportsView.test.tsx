import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { get, exportXlsx } = vi.hoisted(() => ({ get: vi.fn(), exportXlsx: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: { analytics: { get, exportXlsx } } }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: any) => <a href={href} {...props}>{children}</a> }));
// recharts needs real layout; the charts aren't under test here
vi.mock("recharts", async () => {
  const Stub = ({ children }: any) => <div>{children}</div>;
  return { ResponsiveContainer: Stub, LineChart: Stub, BarChart: Stub, CartesianGrid: () => null, Legend: () => null, Line: () => null, Bar: () => null, Tooltip: () => null, XAxis: () => null, YAxis: () => null };
});

import { ReportsView } from "./ReportsView";

const kpi = (value: number, previous: number | null = null) => ({ value, previous });
const DATA = {
  generatedAt: "2026-10-06T05:00:00Z",
  dateRange: "last-quarter",
  period: { from: null, to: "2026-10-06T05:00:00Z" },
  options: { departments: ["R&D", "ไม่ระบุแผนก"] },
  overview: {
    kpis: {
      employees: kpi(3), activeLearners: kpi(2, 1), enrollments: kpi(3), completions: kpi(1), examAttempts: kpi(2),
      examPassRate: kpi(50, 80), avgScore: kpi(75), learningHours: kpi(2), certificates: kpi(1),
    },
    monthly: [{ month: "2026-10", enrollments: 3, completions: 1, examAttempts: 2, examPasses: 1, activeLearners: 2, learningHours: 2 }],
    activityMix: { active: 1, stalled: 0, "not-started": 1, completed: 1, "no-enrollment": 0 },
  },
  compliance: {
    summary: { required: 2, passed: 1, inProgress: 0, notStarted: 0, overdue: 1, dueSoon: 0, rate: 50 },
    departments: [{ department: "R&D", employees: 2, required: 2, passed: 1, outstanding: 1, overdue: 1, notStarted: 0, rate: 50 }],
    courses: [{ courseId: "c1", title: "PDPA", required: 2, passed: 1, overdue: 1, rate: 50 }],
    items: [{ userId: "u2", name: "สมหญิง ค้างเรียน", department: "R&D", courseId: "c1", courseTitle: "PDPA", mandatory: true, dueDate: "2026-10-01", daysLeft: -5, status: "overdue", progressPercent: 0 }],
  },
  courses: {
    rows: [
      { courseId: "c1", code: "PDPA101", title: "PDPA", status: "published", learners: 3, inProgress: 2, passed: 1, stalled: 0, completionRate: 33.3, examTakers: 1, attempts: 2, passRate: 50, firstAttemptPassRate: 0, avgScore: 75, passScore: 80, chapters: [{ chapterId: "ch1", title: "บทนำ PDPA", order: 1, lessons: 1, started: 2, completed: 2 }], biggestDropChapter: "บทนำ PDPA", flags: [] },
      { courseId: "c2", title: "คอร์สใหม่", status: "published", learners: 0, inProgress: 0, passed: 0, stalled: 0, completionRate: null, examTakers: 0, attempts: 0, passRate: null, firstAttemptPassRate: null, avgScore: null, chapters: [], flags: ["ยังไม่มีผู้เรียน"] },
    ],
    weakSkills: [],
    zeroLearnerCount: 1,
  },
  people: {
    rows: [
      { userId: "u1", name: "สมชาย เรียนจบ", department: "R&D", enrolled: 1, inProgress: 0, passed: 1, overdue: 0, requiredOutstanding: 0, examAttempts: 2, avgScore: 75, learningHours: 0, activity: "completed" },
      { userId: "u2", name: "สมหญิง ค้างเรียน", department: "R&D", enrolled: 1, inProgress: 1, passed: 0, overdue: 1, requiredOutstanding: 1, examAttempts: 0, avgScore: null, learningHours: 0, activity: "not-started" },
    ],
  },
};

describe("ReportsView", () => {
  beforeEach(() => {
    get.mockReset().mockResolvedValue(DATA);
    exportXlsx.mockReset();
  });

  it("shows KPIs with change vs the previous period and an action list", async () => {
    render(<ReportsView />);
    expect(await screen.findByText("ผู้เรียนที่มีกิจกรรม")).toBeInTheDocument();
    expect(screen.getByText(/-30% จากช่วงก่อนหน้า/)).toBeInTheDocument();
    expect(screen.getByText(/งานมอบหมายเกินกำหนด/)).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith({ dateRange: "last-quarter", department: "" });
  });

  it("jumps from an action to the filtered follow-up list", async () => {
    render(<ReportsView adminLinks />);
    fireEvent.click(await screen.findByText(/งานมอบหมายเกินกำหนด/));
    expect(screen.getByRole("tab", { name: "วิชาที่มอบหมาย / บังคับเรียน" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("link", { name: "สมหญิง ค้างเรียน" })).toHaveAttribute("href", "/admin/users/u2");
    expect(screen.getByText("เลยมา 5 วัน")).toBeInTheDocument();
  });

  it("re-queries when the department filter changes", async () => {
    render(<ReportsView />);
    await screen.findByText("ผู้เรียนที่มีกิจกรรม");
    fireEvent.change(screen.getByLabelText("แผนก"), { target: { value: "R&D" } });
    await waitFor(() => expect(get).toHaveBeenLastCalledWith({ dateRange: "last-quarter", department: "R&D" }));
  });

  it("filters courses with no learners and expands the chapter funnel", async () => {
    render(<ReportsView />);
    fireEvent.click(await screen.findByRole("tab", { name: "คุณภาพรายวิชาและข้อสอบ" }));
    fireEvent.click(screen.getByRole("button", { name: /ดูรายบท/ }));
    expect(screen.getByText(/คนหลุดมากที่สุดที่/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /ยังไม่มีผู้เรียน/ }));
    expect(screen.queryByText("PDPA101")).not.toBeInTheDocument();
    expect(screen.getByText("คอร์สใหม่")).toBeInTheDocument();
  });

  it("filters people by learning status, without admin links for executives", async () => {
    render(<ReportsView />);
    fireEvent.click(await screen.findByRole("tab", { name: "รายบุคคล" }));
    fireEvent.click(screen.getByRole("button", { name: /ลงทะเบียนแต่ยังไม่เริ่ม/ }));
    expect(screen.getByText("สมหญิง ค้างเรียน")).toBeInTheDocument();
    expect(screen.queryByText("สมชาย เรียนจบ")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "สมหญิง ค้างเรียน" })).not.toBeInTheDocument();
  });

  it("downloads the Excel export for the current filters", async () => {
    exportXlsx.mockResolvedValue(new Blob(["x"]));
    const createObjectURL = vi.fn(() => "blob:x");
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    render(<ReportsView />);
    await screen.findByText("ผู้เรียนที่มีกิจกรรม");
    fireEvent.click(screen.getByRole("button", { name: /ส่งออก Excel/ }));
    await waitFor(() => expect(exportXlsx).toHaveBeenCalledWith({ dateRange: "last-quarter", department: "" }));
    await waitFor(() => expect(createObjectURL).toHaveBeenCalled());
  });
});
