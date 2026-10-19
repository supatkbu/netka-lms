import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  coursesList: vi.fn(),
  enrollmentsMine: vi.fn(),
  profileSummary: vi.fn(),
  recommendations: vi.fn(),
  progressOverall: vi.fn(),
  effective: {
    userId: "employee-1",
    isPreviewing: false,
    employees: [],
    selected: null,
    selectedEmployee: null,
    previewContext: null,
    setSelected: vi.fn(),
    employeeListLoading: false,
    employeeListError: null,
    retryEmployeeList: vi.fn(),
  } as any,
}));

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: any) => <a href={href} {...props}>{children}</a> }));
vi.mock("@/lib/useEffectiveUserId", () => ({ useEffectiveUserId: () => mocks.effective }));
vi.mock("@/components/CourseCard", () => ({
  default: ({ course, statusLabel, locked }: any) => <article data-locked={locked ? "true" : "false"}>{course.code}:{statusLabel}</article>,
  LEVEL_COLOR: {},
  LEVEL_LABEL: {},
  getCourseCardCtaLabel: () => "ลงทะเบียนเรียน",
  getOverviewDueLabel: () => "ไม่มีกำหนดเวลา",
}));
vi.mock("@/lib/api", () => ({
  api: {
    courses: { list: mocks.coursesList },
    enrollments: { mine: mocks.enrollmentsMine },
    profile: { getSummary: mocks.profileSummary },
    skillGap: { recommendations: mocks.recommendations },
    progress: { overall: mocks.progressOverall },
  },
}));

import CatalogPage from "./page";

const profile = {
  badges: [], points: 0, level: 1, currentLevelThreshold: 0, nextLevelThreshold: 100,
};

describe("CatalogPage states and effective-user queries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(mocks.effective, {
      userId: "employee-1", isPreviewing: false, employees: [], selected: null,
      selectedEmployee: null,
    previewContext: null, employeeListLoading: false, employeeListError: null,
    });
    mocks.coursesList.mockResolvedValue([]);
    mocks.enrollmentsMine.mockResolvedValue([]);
    mocks.profileSummary.mockResolvedValue(profile);
    mocks.recommendations.mockResolvedValue([]);
  });

  it("shows loading without rendering misleading zero statistics", () => {
    mocks.coursesList.mockReturnValue(new Promise(() => {}));
    render(<CatalogPage />);
    expect(screen.getAllByRole("status").some((el) => el.textContent?.includes("กำลังโหลดข้อมูล"))).toBe(true);
    expect(screen.queryByText("แนะนำสำหรับคุณ")).not.toBeInTheDocument();
  });

  it("shows an explicit retryable error instead of an empty catalog", async () => {
    mocks.coursesList.mockRejectedValue(new Error("API 500"));
    render(<CatalogPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("API 500");
    fireEvent.click(screen.getByRole("button", { name: "ลองใหม่" }));
    expect(mocks.effective.retryEmployeeList).toHaveBeenCalled();
  });

  it("queries courses, enrollments, profile and recommendations with one target user", async () => {
    Object.assign(mocks.effective, {
      userId: "target-2", isPreviewing: true, selected: "target-2",
      employees: [{ userId: "target-2", userDisplayName: "Target Two" }],
      selectedEmployee: { userId: "target-2", userDisplayName: "Target Two" },
      previewContext: { viewerName: "Admin Test", subjectName: "Target Two", subjectRoleLabel: "พนักงาน" },
    });
    mocks.coursesList.mockResolvedValue([
      { courseId: "c1", code: "A101", title: "Alpha", hours: 1, tag: "Privacy", level: "101", locked: false },
    ]);
    render(<CatalogPage />);
    expect(await screen.findByText("A101:ยังไม่ได้ลงทะเบียน")).toBeInTheDocument();
    // The impersonation banner itself is now rendered once by AppShell, not
    // per-page (see components/AppShell.test.tsx) — this page only needs to
    // prove it queries data with the impersonated user's id, below.
    expect(mocks.coursesList).toHaveBeenCalledWith("target-2");
    expect(mocks.enrollmentsMine).toHaveBeenCalledWith("target-2");
    expect(mocks.profileSummary).toHaveBeenCalledWith("target-2");
    expect(mocks.recommendations).toHaveBeenCalledWith("target-2");
  });

  it("shows the no-result message after combined search filtering", async () => {
    mocks.coursesList.mockResolvedValue([
      { courseId: "c1", code: "A101", title: "Alpha", hours: 1, tag: "Privacy", level: "101", locked: false },
    ]);
    render(<CatalogPage />);
    await screen.findByText("A101:ยังไม่ได้ลงทะเบียน");
    fireEvent.change(screen.getByLabelText("ค้นหารายวิชา"), { target: { value: "ไม่พบ" } });
    expect(screen.getByText("ไม่พบรายวิชาที่ตรงกับตัวกรอง")).toBeInTheDocument();
    expect(screen.getByText("รายวิชาทั้งหมด (0)")).toBeInTheDocument();
  });

  it("renders authoritative locked state returned for the target user", async () => {
    mocks.coursesList.mockResolvedValue([
      { courseId: "c2", code: "B201", title: "Beta", hours: 2, tag: "Privacy", level: "201", locked: true,
        prerequisiteCourseId: "c1", prerequisiteCourseCode: "A101", prerequisiteCourseTitle: "Alpha" },
    ]);
    render(<CatalogPage />);
    const card = await screen.findByText("B201:ยังไม่ได้ลงทะเบียน");
    expect(card).toHaveAttribute("data-locked", "true");
  });
});