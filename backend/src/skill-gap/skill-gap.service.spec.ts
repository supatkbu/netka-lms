import { SkillGapService } from "./skill-gap.service";

describe("SkillGapService governance gates", () => {
  const makeService = () => {
    const repo = {
      delete: jest.fn().mockResolvedValue(undefined),
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => value),
    } as any;
    const courseMetaRepo = { find: jest.fn().mockResolvedValue([]) } as any;
    const competencySkillRepo = { find: jest.fn().mockResolvedValue([]) } as any;
    const competencyRepo = { find: jest.fn().mockResolvedValue([]) } as any;
    const enrollments = { findAllForUser: jest.fn().mockResolvedValue([]) } as any;
    const departments = { getUserDepartment: jest.fn().mockResolvedValue({ position: "Engineer", department: "Engineering" }) } as any;
    const team = { getMembership: jest.fn().mockResolvedValue(null), listTeam: jest.fn().mockResolvedValue([]) } as any;
    const targetLevels = { targetsForPosition: jest.fn().mockResolvedValue(new Map()) } as any;
    const skillMapping = { allBySkill: jest.fn().mockResolvedValue(new Map()) } as any;
    const service = new SkillGapService(
      repo,
      courseMetaRepo,
      competencySkillRepo,
      competencyRepo,
      {} as any,
      {} as any,
      {} as any,
      enrollments,
      departments,
      team,
      {} as any,
      targetLevels,
      skillMapping
    );
    return { service, repo, courseMetaRepo, competencySkillRepo, enrollments, departments, team, targetLevels, skillMapping };
  };

  it("reports NOT_CONFIGURED when the skill framework has no usable skills", async () => {
    const { service } = makeService();
    await expect(service.getIndividualStatus("user-1")).resolves.toEqual({
      status: "NOT_CONFIGURED",
      readinessAverage: null,
      nextAction: expect.any(String),
      gaps: [],
    });
  });

  it("reports NOT_ASSESSED without inventing readiness when evidence is uncertified", async () => {
    const { service, competencySkillRepo } = makeService();
    competencySkillRepo.find.mockResolvedValue([{ competencyId: "competency-1", name: "Linux" }]);
    await expect(service.getIndividualStatus("user-1")).resolves.toEqual({
      status: "NOT_ASSESSED",
      readinessAverage: null,
      nextAction: expect.any(String),
      gaps: [],
    });
  });

  it("reports NO_GAP after assessment when every certified gap is zero", async () => {
    const { service, competencySkillRepo } = makeService();
    competencySkillRepo.find.mockResolvedValue([{ competencyId: "competency-1", name: "Linux" }]);
    jest.spyOn(service, "findForUser").mockResolvedValue([{ competencyId: "skill-1", competencyName: "Linux", proficiencyScore: 80, targetLevel: 80, gapScore: 0 }] as any);
    await expect(service.getIndividualStatus("user-1")).resolves.toMatchObject({ status: "NO_GAP", readinessAverage: 80 });
  });

  it("reports HAS_GAP and a finite average after assessed evidence finds a gap", async () => {
    const { service, competencySkillRepo } = makeService();
    competencySkillRepo.find.mockResolvedValue([{ competencyId: "competency-1", name: "Linux" }]);
    jest.spyOn(service, "findForUser").mockResolvedValue([
      { competencyId: "skill-1", competencyName: "Linux", proficiencyScore: 40, targetLevel: 80, gapScore: 40 },
      { competencyId: "skill-2", competencyName: "API", proficiencyScore: 60, targetLevel: 80, gapScore: 20 },
    ] as any);
    await expect(service.getIndividualStatus("user-1")).resolves.toMatchObject({ status: "HAS_GAP", readinessAverage: 50 });
  });

  it("fails closed when an explicit target is absent", async () => {
    const { service, courseMetaRepo, repo } = makeService();
    courseMetaRepo.find.mockResolvedValue([{ courseId: "course-1", status: "published", skillTags: ["Linux"] }]);
    await expect(service.recomputeForUser("user-1")).resolves.toEqual([]);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it("fails closed when explicit course-skill weights are absent", async () => {
    const { service, courseMetaRepo, targetLevels, repo } = makeService();
    courseMetaRepo.find.mockResolvedValue([{ courseId: "course-1", status: "published", skillTags: ["Linux"] }]);
    targetLevels.targetsForPosition.mockResolvedValue(new Map([["Linux", 80]]));
    await expect(service.recomputeForUser("user-1")).resolves.toEqual([]);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it("does not infer current skill from uncertified course completion and mapping weights", async () => {
    const { service, courseMetaRepo, targetLevels, skillMapping, enrollments, repo } = makeService();
    courseMetaRepo.find.mockResolvedValue([{ courseId: "course-1", status: "published", skillTags: ["Linux"] }]);
    targetLevels.targetsForPosition.mockResolvedValue(new Map([["Linux", 80]]));
    skillMapping.allBySkill.mockResolvedValue(new Map([["Linux", [{ courseId: "course-1", skillName: "Linux", weight: 100 }]]]));
    enrollments.findAllForUser.mockResolvedValue([{ courseId: "course-1", status: "passed" }]);
    await expect(service.recomputeForUser("user-1")).resolves.toEqual([]);
    expect(repo.create).not.toHaveBeenCalled();
    expect(targetLevels.targetsForPosition).not.toHaveBeenCalled();
    expect(skillMapping.allBySkill).not.toHaveBeenCalled();
  });

  it("quarantines legacy KPI tags and does not turn department noncompletion into a skill gap", async () => {
    const { service, courseMetaRepo } = makeService();
    courseMetaRepo.find.mockResolvedValue([
      { courseId: "course-kpi", status: "published", skillTags: ["KPI"] },
      { courseId: "course-dept", status: "published", visibility: "department", visibleDepartments: ["Engineering"], skillTags: [] },
    ]);
    await expect(service.recommendCourses("user-1")).resolves.toEqual([]);
  });

  it("returns explicit UNVERIFIED team rows with no score or risk bucket", async () => {
    const { service, team } = makeService();
    team.listTeam.mockResolvedValue([{ userId: "employee-1" }, { userId: "employee-2" }]);

    await expect(service.getSkillGapSummaryForTeam("manager-1")).resolves.toEqual([
      expect.objectContaining({
        userId: "employee-1",
        verificationStatus: "UNVERIFIED",
        worstGapScore: null,
        bucket: null,
      }),
      expect.objectContaining({ userId: "employee-2", verificationStatus: "UNVERIFIED", worstGapScore: null, bucket: null }),
    ]);
  });
});
