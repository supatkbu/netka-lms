import { SkillEvidenceSourceService } from "./skill-evidence-source.service";

const repo = (rows: any[]) => ({ find: jest.fn().mockResolvedValue(rows), findBy: jest.fn().mockResolvedValue(rows) }) as any;

describe("SkillEvidenceSourceService.deriveForUser", () => {
  it("keeps the best quiz attempt per course+skill and maps passed courses through course_skill_weights", async () => {
    const quizAttempts = [
      {
        quizAttemptId: "a1",
        courseId: "c1",
        attemptedAt: new Date("2026-09-01"),
        skillBreakdown: [
          { skill: "Networking", subSkill: "", correct: true },
          { skill: "Networking", subSkill: "", correct: false },
        ],
      },
      {
        quizAttemptId: "a2",
        courseId: "c1",
        attemptedAt: new Date("2026-09-10"),
        skillBreakdown: [
          { skill: "Networking", subSkill: "", correct: true },
          { skill: "Networking", subSkill: "", correct: true },
          { skill: "KPI Tracking", subSkill: "", correct: true },
        ],
      },
    ];
    const service = new SkillEvidenceSourceService(
      repo(quizAttempts),
      repo([]),
      repo([]),
      repo([{ enrollmentId: "e1", courseId: "c1", status: "passed", updatedAt: new Date("2026-09-11") }]),
      repo([{ courseId: "c1", titleTh: "เครือข่ายเบื้องต้น" }]),
      repo([{ courseId: "c1", skillName: "Networking", weight: 60 }]),
      { listForUser: jest.fn().mockResolvedValue([]) } as any
    );

    const evidence = await service.deriveForUser("u1");
    const quiz = evidence.filter((e) => e.source === "quiz");
    expect(quiz).toHaveLength(1); // KPI skill filtered out, only best attempt kept
    expect(quiz[0]).toMatchObject({ skillName: "Networking", score: 100, refId: "a2", label: "แบบทดสอบ: เครือข่ายเบื้องต้น" });
    const course = evidence.filter((e) => e.source === "course");
    expect(course).toEqual([expect.objectContaining({ skillName: "Networking", score: 100, weight: 60, refId: "e1" })]);
  });
});
