import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import axe from "axe-core";
import type { ProfileSummary } from "@/lib/api";

vi.mock("@/lib/api", () => ({
  api: {
    content: {
      listChapters: vi.fn().mockResolvedValue([{ chapterId: "c1", order: 1 }]),
      listLessons: vi.fn().mockResolvedValue([
        { lessonId: "l1", title: "บทแรก", order: 1, durationMinutes: 10 },
        { lessonId: "l2", title: "บทสอง", order: 2, durationMinutes: 20 },
      ]),
      getLessonProgress: vi.fn().mockResolvedValue(["l1"]),
      getWatchProgress: vi.fn().mockResolvedValue({ watchPercent: 40 }),
    },
  },
}));

import { EmployeeDashboardV2, type EmployeeDashboardV2Props } from "./EmployeeDashboardV2";

const profile = {
  weeklyHoursGoal: 4, weeklyHoursActual: 1, actualLearningHours: 9, videosCompleted: 0, videosTotal: 0,
  points: 150, level: 2, currentLevelThreshold: 100, nextLevelThreshold: 300, badges: [], avgScore: 80, attemptCount: 2, avgPracticalScore: null,
} as ProfileSummary;

const props: EmployeeDashboardV2Props = {
  userId: "u1", greeting: "สวัสดีตอนเช้า", dateText: "วันจันทร์ที่ 19 ตุลาคม 2569", displayName: "สมชาย", subtitle: "เจ้าหน้าที่",
  profile,
  continueCourse: { courseId: "9", code: "NDPP200", title: "การคุ้มครองข้อมูล", progress: 25, awaitingQuiz: false, href: "/learning/9" },
  todos: [{ id: "o", kind: "overdue", label: "เกินกำหนด", title: "NDPP100", detail: "เกินกำหนด 2 วัน", tone: "danger", actionLabel: "เรียนต่อ", href: "/learning/1" }],
  stats: { learningHours: 9, passedCount: 1, totalCount: 3, avgScoreText: "80%", badgesEarned: 0, badgesTotal: 3, levelPct: 25 },
  courseCards: [
    { courseId: "9", code: "NDPP200", hours: 4, title: "การคุ้มครองข้อมูล", progress: 25, status: "in-progress", mandatory: true, href: "/learning/9" },
    { courseId: "1", code: "NDPP100", hours: 2, title: "พื้นฐาน", progress: 100, status: "passed", mandatory: false, href: "/course/1" },
  ],
  pathTitle: "NDPP",
  pathSteps: [
    { courseId: "1", code: "NDPP100", title: "พื้นฐาน", state: "passed" },
    { courseId: "3", code: "NDPP300", title: "ขั้นสูง", state: "locked", reason: "ต้องผ่าน NDPP200 ก่อน" },
  ],
  skills: [{ competencyId: "s1", competencyName: "Privacy", gapScore: 20, proficiencyScore: 60, targetLevel: 80 }],
  skillEmptyText: "ยังไม่ได้ประเมินทักษะ",
  onSaveWeeklyGoal: vi.fn(),
};

describe("EmployeeDashboardV2", () => {
  it("shows the next lesson, with course progress and lesson progress as separate values", async () => {
    render(<EmployeeDashboardV2 {...props} />);
    await waitFor(() => expect(screen.getByText(/บทที่ 2 จาก 2: บทสอง/)).toBeTruthy());
    expect(screen.getByText("ความคืบหน้ารายวิชา")).toBeTruthy();
    expect(screen.getByText("บทนี้ดูไปแล้ว")).toBeTruthy();
    expect(screen.getByText(/เหลือประมาณ 20 นาที/)).toBeTruthy();
  });

  it("lists to-dos, course tabs with counts, the path with the lock reason, and no raw enums", () => {
    const { container } = render(<EmployeeDashboardV2 {...props} />);
    expect(screen.getByText("เกินกำหนด 2 วัน")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "กำลังเรียน (1)" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "จบแล้ว (1)" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "บังคับ (1)" })).toBeTruthy();
    expect(screen.getByText(/ยังล็อก — ต้องผ่าน NDPP200 ก่อน/)).toBeTruthy();
    expect(container.textContent).not.toMatch(/NOT_READY|NOT_CONFIGURED|LOCKED|UNLOCKED|MANAGER/);
  });

  it("puts a space after คุณ only before a Latin name", () => {
    const { rerender } = render(<EmployeeDashboardV2 {...props} displayName="admin Test" />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("สวัสดีตอนเช้า คุณ admin Test");
    rerender(<EmployeeDashboardV2 {...props} displayName="สมชาย" />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("สวัสดีตอนเช้า คุณสมชาย");
  });

  it("has no detectable accessibility violations", async () => {
    const { container } = render(<EmployeeDashboardV2 {...props} />);
    const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });
});
