import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getReport, getCourses, exportXlsx } = vi.hoisted(() => ({
  getReport: vi.fn(),
  getCourses: vi.fn(),
  exportXlsx: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  api: { skillAssessments: { get: getReport, courses: getCourses, exportXlsx } },
}));

import SkillAssessmentPage from "./page";

const report = {
  course: { courseId: "158", code: "SO-TECH-EXAM", title: "แบบทดสอบ SO" },
  summary: { peopleAttempted: 1, passed: 0, failed: 1, passRate: 0, gaps: 1 },
  learners: [{
    quizAttemptId: "a1", userId: "u1", employeeName: "สมชาย ใจดี", email: "somchai@example.com",
    score: 45, passed: false, attemptedAt: "2026-11-27T08:00:00.000Z", tabSwitchCount: 0,
    evidenceAvailable: true, counts: { strong: 0, partial: 0, gap: 1, insufficient: 0 },
    evidence: [{ skill: "Solution Design", subSkill: "Architecture", correct: 0, total: 2, percentage: 0, status: "gap" }],
  }],
  skills: [{ skill: "Solution Design", subSkill: "Architecture", learnersAssessed: 1, averagePercentage: 0, strong: 0, partial: 0, gap: 1, insufficient: 0, gapRate: 100 }],
  attemptsByUser: { u1: [] },
};

describe("SkillAssessmentPage", () => {
  beforeEach(() => {
    getReport.mockReset().mockResolvedValue(report);
    getCourses.mockReset().mockResolvedValue([
      { courseId: "153", code: "PDPA-EXAM", title: "แบบทดสอบ PDPA ประจำปี 2569", attemptCount: 1, evidenceAttemptCount: 0, evidenceAvailable: false },
      { courseId: "158", code: "SO-TECH-EXAM", title: "แบบทดสอบ SO", attemptCount: 1, evidenceAttemptCount: 1, evidenceAvailable: true },
      { courseId: "200", code: "FUTURE", title: "แบบทดสอบวิชาใหม่", attemptCount: 0, evidenceAttemptCount: 0, evidenceAvailable: false },
    ]);
    exportXlsx.mockReset();
  });

  it("shows learner results and skill gaps from the latest attempt", async () => {
    render(<SkillAssessmentPage />);
    expect(await screen.findByText("สมชาย ใจดี")).toBeInTheDocument();
    expect(screen.getByText(/Solution Design: ยังขาด/)).toBeInTheDocument();
    expect(getReport).toHaveBeenCalledWith(expect.objectContaining({ courseId: "153" }));
    expect(screen.getByRole("option", { name: /แบบทดสอบ PDPA/ })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /แบบทดสอบวิชาใหม่/ })).toBeInTheDocument();
    expect(screen.getByText(/ยังไม่มีหลักฐานทักษะระดับข้อสอบ/)).toBeInTheDocument();
  });

  it("can switch to a future catalog course and request its report", async () => {
    render(<SkillAssessmentPage />);
    await screen.findByText("สมชาย ใจดี");
    fireEvent.change(screen.getByLabelText("เลือกแบบทดสอบ"), { target: { value: "200" } });
    await waitFor(() => expect(getReport).toHaveBeenLastCalledWith(expect.objectContaining({ courseId: "200" })));
  });
});
