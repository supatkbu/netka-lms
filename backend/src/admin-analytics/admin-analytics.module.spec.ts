import { AdminAnalyticsService } from "./admin-analytics.module";

const NOW = new Date("2026-10-06T05:00:00Z"); // 12:00 Bangkok
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
const repo = (rows: unknown[]) => ({ find: jest.fn().mockResolvedValue(rows) });

function build(over: Partial<Record<string, unknown[]>> = {}) {
  const enrollments = over.enrollments ?? [
    // u1: assigned, passed
    { userId: "u1", userDisplayName: "One", courseId: "c1", type: "assigned", assignmentType: "mandatory", status: "passed", progressPercent: 100, dueDate: "2026-10-20", createdAt: daysAgo(40), updatedAt: daysAgo(10) },
    // u2: assigned, overdue, never started
    { userId: "u2", userDisplayName: "Two", courseId: "c1", type: "assigned", assignmentType: "mandatory", status: "in-progress", progressPercent: 0, dueDate: "2026-10-01", createdAt: daysAgo(30), updatedAt: daysAgo(30) },
    // u3: self-enrolled, learning recently
    { userId: "u3", userDisplayName: "Three", courseId: "c1", type: "self", assignmentType: null, status: "in-progress", progressPercent: 50, createdAt: daysAgo(5), updatedAt: daysAgo(1) },
    // excluded analytics account — must never show up
    { userId: "28cde71b-c2d6-417a-a91f-014b1b6b695d", courseId: "c1", type: "self", status: "in-progress", createdAt: daysAgo(3), updatedAt: daysAgo(3) },
  ];
  const attempts = over.attempts ?? [
    { userId: "u1", courseId: "c1", score: 60, passed: false, attemptedAt: daysAgo(12), skillBreakdown: [{ skill: "Privacy", subSkill: "Consent", correct: false }] },
    { userId: "u1", courseId: "c1", score: 90, passed: true, attemptedAt: daysAgo(10), skillBreakdown: [{ skill: "Privacy", subSkill: "Consent", correct: true }] },
  ];
  const service = new AdminAnalyticsService(
    repo(enrollments) as any,
    repo(attempts) as any,
    repo([{ courseId: "c1", passScore: 80 }]) as any,
    repo([{ userId: "u1", courseId: "c1", issuedAt: daysAgo(10), revoked: false }]) as any,
    repo([
      { chapterId: "ch1", courseId: "c1", title: "บทที่ 1", order: 1 },
      { chapterId: "ch2", courseId: "c1", title: "บทที่ 2", order: 2 },
    ]) as any,
    repo([
      { lessonId: "l1", chapterId: "ch1" },
      { lessonId: "l2", chapterId: "ch2" },
    ]) as any,
    repo([
      { userId: "u1", lessonId: "l1", chapterId: "ch1", courseId: "c1", completedAt: daysAgo(20) },
      { userId: "u1", lessonId: "l2", chapterId: "ch2", courseId: "c1", completedAt: daysAgo(15) },
      { userId: "u3", lessonId: "l1", chapterId: "ch1", courseId: "c1", completedAt: daysAgo(2) },
    ]) as any,
    repo([{ userId: "u3", learningDate: "2026-10-04", seconds: 7200, updatedAt: daysAgo(2) }]) as any,
    repo([{ userId: "u2", lastSeenAt: daysAgo(1) }]) as any,
    {
      listAll: jest.fn().mockResolvedValue([
        { courseId: "c1", code: "PDPA101", title: "PDPA", status: "published", tag: "PDPA" },
        { courseId: "c2", code: "NEW101", title: "New course", status: "published", tag: "NEW" },
      ]),
    } as any,
    {
      listAllUserDepartments: jest.fn().mockResolvedValue([
        { userId: "u1", department: "R&D" },
        { userId: "u2", department: "R&D" },
      ]),
    } as any,
    {
      listAllUsers: jest.fn().mockResolvedValue([
        { id: "u1", firstName: "One", enabled: true },
        { id: "u2", firstName: "Two", enabled: true },
        { id: "u3", firstName: "Three", enabled: true },
        { id: "u4", firstName: "Four", enabled: true },
        { id: "gone", firstName: "Disabled", enabled: false },
        { id: "28cde71b-c2d6-417a-a91f-014b1b6b695d", firstName: "admin", enabled: true },
      ]),
    } as any
  );
  return service;
}

describe("AdminAnalyticsService", () => {
  it("counts enabled, non-excluded employees and keeps people without a department", async () => {
    const r = await build().getAnalytics({ dateRange: "last-month" }, NOW);
    expect(r.overview.kpis.employees.value).toBe(4);
    expect(r.people.rows.map((p) => p.userId).sort()).toEqual(["u1", "u2", "u3", "u4"]);
    expect(r.people.rows.find((p) => p.userId === "u3")!.department).toBe("ไม่ระบุแผนก");
    expect(r.options.departments).toEqual(expect.arrayContaining(["R&D", "ไม่ระบุแผนก"]));
  });

  it("computes overview KPIs over the selected window", async () => {
    const r = await build().getAnalytics({ dateRange: "last-month" }, NOW);
    const k = r.overview.kpis;
    expect(k.examAttempts.value).toBe(2);
    expect(k.examPassRate.value).toBe(50);
    expect(k.completions.value).toBe(1);
    expect(k.certificates.value).toBe(1);
    expect(k.learningHours.value).toBe(2);
    expect(k.activeLearners.value).toBe(2); // u1 (exams, lessons) + u3
    expect(r.overview.monthly).toHaveLength(12);
    expect(r.overview.monthly[11].month).toBe("2026-10");
  });

  it("flags overdue, never-started assigned work and ranks it first", async () => {
    const r = await build().getAnalytics({}, NOW);
    expect(r.compliance.summary).toMatchObject({ required: 2, passed: 1, overdue: 1, rate: 50 });
    expect(r.compliance.items).toHaveLength(1);
    expect(r.compliance.items[0]).toMatchObject({ userId: "u2", status: "overdue", mandatory: true });
    expect(r.compliance.departments.find((d) => d.department === "R&D")).toMatchObject({ required: 2, passed: 1, overdue: 1 });
  });

  it("classifies each person's learning activity", async () => {
    const r = await build().getAnalytics({}, NOW);
    const act = Object.fromEntries(r.people.rows.map((p) => [p.userId, p.activity]));
    expect(act).toEqual({ u1: "completed", u2: "not-started", u3: "active", u4: "no-enrollment" });
    expect(r.people.rows.find((p) => p.userId === "u2")!.lastSeenAt).toEqual(daysAgo(1));
  });

  it("reports course quality including zero-learner courses, chapter funnel and weak skills", async () => {
    const r = await build({
      attempts: Array.from({ length: 5 }, (_, i) => ({
        userId: "u1",
        courseId: "c1",
        score: 50,
        passed: false,
        attemptedAt: daysAgo(10 + i),
        skillBreakdown: [{ skill: "Privacy", subSkill: "Consent", correct: i === 0 }],
      })),
    }).getAnalytics({ dateRange: "last-month" }, NOW);
    const c1 = r.courses.rows.find((c) => c.courseId === "c1")!;
    expect(c1).toMatchObject({ learners: 3, passed: 1, attempts: 5, passRate: 0, firstAttemptPassRate: 0 });
    expect(c1.flags).toContain("อัตราสอบผ่านต่ำ");
    expect(c1.chapters.map((ch) => [ch.started, ch.completed])).toEqual([[2, 2], [1, 1]]);
    expect(c1.biggestDropChapter).toBe("บทที่ 1");
    const c2 = r.courses.rows.find((c) => c.courseId === "c2")!;
    expect(c2.learners).toBe(0);
    expect(c2.flags).toEqual(expect.arrayContaining(["ยังไม่มีผู้เรียน", "ไม่มีแบบทดสอบ"]));
    expect(r.courses.zeroLearnerCount).toBe(1);
    expect(r.courses.weakSkills[0]).toMatchObject({ skill: "Privacy", answered: 5, wrong: 4, wrongRate: 80 });
  });

  it("narrows everything to one department", async () => {
    const r = await build().getAnalytics({ department: "R&D" }, NOW);
    expect(r.people.rows.map((p) => p.userId).sort()).toEqual(["u1", "u2"]);
    expect(r.options.departments).toContain("ไม่ระบุแผนก");
  });

  it("exports one workbook with a sheet per section", async () => {
    const wb = await build().buildWorkbook({});
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      "สรุป",
      "แนวโน้มรายเดือน",
      "Compliance แผนก",
      "งานมอบหมายที่ค้าง",
      "คุณภาพรายวิชา",
      "หัวข้อที่ตอบผิดบ่อย",
      "รายบุคคล",
    ]);
    expect(wb.getWorksheet("รายบุคคล")!.rowCount).toBe(5);
  });
});
