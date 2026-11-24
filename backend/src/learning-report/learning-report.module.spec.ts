import ExcelJS = require("exceljs");
import { LearningReportService, firstPassedAt, formatDateTimeThai } from "./learning-report.module";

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
  const courses = { listAll: jest.fn().mockResolvedValue(overrides.courses ?? [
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
  const pdpaCourse = { courseId: "139", code: "PDPA-EXAM-2569", title: "แบบทดสอบ PDPA ประจำปี 2569", status: "published" };

  it("lists a published PDPA exam before employee enrollments exist without fabricating result rows", async () => {
    const result = await build({ courses: [pdpaCourse], enrollments: [], attempts: [] }).getResults({ courseId: "139" }, NOW);
    expect(result.options.courses).toContainEqual({ courseId: "139", title: "PDPA-EXAM-2569 — แบบทดสอบ PDPA ประจำปี 2569" });
    expect(result.rows).toEqual([]);
    expect(result.summary.enrollments).toBe(0);
  });

  it("keeps enrolled courses in the filter while omitting unrelated drafts and deduplicating published courses", async () => {
    const result = await build({ courses: [pdpaCourse, { courseId: "999", title: "Unreleased", status: "draft" }] }).getResults({}, NOW);
    expect(result.options.courses.map(c => c.courseId).sort()).toEqual(["10", "139", "20"]);
  });

  it("includes actual PDPA employee exam results in the report and Excel", async () => {
    const svc = build({
      courses: [pdpaCourse],
      enrollments: [{ userId: "u1", courseId: "139", type: "self", status: "passed", createdAt: NOW }],
      attempts: [{ userId: "u1", courseId: "139", score: 80, passed: true, attemptedAt: NOW }],
      quizzes: [{ courseId: "139", passScore: 75, keepBestScore: false }],
    });
    const result = await svc.getResults({ courseId: "139" }, NOW);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({ courseCode: "PDPA-EXAM-2569", exam: "passed", latestScore: 80, attemptsCount: 1, passScore: 75 });
    expect(result.options.courses.filter(c => c.courseId === "139")).toHaveLength(1);
    const workbook = await svc.buildWorkbook({ courseId: "139" });
    expect(workbook.getWorksheet("ผลการเรียนรายบุคคล")!.getRow(2).getCell(5).value).toBe("PDPA-EXAM-2569");
  });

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
  it.each([
    ["2026-11-19T07:35:00Z", "19/11/2569 14:35"],
    ["2026-11-19T18:05:00Z", "20/11/2569 01:05"],
    ["2026-12-31T18:05:00Z", "01/01/2570 01:05"],
  ])("exports latest exam time %s in Bangkok time, matching passed time", async (iso, expected) => {
    const svc = build({
      enrollments: [{ userId: "u1", courseId: "10", type: "self", status: "passed", createdAt: NOW }],
      attempts: [{ userId: "u1", courseId: "10", score: 90, passed: true, attemptedAt: new Date(iso) }],
    });
    const wb = await svc.buildWorkbook({});
    const reread = new ExcelJS.Workbook();
    await reread.xlsx.load((await wb.xlsx.writeBuffer()) as ArrayBuffer);
    const row = reread.getWorksheet("ผลการเรียนรายบุคคล")!.getRow(2);
    expect(row.getCell(17).value).toBe(expected);
    expect(row.getCell(20).value).toBe(expected);
  });

  it("leaves latest exam time blank for employees who have not taken the exam", async () => {
    const wb = await build({ attempts: [] }).buildWorkbook({});
    const reread = new ExcelJS.Workbook();
    await reread.xlsx.load((await wb.xlsx.writeBuffer()) as ArrayBuffer);
    expect(reread.getWorksheet("ผลการเรียนรายบุคคล")!.getRow(2).getCell(17).value).toBeNull();
  });
  describe("passedAt (วัน-เวลาที่สอบผ่าน = attemptedAt ครั้งแรกที่ passed)", () => {
    const att = (passed: boolean, iso: string, courseId = "10", userId = "u1") => ({ userId, courseId, score: passed ? 90 : 40, passed, attemptedAt: new Date(iso) });
    const rowOf = async (attempts: any[]) =>
      (await build({ attempts, enrollments: [{ userId: "u1", courseId: "10", type: "self", status: "in-progress", createdAt: new Date("2026-08-01T00:00:00Z") }] }).getResults({}, NOW)).rows[0];

    it("ผ่านครั้งแรก", async () => {
      const r = await rowOf([att(true, "2026-09-01T07:35:00Z")]);
      expect(r.passedAt).toEqual(new Date("2026-09-01T07:35:00Z"));
    });
    it("ตกก่อนแล้วผ่านทีหลัง ใช้ครั้งผ่านครั้งแรก ไม่ใช่ครั้งล่าสุด (input เรียง DESC เหมือนจริง)", async () => {
      const r = await rowOf([att(true, "2026-09-10T00:00:00Z"), att(true, "2026-09-05T00:00:00Z"), att(false, "2026-09-02T00:00:00Z")]);
      expect(r.passedAt).toEqual(new Date("2026-09-05T00:00:00Z"));
      expect(r.lastAttemptAt).toEqual(new Date("2026-09-10T00:00:00Z"));
    });
    it("ไม่เคยผ่านหรือไม่เคยสอบ = ว่าง", async () => {
      expect((await rowOf([att(false, "2026-09-02T00:00:00Z")])).passedAt).toBeUndefined();
      expect((await rowOf([])).passedAt).toBeUndefined();
      expect(firstPassedAt([])).toBeUndefined();
    });
    it("ฟิลด์เดิมและสรุปยอดไม่เปลี่ยนจากการเพิ่ม passedAt", async () => {
      const { rows, summary } = await build().getResults({}, NOW);
      const u1 = rows.find((r) => r.userId === "u1" && r.courseId === "20")!;
      expect(u1).toMatchObject({ exam: "passed", latestScore: 60, bestScore: 90, attemptsCount: 2, lastAttemptAt: new Date("2026-09-20T00:00:00Z") });
      expect(u1.passedAt).toEqual(new Date("2026-09-18T00:00:00Z"));
      expect(rows.find((r) => r.userId === "u2")!.passedAt).toBeUndefined();
      expect(summary).toMatchObject({ employees: 2, enrollments: 3, examPassed: 1, examFailed: 1, attempts: 3, attemptsPassed: 1, attemptsFailed: 2, attemptPassRate: 33.3 });
      // ตัวกรองวันที่สอบล่าสุดยังใช้ lastAttemptAt เหมือนเดิม
      expect((await build().getResults({ dateField: "attempted", from: "2026-09-21" }, NOW)).rows.map((r) => r.userId)).toEqual(["u2"]);
    });
    it("แสดงเวลาไทย dd/mm/พ.ศ. HH:mm และข้ามวัน", () => {
      expect(formatDateTimeThai(new Date("2026-11-19T07:35:00Z"))).toBe("19/11/2569 14:35");
      // 16:30Z = 23:30 ไทยวันเดียวกัน
      expect(formatDateTimeThai(new Date("2026-11-19T16:30:00Z"))).toBe("19/11/2569 23:30");
      // 17:05Z = 00:05 ไทยของวันถัดไป (ข้ามวัน/ข้ามเดือน/ข้ามปี)
      expect(formatDateTimeThai(new Date("2026-11-19T17:05:00Z"))).toBe("20/11/2569 00:05");
      expect(formatDateTimeThai(new Date("2026-12-31T17:00:00Z"))).toBe("01/01/2570 00:00");
      expect(formatDateTimeThai(undefined)).toBe("-");
      expect(formatDateTimeThai("not a date")).toBe("-");
    });
    it("Excel: เพิ่มคอลัมน์ท้ายสุด คอลัมน์เดิมไม่เลื่อน", async () => {
      const wb = await build().buildWorkbook({});
      const reread = new ExcelJS.Workbook();
      await reread.xlsx.load((await wb.xlsx.writeBuffer()) as ArrayBuffer);
      const detail = reread.getWorksheet("ผลการเรียนรายบุคคล")!;
      const headers = detail.getRow(1).values as any[];
      expect(headers.slice(1)).toEqual([
        "ชื่อพนักงาน", "อีเมล", "แผนก", "ตำแหน่ง", "รหัสคอร์ส", "คอร์ส", "ประเภทการลงทะเบียน", "สถานะการเรียน", "ความคืบหน้า (%)",
        "วันที่ลงทะเบียน", "กำหนดส่ง", "จำนวนครั้งที่สอบ", "คะแนนล่าสุด (%)", "คะแนนสูงสุด (%)", "เกณฑ์ผ่าน (%)", "ผลสอบ",
        "วันที่สอบล่าสุด", "เลขที่ใบรับรอง", "วันที่ออกใบรับรอง", "วัน-เวลาที่สอบผ่าน",
        "ผลตรวจการสอบ", "ออกจากหน้าจอ (ครั้ง)", "ออกจากเต็มจอ (ครั้ง)", "คัดลอก/จับภาพ (ครั้ง)", "ต่อหลายจอ",
      ]);
      const passedRow = [2, 3, 4].map((i) => detail.getRow(i)).find((r) => r.getCell(18).value === "NKA-1")!;
      expect(passedRow.getCell(20).value).toBe("18/09/2569 07:00");
    });
  });
});
