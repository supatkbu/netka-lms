import { SkillWorkspaceService } from "./skill-workspace.service";

describe("SkillWorkspaceService individual evidence authorization", () => {
  const makeService = (membership: { managerId: string } | null = null) => {
    const team = { getMembership: jest.fn().mockResolvedValue(membership) } as any;
    return { service: new SkillWorkspaceService({} as any, {} as any, {} as any, team), team };
  };

  it("denies executives arbitrary individual evidence/history access", async () => {
    const { service } = makeService();
    await expect(service.canView("executive-1", ["executive"], "employee-1")).resolves.toBe(false);
  });

  it("allows self, admin, and the employee's actual manager", async () => {
    await expect(makeService().service.canView("employee-1", ["employee"], "employee-1")).resolves.toBe(true);
    await expect(makeService().service.canView("admin-1", ["admin"], "employee-1")).resolves.toBe(true);
    await expect(makeService({ managerId: "manager-1" }).service.canView("manager-1", ["manager"], "employee-1")).resolves.toBe(true);
  });
});

describe("SkillWorkspaceService.getWorkspace policy gate", () => {
  const derived = [
    {
      evidenceId: "manager:e1",
      employeeId: "u1",
      skillName: "Networking",
      source: "manager",
      label: "หัวหน้าประเมิน",
      score: 80,
      weight: 1,
      occurredAt: new Date().toISOString(),
      derived: true,
    },
  ];
  const makeService = (rule: any, department: string | null = "Solution") => {
    const evidenceRepo = { find: jest.fn().mockResolvedValue([]) } as any;
    const historyRepo = { find: jest.fn().mockResolvedValue([]) } as any;
    const ruleRepo = { findOneBy: jest.fn().mockResolvedValue(rule) } as any;
    const evaluations = { listForUser: jest.fn().mockResolvedValue([]) } as any;
    const sources = { deriveForUser: jest.fn().mockResolvedValue(derived) } as any;
    const departments = { getUserDepartment: jest.fn().mockResolvedValue(department ? { department } : null) } as any;
    return new SkillWorkspaceService(evidenceRepo, historyRepo, ruleRepo, {} as any, evaluations, sources, departments);
  };

  it("fails closed (no scores) when the employee's department has no approved policy", async () => {
    const result = await makeService(null).getWorkspace("u1");
    expect(result.verificationStatus).toBe("UNVERIFIED");
    expect(result.scores).toBeNull();
    expect(result.evidence).toHaveLength(1); // raw evidence still visible
    expect(result.unavailableReason).toContain("Solution");
  });

  it("fails closed when the employee has no department", async () => {
    const result = await makeService({ department: "Solution" }, null).getWorkspace("u1");
    expect(result.verificationStatus).toBe("UNVERIFIED");
    expect(result.scores).toBeNull();
  });

  const rule = { department: "Solution", passScore: 60, requiredCovered: 1, reassessMonths: 12, managerWeight: 40, mustHave: ["Networking"], updatedBy: "admin-1" };

  it("applies the approved department policy as L0–L5 levels with the employee's profile", async () => {
    const result = await makeService(rule).getWorkspace("u1");
    expect(result.verificationStatus).toBe("POLICY_APPLIED");
    expect(result.policy).toMatchObject({ department: "Solution", approvedBy: "admin-1" });
    expect(result.profileSkills.find((p) => p.skillName === "Networking")).toEqual({ skillName: "Networking", layer: "department", targetLevel: 3 });
    expect(result.scores?.skills.find((s) => s.skillName === "Networking")).toMatchObject({ level: 4, basis: "manager", passed: true });
    expect(result.scores?.ready).toBe(true);
  });

  it("hides an employee's own levels until their manager has assessed them, but keeps the profile", async () => {
    const svc = makeService(rule);
    (svc as any).evidenceSources.deriveForUser = jest.fn().mockResolvedValue([{ ...derived[0], source: "course", courseLevel: "101" }]);
    const self = await svc.getWorkspace("u1", { callerId: "u1", callerRoles: ["employee"] });
    expect(self.verificationStatus).toBe("UNVERIFIED");
    expect(self.scores).toBeNull();
    expect(self.profileSkills.length).toBeGreaterThan(0);
    const admin = await svc.getWorkspace("u1", { callerId: "u1", callerRoles: ["admin"] });
    expect(admin.verificationStatus).toBe("POLICY_APPLIED");
    const manager = await svc.getWorkspace("u1", { callerId: "m1", callerRoles: ["manager"] });
    expect(manager.verificationStatus).toBe("POLICY_APPLIED");
  });

  it("shows an employee's own levels once a manager evaluation exists", async () => {
    const self = await makeService(rule).getWorkspace("u1", { callerId: "u1", callerRoles: ["employee"] });
    expect(self.verificationStatus).toBe("POLICY_APPLIED");
  });

  const withPosition = (svc: SkillWorkspaceService, targets: [string, number][]) => {
    (svc as any).evidenceSources.profileContext = jest.fn().mockResolvedValue({ isManager: false, positionTargets: new Map(targets) });
    (svc as any).departments.getUserDepartment = jest.fn().mockResolvedValue({ department: "Solution", position: "Support Engineer" });
    return svc;
  };

  it("scores against the position's skills when the department has no policy", async () => {
    const result = await withPosition(makeService(null), [["Networking", 3]]).getWorkspace("u1");
    expect(result.verificationStatus).toBe("POLICY_APPLIED");
    expect(result.policySource).toBe("position");
    expect(result.policy).toMatchObject({ mustHave: [], requiredCovered: 0, approvedBy: null });
    expect(result.profileSkills.find((p) => p.skillName === "Networking")).toMatchObject({ layer: "role", targetLevel: 3 });
    expect(result.scores?.skills.find((s) => s.skillName === "Networking")).toMatchObject({ level: 4, passed: true });
    expect(result.scores?.positionMissing).toEqual([]);
    expect(result.scores?.ready).toBe(true);
  });

  it("is not ready while a position skill is below target, and keeps course skills outside the position as extras", async () => {
    const svc = withPosition(makeService(rule), [["Networking", 3], ["Incident", 2]]);
    (svc as any).evidenceSources.deriveForUser = jest.fn().mockResolvedValue([
      ...derived,
      { ...derived[0], evidenceId: "course:c1", skillName: "Docker", source: "course", courseLevel: "101" },
    ]);
    const result = await svc.getWorkspace("u1");
    expect(result.policySource).toBe("department");
    expect(result.scores?.positionMissing).toEqual(["Incident"]);
    expect(result.scores?.ready).toBe(false);
    expect(result.scores?.skills.find((s) => s.skillName === "Docker")).toMatchObject({ layer: null, level: 1 });
  });

  it("still fails closed when neither a department policy nor position skills exist", async () => {
    const result = await withPosition(makeService(null), []).getWorkspace("u1");
    expect(result.verificationStatus).toBe("UNVERIFIED");
    expect(result.scores).toBeNull();
    expect(result.unavailableReason).toContain("Support Engineer");
  });
});

describe("SkillWorkspaceService.learningPlan", () => {
  const rule = { department: "Solution", passScore: 60, requiredCovered: 1, reassessMonths: 12, managerWeight: 40, mustHave: ["Networking"] };
  const courses = [
    { courseId: "c1", title: "Network 101", level: "101", weight: 40, status: "passed" },
    { courseId: "c2", title: "Network 201", level: "201", weight: 60, status: "not-enrolled" },
  ];
  const make = (withRule: boolean) => {
    const sources = {
      deriveForUser: jest.fn().mockResolvedValue([
        { evidenceId: "course:e1:Networking", employeeId: "u1", skillName: "Networking", source: "course", label: "x", score: 100, weight: 40, occurredAt: new Date().toISOString(), courseLevel: "101", derived: true },
      ]),
      coursesForSkill: jest.fn().mockResolvedValue(courses),
    } as any;
    return new SkillWorkspaceService(
      { find: jest.fn().mockResolvedValue([]) } as any,
      { find: jest.fn().mockResolvedValue([]) } as any,
      { findOneBy: jest.fn().mockResolvedValue(withRule ? rule : null) } as any,
      {} as any,
      { listForUser: jest.fn().mockResolvedValue([]) } as any,
      sources,
      { getUserDepartment: jest.fn().mockResolvedValue({ department: "Solution" }) } as any
    );
  };

  it("projects the level after each remaining course with the real level rules", async () => {
    const plan = await make(true).learningPlan("u1", "Networking");
    expect(plan).toMatchObject({ currentLevel: 1, targetLevel: 3, isMustHave: true, layer: "department", projectedIfAllCompleted: 3 });
    expect(plan.courses.map((c) => c.courseId)).toEqual(["c1", "c2"]); // easiest first
    expect(plan.courses.find((c) => c.courseId === "c2")?.projectedLevel).toBe(3); // a 201 course alone reaches L3
    expect(plan.courses.find((c) => c.courseId === "c1")?.projectedLevel).toBeNull(); // already passed
  });

  it("still lists courses but gives no levels without an approved policy", async () => {
    const plan = await make(false).learningPlan("u1", "Networking");
    expect(plan.verificationStatus).toBe("UNVERIFIED");
    expect(plan.currentLevel).toBeNull();
    expect(plan.courses).toHaveLength(2);
    expect(plan.courses.every((c) => c.projectedLevel === null)).toBe(true);
  });
});

describe("SkillWorkspaceService team and department overviews", () => {
  const rule = { department: "Solution", passScore: 60, requiredCovered: 1, reassessMonths: 12, managerWeight: 40, mustHave: ["Demo"] };
  const evidenceFor: Record<string, any[]> = {
    u1: [{ evidenceId: "m1", employeeId: "u1", skillName: "Demo", source: "manager", label: "x", score: 80, weight: 1, occurredAt: new Date().toISOString(), derived: true }],
    u2: [],
  };
  const make = () =>
    new SkillWorkspaceService(
      { find: jest.fn().mockResolvedValue([]) } as any,
      { find: jest.fn().mockResolvedValue([]) } as any,
      { findOneBy: jest.fn().mockResolvedValue(rule) } as any,
      { listTeam: jest.fn().mockResolvedValue([{ userId: "u2", userDisplayName: "B" }, { userId: "u1", userDisplayName: "A" }]) } as any,
      { listForUser: jest.fn().mockResolvedValue([]) } as any,
      { deriveForUser: jest.fn().mockImplementation(async (id: string) => evidenceFor[id] ?? []) } as any,
      {
        getUserDepartment: jest.fn().mockResolvedValue({ department: "Solution" }),
        listAllUserDepartments: jest.fn().mockResolvedValue([
          { userId: "u1", department: "Solution" },
          { userId: "u2", department: "Solution" },
          { userId: "u9", department: "Marketing" },
        ]),
      } as any
    );

  it("returns each team member's profile levels for the manager heatmap", async () => {
    const rows = await make().teamOverview("m1");
    expect(rows.map((r) => r.userDisplayName)).toEqual(["A", "B"]);
    expect(rows[0].skills.find((s) => s.skillName === "Demo")).toMatchObject({ level: 4, targetLevel: 3, passed: true });
    expect(rows[1].skills.find((s) => s.skillName === "Demo")).toMatchObject({ level: 0, passed: false });
  });

  it("aggregates the department without naming people and flags single-person skills", async () => {
    const overview = await make().departmentOverview("Solution");
    expect(overview).toMatchObject({ policyApproved: true, memberCount: 2, assessedCount: 1 });
    expect(overview.skills.find((s) => s.skillName === "Demo")).toMatchObject({ atTarget: 1, atL3: 1, atRisk: true });
    expect(JSON.stringify(overview)).not.toContain("u1");
  });
});

describe("SkillWorkspaceService.learningMap", () => {
  const rule = { department: "Solution", passScore: 60, requiredCovered: 2, reassessMonths: 12, managerWeight: 40, mustHave: ["Networking", "Linux"], updatedBy: "admin-1" };
  const make = () => {
    const sources = {
      deriveForUser: jest.fn().mockResolvedValue([
        { evidenceId: "m", employeeId: "u1", skillName: "Networking", source: "manager", label: "", score: 80, weight: 1, occurredAt: new Date().toISOString(), derived: true },
      ]),
      profileContext: jest.fn().mockResolvedValue({ isManager: false, positionTargets: new Map() }),
      learnedCourses: jest.fn().mockResolvedValue([
        { courseId: "c1", title: "เครือข่าย", status: "passed", updatedAt: "", skills: [{ skillName: "Networking", via: ["mapping"], questionCount: 0 }] },
      ]),
      courseSkillCatalog: jest.fn().mockResolvedValue([
        { courseId: "c1", title: "เครือข่าย", level: "101", skills: [{ skillName: "Networking", via: ["mapping"], questionCount: 0 }] },
        { courseId: "c9", title: "Linux 201", level: "201", skills: [{ skillName: "Linux", via: ["quiz"], questionCount: 5 }] },
      ]),
    } as any;
    return new SkillWorkspaceService(
      { find: jest.fn().mockResolvedValue([]) } as any,
      { find: jest.fn().mockResolvedValue([]) } as any,
      { findOneBy: jest.fn().mockResolvedValue(rule) } as any,
      {} as any,
      { listForUser: jest.fn().mockResolvedValue([]) } as any,
      sources,
      { getUserDepartment: jest.fn().mockResolvedValue({ department: "Solution" }) } as any
    );
  };

  it("shows courses taken, skills gained, and missing skills with the courses that teach them", async () => {
    const map = await make().learningMap("u1");
    expect(map.levelsVisible).toBe(true);
    expect(map.courses).toHaveLength(1);
    expect(map.skillsGained).toEqual([{ skillName: "Networking", fromCourses: ["เครือข่าย"], level: 4 }]);
    const missingNames = map.missing.map((m) => m.skillName);
    expect(missingNames).toContain("Linux");
    expect(missingNames).not.toContain("Networking");
    expect(map.learnedSkills).toEqual([]); // only manager evidence in this fixture
    expect(map.missing.find((m) => m.skillName === "Linux")!.courses).toEqual([
      expect.objectContaining({ courseId: "c9", status: "not-enrolled", via: ["quiz"] }),
    ]);
  });
});

describe("SkillWorkspaceService.learningMap learned-skill radar data", () => {
  const ev = (skillName: string, source: string, extra: any = {}) => ({
    evidenceId: `${source}:${skillName}`, employeeId: "u1", skillName, source, label: `${source}-${skillName}`, score: 100, weight: 1, occurredAt: new Date().toISOString(), derived: true, ...extra,
  });
  const make = (department: string | null) =>
    new SkillWorkspaceService(
      { find: jest.fn().mockResolvedValue([]) } as any,
      { find: jest.fn().mockResolvedValue([]) } as any,
      { findOneBy: jest.fn().mockResolvedValue(null) } as any,
      {} as any,
      { listForUser: jest.fn().mockResolvedValue([]) } as any,
      {
        deriveForUser: jest.fn().mockResolvedValue([ev("Linux", "course", { courseLevel: "201" }), ev("Linux", "quiz"), ev("Docker", "quiz", { score: 50 })]),
        learnedCourses: jest.fn().mockResolvedValue([]),
        courseSkillCatalog: jest.fn().mockResolvedValue([]),
      } as any,
      { getUserDepartment: jest.fn().mockResolvedValue(department ? { department } : null) } as any
    );

  it("gives learning levels per skill even without a department policy", async () => {
    const map = await make(null).learningMap("u1");
    expect(map.levelsVisible).toBe(false);
    expect(map.learnedSkills.map((s) => [s.skillName, s.learningLevel])).toEqual([
      ["Linux", 3],
      ["Docker", 0],
    ]);
    expect(map.learnedSkills[0].sources).toEqual(["course-Linux", "quiz-Linux"]);
  });
});
