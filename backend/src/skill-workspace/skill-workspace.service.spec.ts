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

  it("applies the approved department policy", async () => {
    const rule = { department: "Solution", passScore: 65, requiredCovered: 1, reassessMonths: 12, managerWeight: 40, mustHave: [], updatedBy: "admin-1" };
    const result = await makeService(rule).getWorkspace("u1");
    expect(result.verificationStatus).toBe("POLICY_APPLIED");
    expect(result.policy).toMatchObject({ department: "Solution", approvedBy: "admin-1" });
    expect(result.scores?.skills[0]).toMatchObject({ skillName: "Networking", score: 80, basis: "manager_only", passed: true });
    expect(result.scores?.ready).toBe(true);
  });
});

describe("SkillWorkspaceService.learningPlan", () => {
  const rule = { department: "Solution", passScore: 65, requiredCovered: 1, reassessMonths: 12, managerWeight: 40, mustHave: ["Networking"] };
  const courses = [
    { courseId: "c1", title: "Network 101", weight: 60, status: "not-enrolled" },
    { courseId: "c2", title: "Network 201", weight: 40, status: "passed" },
  ];
  const make = (withRule: boolean) => {
    const sources = {
      deriveForUser: jest.fn().mockResolvedValue([
        // already passed c2 (weight 40) -> course component 40
        { evidenceId: "course:e2:Networking", employeeId: "u1", skillName: "Networking", source: "course", label: "x", score: 100, weight: 40, occurredAt: new Date().toISOString(), derived: true },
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

  it("projects the skill score after completing each remaining course using the policy formula", async () => {
    const plan = await make(true).learningPlan("u1", "Networking");
    expect(plan).toMatchObject({ currentScore: 40, passScore: 65, isMustHave: true, projectedIfAllCompleted: 100 });
    expect(plan.courses.find((c) => c.courseId === "c1")?.projectedScore).toBe(100); // 40 + 60 = 100
    expect(plan.courses.find((c) => c.courseId === "c2")?.projectedScore).toBeNull(); // already passed
  });

  it("still lists courses but gives no scores without an approved policy", async () => {
    const plan = await make(false).learningPlan("u1", "Networking");
    expect(plan.verificationStatus).toBe("UNVERIFIED");
    expect(plan.currentScore).toBeNull();
    expect(plan.courses).toHaveLength(2);
    expect(plan.courses.every((c) => c.projectedScore === null)).toBe(true);
  });
});
