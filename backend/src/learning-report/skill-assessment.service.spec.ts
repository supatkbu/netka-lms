import { SkillAssessmentService } from "./skill-assessment.service";

describe("SkillAssessmentService", () => {
  const attempts = [
    { quizAttemptId: "a1", userId: "u1", courseId: "158", score: 50, passed: false, attemptedAt: new Date("2026-11-26T01:00:00Z"), skillBreakdown: [{ skill: "Network", subSkill: "DNS", correct: false }, { skill: "Network", subSkill: "DNS", correct: true }] },
    { quizAttemptId: "a2", userId: "u1", courseId: "158", score: 100, passed: true, attemptedAt: new Date("2026-11-27T01:00:00Z"), skillBreakdown: [{ skill: "Network", subSkill: "DNS", correct: true }, { skill: "Network", subSkill: "DNS", correct: true }] },
    { quizAttemptId: "a3", userId: "u2", courseId: "158", score: 0, passed: false, attemptedAt: new Date("2026-11-27T02:00:00Z"), skillBreakdown: null },
  ];

  const service = (
    rows = attempts,
    courses = [{ courseId: "158", code: "SO-TECH-EXAM", titleTh: "SO Exam", status: "published" }],
    quizzes = [{ courseId: "158" }],
  ) => new (SkillAssessmentService as any)(
    { find: jest.fn().mockResolvedValue(rows) },
    { listAllUsers: jest.fn().mockResolvedValue([{ id: "u1", firstName: "Ann", lastName: "One", email: "ann@example.com" }]) },
    { listAll: jest.fn().mockResolvedValue(courses) },
    { find: jest.fn().mockResolvedValue(quizzes) },
  ) as SkillAssessmentService;

  it("lists published quiz courses dynamically with PDPA first and honest evidence counts", async () => {
    const result = await service(
      [
        { ...attempts[0], courseId: "153", skillBreakdown: null },
        { ...attempts[1], courseId: "158" },
      ],
      [
        { courseId: "158", code: "SO-TECH-EXAM", titleTh: "SO Exam", status: "published" },
        { courseId: "153", code: "PDPA-EXAM", titleTh: "แบบทดสอบ PDPA ประจำปี 2569", status: "published" },
        { courseId: "200", code: "FUTURE", titleTh: "Future Exam", status: "published" },
        { courseId: "201", code: "DRAFT", titleTh: "Draft Exam", status: "draft" },
      ],
      [{ courseId: "158" }, { courseId: "153" }, { courseId: "200" }, { courseId: "201" }],
    ).listCourses();

    expect(result.map((course) => course.courseId)).toEqual(["153", "158", "200"]);
    expect(result[0]).toMatchObject({ code: "PDPA-EXAM", attemptCount: 1, evidenceAttemptCount: 0, evidenceAvailable: false });
    expect(result[1]).toMatchObject({ attemptCount: 1, evidenceAttemptCount: 1, evidenceAvailable: true });
    expect(result[2]).toMatchObject({ attemptCount: 0, evidenceAttemptCount: 0, evidenceAvailable: false });
  });

  it("uses the latest attempt per learner and preserves missing evidence", async () => {
    const result = await service().getReport({ courseId: "158" });
    expect(result.summary).toMatchObject({ peopleAttempted: 2, passed: 1, failed: 1, passRate: 50, gaps: 0 });
    expect(result.learners[0]).toMatchObject({ userId: "u1", employeeName: "Ann One", score: 100, evidence: [{ status: "strong" }] });
    expect(result.learners[1]).toMatchObject({ userId: "u2", employeeName: "u2", evidenceAvailable: false });
    expect(result.attemptsByUser.u1).toHaveLength(2);
  });

  it("filters by result, search, date, and evidence status from one attempt set", async () => {
    const result = await service().getReport({ courseId: "158", result: "passed", search: "ann", from: "2026-11-27", to: "2026-11-27", skillStatus: "strong" });
    expect(result.learners.map((row) => row.userId)).toEqual(["u1"]);
    expect(result.summary.peopleAttempted).toBe(1);
    expect(result.skills[0]).toMatchObject({ skill: "Network", subSkill: "DNS", learnersAssessed: 1, strong: 1, gapRate: 0 });
  });

  it("treats date-only filters as Bangkok calendar days", async () => {
    const boundaryAttempts = [
      { ...attempts[0], quizAttemptId: "before-midnight", attemptedAt: new Date("2026-11-27T16:59:59.999Z") },
      { ...attempts[0], quizAttemptId: "after-midnight", userId: "u2", attemptedAt: new Date("2026-11-27T17:00:00.000Z") },
    ];
    const result = await service(boundaryAttempts).getReport({ courseId: "158", from: "2026-11-27", to: "2026-11-27" });
    expect(result.learners.map((row) => row.quizAttemptId)).toEqual(["before-midnight"]);
  });

  it("exports three sheets from the same filtered report", async () => {
    const wb = await service().buildWorkbook({ courseId: "158" });
    expect(wb.worksheets.map((sheet) => sheet.name)).toEqual(["สรุปรายบุคคล", "ผลรายทักษะ", "รายละเอียดแต่ละครั้ง"]);
    expect(wb.getWorksheet("สรุปรายบุคคล")?.rowCount).toBe(3);
    expect(wb.getWorksheet("รายละเอียดแต่ละครั้ง")?.rowCount).toBe(4);
  });
});
