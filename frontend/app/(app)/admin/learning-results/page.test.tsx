import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ list: vi.fn(), exportXlsx: vi.fn(), events: vi.fn() }));

vi.mock("@/lib/api", () => ({
  api: { learningResults: { list: mocks.list, exportXlsx: mocks.exportXlsx }, quiz: { events: mocks.events } },
}));

import AdminLearningResultsPage from "./page";

const response = {
  rows: [
    {
      userId: "u1", employeeName: "สมชาย ใจดี", email: "somchai@example.com", department: "IT Support",
      courseId: "10", courseTitle: "Privacy", enrollmentType: "self", status: "in-progress", progressPercent: 40,
      enrolledAt: "2026-09-01T00:00:00Z", attemptsCount: 0, exam: "not-attempted",
    },
  ],
  summary: { employees: 1, enrollments: 1, passed: 0, inProgress: 1, overdue: 0, examPassed: 0, examFailed: 0 },
  options: {
    departments: ["IT Support"],
    courses: [{ courseId: "10", title: "Privacy" }],
    employees: [
      { userId: "u1", name: "สมชาย ใจดี", department: "IT Support" },
      { userId: "u2", name: "สมหญิง รักเรียน" },
    ],
  },
};

describe("AdminLearningResultsPage individual search", () => {
  beforeEach(() => {
    mocks.list.mockReset().mockResolvedValue(response);
  });
  afterEach(() => vi.useRealTimers());

  it("debounces the name/email search into a single q query", async () => {
    render(<AdminLearningResultsPage />);
    await screen.findAllByText("สมชาย ใจดี");
    vi.useFakeTimers();
    const box = screen.getByLabelText("ค้นหาพนักงานด้วยชื่อหรืออีเมล");
    fireEvent.change(box, { target: { value: "som" } });
    fireEvent.change(box, { target: { value: "somchai" } });
    await act(async () => {
      vi.advanceTimersByTime(400);
    });
    vi.useRealTimers();
    await waitFor(() => expect(mocks.list).toHaveBeenLastCalledWith(expect.objectContaining({ q: "somchai" })));
    expect(mocks.list.mock.calls.filter(([q]) => q.q === "som")).toHaveLength(0);
  });

  it("filters to one employee picked from the search dropdown", async () => {
    render(<AdminLearningResultsPage />);
    await screen.findAllByText("สมชาย ใจดี");
    const box = screen.getByLabelText("ค้นหาพนักงานด้วยชื่อหรืออีเมล");
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "สมหญิง" } });
    const opts = within(screen.getByRole("listbox", { name: "รายชื่อพนักงาน" })).getAllByRole("option");
    expect(opts).toHaveLength(1);
    fireEvent.click(opts[0]);
    expect(box).toHaveValue("สมหญิง รักเรียน");
    await waitFor(() => expect(mocks.list).toHaveBeenLastCalledWith(expect.objectContaining({ userId: "u2" })));
    await new Promise((r) => setTimeout(r, 400));
    expect(mocks.list).toHaveBeenLastCalledWith(expect.not.objectContaining({ q: expect.anything() }));
  });

  it("matches the dropdown by email too", async () => {
    mocks.list.mockResolvedValue({
      ...response,
      options: { ...response.options, employees: [{ userId: "u1", name: "สมชาย ใจดี", email: "somchai@example.com" }, response.options.employees[1]] },
    });
    render(<AdminLearningResultsPage />);
    await screen.findAllByText("สมชาย ใจดี");
    const box = screen.getByLabelText("ค้นหาพนักงานด้วยชื่อหรืออีเมล");
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "somchai@" } });
    expect(within(screen.getByRole("listbox", { name: "รายชื่อพนักงาน" })).getAllByRole("option").map((o) => o.textContent)).toEqual([expect.stringContaining("สมชาย ใจดี")]);
  });
});

describe("AdminLearningResultsPage exam integrity", () => {
  it("shows the exam-check level and counts, and opens the event log", async () => {
    mocks.events.mockReset().mockResolvedValue([
      { eventId: "e1", type: "tab_hidden", counted: true, occurredAt: "2026-11-23T07:00:00Z", detail: "" },
      { eventId: "e2", type: "window_blur", counted: false, occurredAt: "2026-11-23T07:00:01Z", detail: "สั้นกว่า 3 วินาที (ไม่นับ)" },
    ]);
    mocks.list.mockReset().mockResolvedValue({
      ...response,
      rows: [{ ...response.rows[0], examIntegrity: { tabSwitches: 3, fullscreenExits: 1, copyAttempts: 2, multiScreen: true, events: 9, level: "review" } }],
    });
    render(<AdminLearningResultsPage />);
    await screen.findAllByText("สมชาย ใจดี");
    expect(screen.getByText("ควรทบทวน")).toBeTruthy();
    expect(screen.getByText(/ออกจากหน้าจอ 3 · ออกจากเต็มจอ 1 · คัดลอก\/จับภาพ 2 · ต่อหลายจอ/)).toBeTruthy();
    fireEvent.click(screen.getByText("ดูบันทึก"));
    await screen.findByText("ซ่อนแท็บ");
    expect(screen.getByText("ไม่นับ")).toBeTruthy();
    expect(mocks.events).toHaveBeenCalledWith("10", "u1");
  });

  it("shows a dash when a row has no exam events", async () => {
    mocks.list.mockReset().mockResolvedValue(response);
    render(<AdminLearningResultsPage />);
    await screen.findAllByText("สมชาย ใจดี");
    expect(screen.queryByText("ดูบันทึก")).toBeNull();
  });
});
