import { describe, expect, it } from "vitest";
import { averagePathProgress, bangkokDateKey, bangkokWeekRange, buildDashboardEnrollments, dashboardCourseHref, deriveDashboardDeadlines, getAllowedViews, profileInitials, safePercent } from "./dashboard-model";

const courses = [
  { courseId: "privacy", title: "Privacy Foundation", code: "PF101" },
  { courseId: "optional", title: "Optional Course", code: "OP101" },
  { courseId: "policy", title: "Policy Course", code: "PC101" },
] as any;

describe("dashboard model", () => {
  it("counts only real application roles and labels admin as four allowed views", () => {
    expect(getAllowedViews(["offline_access", "employee"])).toEqual(["employee"]);
    expect(getAllowedViews(["admin", "uma_authorization"])).toEqual(["employee", "manager", "executive", "admin"]);
  });
  it("uses Bangkok calendar days and a Monday-Sunday week", () => {
    const sundayUtc = new Date("2026-08-23T18:30:00.000Z");
    expect(bangkokDateKey(sundayUtc)).toBe("2026-08-24");
    expect(bangkokWeekRange(sundayUtc)).toEqual({ start: "2026-08-24", end: "2026-08-30" });
  });
  it("keeps mandatory, overdue and calendar consistent by course and assignment IDs", () => {
    const enrollments = [
      { enrollmentId: "e1", assignmentId: "a1", courseId: "privacy", type: "assigned", assignmentType: "mandatory", status: "in-progress", dueDate: "2026-08-23" },
      { enrollmentId: "e2", assignmentId: "a2", courseId: "optional", type: "self", status: "in-progress", dueDate: "2026-08-25" },
      { enrollmentId: "e3", courseId: "policy", type: "assigned", assignedBy: "department-policy", status: "in-progress" },
    ] as any;
    const model = buildDashboardEnrollments(enrollments, courses, new Date("2026-08-24T05:00:00Z"));
    const derived = deriveDashboardDeadlines(model.items);
    expect(derived.mandatory.map((item) => item.identityKey)).toEqual(["privacy:a1", "policy:e3"]);
    expect(derived.overdue.map((item) => item.identityKey)).toEqual(["privacy:a1"]);
    expect(derived.calendar.find((event) => event.courseId === "privacy")).toMatchObject({ assignmentId: "a1", category: "mandatory", overdue: true });
    expect(derived.calendar.find((event) => event.courseId === "optional")?.typeLabel).toBe("รายวิชาที่เลือกเรียน");
  });
  it("never returns NaN or an out-of-range level percentage", () => {
    expect(safePercent(Number.NaN, 0, 0)).toBe(100);
    expect(safePercent(-10, 0, 100)).toBe(0);
    expect(safePercent(150, 0, 100)).toBe(100);
  });
  it("routes dashboard course CTAs to learning until passed, then course detail", () => {
    expect(dashboardCourseHref("privacy/id", "in-progress")).toBe("/learning/privacy%2Fid");
    expect(dashboardCourseHref("privacy/id", "passed")).toBe("/course/privacy%2Fid");
  });
  it("calculates one path-progress rule for empty, zero, decimal, partial and complete paths", () => {
    expect(averagePathProgress([])).toBeNull();
    expect(averagePathProgress([0, 0])).toBe(0);
    expect(averagePathProgress([12.4, 37.6])).toBe(25);
    expect(averagePathProgress([100, 0, 50])).toBe(50);
    expect(averagePathProgress([100, 100])).toBe(100);
  });
  it("creates accessible avatar initials for English and Thai names", () => {
    expect(profileInitials("admin Test")).toBe("AT");
    expect(profileInitials("สมชาย ใจดี")).toBe("สใ");
    expect(profileInitials("")).toBe("?");
  });
});
