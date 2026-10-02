import { SkillSuggestionService } from "./skill-suggestion.service";

describe("SkillSuggestionService.suggestForDepartment", () => {
  it("collects skills from position targets, mandatory courses, team enrollments and team assessments", async () => {
    const departments = {
      listAllUserDepartments: jest.fn().mockResolvedValue([
        { userId: "u1", department: "Solution", position: "Engineer" },
        { userId: "u2", department: "Solution" },
        { userId: "u9", department: "Sales&Business", position: "Sales" },
      ]),
      getMandatoryCourseIds: jest.fn().mockResolvedValue(["c-mand"]),
      getRuleCourseTargets: jest.fn().mockResolvedValue([{ courseId: "c-rule", deadlineDays: 30 }]),
    } as any;
    const targetRepo = { findBy: jest.fn().mockResolvedValue([{ position: "Engineer", skillName: "Networking" }]) } as any;
    const weightRepo = {
      findBy: jest
        .fn()
        // mandatory courses
        .mockResolvedValueOnce([
          { courseId: "c-mand", skillName: "Linux", weight: 50 },
          { courseId: "c-rule", skillName: "KPI Tracking", weight: 50 },
        ])
        // team-enrolled courses
        .mockResolvedValueOnce([
          { courseId: "c-team", skillName: "Linux", weight: 30 },
          { courseId: "c-team", skillName: "Zero weight", weight: 0 },
        ]),
    } as any;
    const enrollmentRepo = {
      findBy: jest.fn().mockResolvedValue([
        { userId: "u2", courseId: "c-team", status: "in-progress" },
        { userId: "u2", courseId: "c-gone", status: "withdrawn" },
      ]),
    } as any;
    const evaluations = {
      listForUser: jest.fn().mockImplementation(async (id: string) => (id === "u1" ? [{ skillName: "Python" }] : [])),
    } as any;

    const service = new SkillSuggestionService(targetRepo, weightRepo, enrollmentRepo, departments, evaluations);
    const result = await service.suggestForDepartment("Solution");

    expect(targetRepo.findBy).toHaveBeenCalledTimes(1);
    expect(evaluations.listForUser).toHaveBeenCalledTimes(2); // only Solution members
    expect(result).toEqual([
      { skillName: "Networking", sources: ["position_target"] },
      { skillName: "Linux", sources: ["mandatory_course", "team_learning"] },
      { skillName: "Python", sources: ["team_assessed"] },
    ]); // KPI and zero-weight skills excluded
  });
});
