import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ list: vi.fn(), exportXlsx: vi.fn() }));

vi.mock("@/lib/api", () => ({
  api: { learningResults: { list: mocks.list, exportXlsx: mocks.exportXlsx } },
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

  it("filters to one employee picked from the dropdown", async () => {
    render(<AdminLearningResultsPage />);
    await screen.findByRole("option", { name: /สมหญิง รักเรียน/ });
    fireEvent.change(screen.getByLabelText("พนักงาน"), { target: { value: "u2" } });
    await waitFor(() => expect(mocks.list).toHaveBeenLastCalledWith(expect.objectContaining({ userId: "u2" })));
  });
});
