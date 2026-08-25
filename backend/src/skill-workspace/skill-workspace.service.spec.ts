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
