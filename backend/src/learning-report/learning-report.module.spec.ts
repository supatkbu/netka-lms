import ExcelJS = require("exceljs");
import { LearningReportService } from "./learning-report.module";

const repo = (rows: any[]) => ({ find: jest.fn().mockResolvedValue(rows) });

function build(overrides: Partial<Record<string, any[]>> = {}) {
  const enrollments = overrides.enrollments ?? [
    { userId: "u1", courseId: "10", type: "assigned", assignmentType: "mandatory", status: "in-progress", progressPercent: 40, dueDate: "2026-09-01", createdAt: new Date("2026-08-01T00:00:00Z") },
    { userId: "u1", courseId: "20", type: "self", status: "passed", progressPercent: 90, createdAt: new Date("2026-09-15T00:00:00Z") },
    { userId: "u2", courseId: "10", type: "self", status: "in-progress", progressPercent: 10, createdAt: new Date("2026-09-20T00:00:00Z"), userDisplayName: "Fallback Name" },
    { userId: "14ca8ec8-ec4a-4f72-8af2-8691794368c2", courseId: "10", type: "self", status: "passed", createdAt: new Date() },
    // account since deleted from Keycloak, no stored display name
    { userId: "61a1dad8-0000-0000-0000-000000000000", courseId: "10", type: "assigned", status: "in-progress", createdAt: new Date("2026-08-20T00:00:00Z") },
  ];
  // DESC by attemptedAt, as the real query orders them
  const attempts = overrides.attempts ?? [
    { userId: "u1", courseId: "20", score: 60, passed: false, attemptedAt: new Date("2026-09-20T00:00:00Z") },
    { userId: "u1", courseId: "20", score: 90, passed: true, attemptedAt: new Date("2026-09-18T00:00:00Z") },
    { userId: "u2", courseId: "10", score: 50, passed: false, attemptedAt: new Date("2026-09-25T00:00:00Z") },
  ];
  const quizzes = overrides.quizzes ?? [
    { courseId: "10", passScore: 80, keepBestScore: false },
    { courseId: "20", passScore: 70, keepBestScore: true },
  ];
  const certificates = overrides.certificates ?? [
    { userId: "u1", courseId: "20", certificateNumber: "OLD", issuedAt: new Date("2026-09-01"), revoked: true },
    { userId: "u1", courseId: "20", certificateNumber: "NKA-1", issuedAt: new Date("2026-09-19"), revoked: false },
  ];
  const courses = { listAll: jest.fn().mockResolvedValue([
    { courseId: "10", title: "Privacy", titleTh: "ความเป็นส่วนตัว", code: "P101" },
    { courseId: "20", title: "Security", code: "S101" },
  ]) };
  const departments = { listAllUserDepartments: jest.fn().mockResolvedValue([
    { userId: "u1", department: "Project Delivery", position: "Engineer" },
    { userId: "u2", department: "IT Support" },
  ]) };
  const keycloak = { listAllUsers: jest.fn().mockResolvedValue(overrides.keycloakUsers ?? [
    { id: "u1", username: "u1", firstName: "สมชาย", lastName: "ใจดี", email: "u1@example.com" },
    { id: "u2", username: "somying.k" },
  ]) };
  return new LearningReportService(
    repo(enrollments) as any,
    repo(attempts) as any,
    repo(quizzes) as any,
    repo(certificates) as any,
    courses as any,
    departments as any,
    keycloak as any,
    repo(overrides.chapters ?? []) as any,
    repo(overrides.lessons ?? []) as any,
    repo(overrides.lessonProgress ?? []) as any
  );
}

const NOW = new Date("2026-10-01T05:00:00Z");

describe("LearningReportService", () => {
  it("builds one row per enrollment with effective exam result and excludes analytics-excluded users", async () => {
    const { rows, summary } = await build().getResults({}, NOW);
    expect(rows).toHaveLength(3);
    const byKey = Object.fromEntries(rows.map((r) => [`${r.userId}:${r.courseId}`, r]));

    expect(byKey["u1:10"]).toMatchObject({ employeeName: "สมชาย ใจดี", email: "u1@example.com", courseTitle: "ความเป็นส่วนตัว", status: "overdue", exam: "not-attempted", attemptsCount: 0 });
    // keepBestScore course: passed once -> still passed after a failed retake
    expect(byKey["u1:20"]).toMatchObject({ status: "passed", progressPercent: 100, exam: "passed", latestScore: 60, bestScore: 90, attemptsCount: 2, certificateNumber: "NKA-1" });
    expect(byKey["u2:10"]).toMatchObject({ employeeName: "somying.k", department: "IT Support", exam: "failed", passScore: 80 });
    expect(summary).toMatchObject({ employees: 2, enrollments: 3, passed: 1, overdue: 1, inProgress: 1, examPassed: 1, examFailed: 1 });
  });

  it("reports per-attempt pass/fail counts so failed retakes are not hidden by the latest-result view", async () => {
    // u1/20 passed once but also failed once; u2/10 failed once -> latest-result view says 1/1,
    // attempt view says 1 passed / 2 failed (same definition as the executive dashboard).
    const { summary } = await build().getResults({}, NOW);
    expect(summary).toMatchObject({ examPassed: 1, examFailed: 1, attempts: 3, attemptsPassed: 1, attemptsFailed: 2, attemptPassRate: 33.3 });
  });

  it("applies department, course, status, exam and date filters", async () => {
    const svc = build();
    expect((await svc.getResults({ department: "IT Support" }, NOW)).rows.map((r) => r.userId)).toEqual(["u2"]);
    expect((await svc.getResults({ courseId: "20" }, NOW)).rows).toHaveLength(1);
    expect((await svc.getResults({ status: "overdue" }, NOW)).rows.map((r) => r.courseId)).toEqual(["10"]);
    expect((await svc.getResults({ exam: "failed" }, NOW)).rows.map((r) => r.userId)).toEqual(["u2"]);
    expect((await svc.getResults({ from: "2026-09-01", to: "2026-09-15" }, NOW)).rows.map((r) => r.courseId)).toEqual(["20"]);
    expect((await svc.getResults({ dateField: "attempted", from: "2026-09-21" }, NOW)).rows.map((r) => r.userId)).toEqual(["u2"]);
  });

  it("searches a single employee by name, email or userId", async () => {
    const svc = build();
    expect((await svc.getResults({ q: "สมชาย" }, NOW)).rows.map((r) => r.userId)).toEqual(["u1", "u1"]);
    expect((await svc.getResults({ q: "U1@EXAMPLE" }, NOW)).rows).toHaveLength(2);
    expect((await svc.getResults({ q: "somying" }, NOW)).rows.map((r) => r.userId)).toEqual(["u2"]);
    expect((await svc.getResults({ userId: "u2" }, NOW)).rows.map((r) => r.courseId)).toEqual(["10"]);
    expect((await svc.getResults({ q: "ไม่มีคนนี้" }, NOW)).rows).toHaveLength(0);
    const { options } = await svc.getResults({ q: "สมชาย" }, NOW);
    expect(options.employees.map((e) => e.userId).sort()).toEqual(["u1", "u2"]);
  });

  it("drops enrollments of accounts no longer in Keycloak and never shows a raw userId as the name", async () => {
    const { rows } = await build().getResults({}, NOW);
    expect(rows.some((r) => r.userId.startsWith("61a1dad8"))).toBe(false);
    expect(rows.every((r) => r.employeeName !== r.userId)).toBe(true);
  });

  it("keeps every row with a stored or placeholder name when the Keycloak lookup returns nothing", async () => {
    const { rows } = await build({ keycloakUsers: [] }).getResults({}, NOW);
    expect(rows).toHaveLength(4);
    expect(rows.find((r) => r.userId === "u2")?.employeeName).toBe("Fallback Name");
    expect(rows.find((r) => r.userId.startsWith("61a1dad8"))?.employeeName).toBe("(ไม่พบชื่อ)");
  });

  it("does not mark an enrollment overdue on its due date itself", async () => {
    const svc = build({ enrollments: [{ userId: "u1", courseId: "10", type: "assigned", status: "in-progress", dueDate: "2026-10-01", createdAt: new Date() }] });
    expect((await svc.getResults({}, NOW)).rows[0].status).toBe("in-progress");
  });

  it("computes in-progress percent from completed lessons, never below the stored value", async () => {
    const svc = build({
      enrollments: [
        { userId: "u1", courseId: "10", type: "self", status: "in-progress", progressPercent: null, createdAt: new Date() },
        { userId: "u2", courseId: "10", type: "self", status: "in-progress", progressPercent: 80, createdAt: new Date() },
      ],
      chapters: [{ chapterId: "c1", courseId: "10" }],
      lessons: [{ lessonId: "l1", chapterId: "c1" }, { lessonId: "l2", chapterId: "c1" }, { lessonId: "l3", chapterId: "c1" }, { lessonId: "l4", chapterId: "c1" }],
      lessonProgress: [
        { userId: "u1", courseId: "10", lessonId: "l1" },
        { userId: "u1", courseId: "10", lessonId: "l1" },
        { userId: "u1", courseId: "10", lessonId: "l2" },
        { userId: "u2", courseId: "10", lessonId: "l1" },
      ],
    });
    const byUser = Object.fromEntries((await svc.getResults({}, NOW)).rows.map((r) => [r.userId, r.progressPercent]));
    expect(byUser).toEqual({ u1: 50, u2: 80 });
  });

  it("exports an xlsx workbook with a detail sheet and a summary sheet", async () => {
    const wb = await build().buildWorkbook({});
    const buf = await wb.xlsx.writeBuffer();
    const reread = new ExcelJS.Workbook();
    await reread.xlsx.load(buf as ArrayBuffer);
    const detail = reread.getWorksheet("ผลการเรียนรายบุคคล");
    expect(detail.rowCount).toBe(4);
    expect(detail.getRow(1).getCell(1).value).toBe("ชื่อพนักงาน");
    const statuses = [2, 3, 4].map((i) => detail.getRow(i).getCell(8).value);
    expect(statuses).toEqual(expect.arrayContaining(["เกินกำหนด", "ผ่าน", "กำลังเรียน"]));
    expect(reread.getWorksheet("สรุป")).toBeDefined();
  });
});
