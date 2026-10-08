import { TeamService } from "./team.service";

describe("TeamService employee preview candidates", () => {
  it("uses the real employee realm role instead of every Keycloak account", async () => {
    const membershipRepo = { find: jest.fn().mockResolvedValue([{ userId: "employee-1", position: "Analyst" }]) };
    const departments = {
      listAllUserDepartments: jest.fn().mockResolvedValue([{ userId: "employee-1", position: "Senior Analyst" }]),
    };
    const keycloakAdmin = {
      listUsersWithRole: jest.fn().mockResolvedValue([
        { id: "employee-1", username: "employee.one", firstName: "Employee", lastName: "One" },
      ]),
      listAllUsers: jest.fn(),
    };
    const service = new TeamService(
      membershipRepo as any, {} as any, {} as any, {} as any, {} as any, {} as any,
      keycloakAdmin as any, {} as any, departments as any, {} as any, {} as any, {} as any, {} as any
    );

    await expect(service.listEmployees()).resolves.toEqual([
      { userId: "employee-1", userDisplayName: "Employee One", position: "Senior Analyst" },
    ]);
    expect(keycloakAdmin.listUsersWithRole).toHaveBeenCalledWith("employee");
    expect(keycloakAdmin.listAllUsers).not.toHaveBeenCalled();
  });

  it("includes promoted managers/executives (tiers are exclusive) once each, but never admin-only accounts", async () => {
    const byRole: Record<string, any[]> = {
      employee: [{ id: "e1", username: "e1", firstName: "Somchai", lastName: "A" }],
      manager: [{ id: "m1", username: "m1", firstName: "Khatawut", lastName: "Thongyoy" }],
      executive: [
        { id: "x1", username: "x1", firstName: "Anan", lastName: "B" },
        { id: "m1", username: "m1", firstName: "Khatawut", lastName: "Thongyoy" },
      ],
      admin: [{ id: "a1", username: "admin.test", firstName: "Admin", lastName: "Test" }],
    };
    const keycloakAdmin = {
      listUsersWithRole: jest.fn((role: string) => Promise.resolve(byRole[role] ?? [])),
      listAllUsers: jest.fn(),
    };
    const service = new TeamService(
      { find: jest.fn().mockResolvedValue([]) } as any, {} as any, {} as any, {} as any, {} as any, {} as any,
      keycloakAdmin as any, {} as any, { listAllUserDepartments: jest.fn().mockResolvedValue([]) } as any,
      {} as any, {} as any, {} as any, {} as any
    );

    const result = await service.listEmployees();
    expect(result.map((r) => r.userId)).toEqual(["x1", "m1", "e1"]);
    expect(keycloakAdmin.listUsersWithRole).not.toHaveBeenCalledWith("admin");
  });
});

// Regression coverage for the "employee names showing as raw UUIDs on the
// manager team dashboard" bug — TeamMembership.userDisplayName is a
// denormalized snapshot that can be left blank (e.g. admin typed a raw
// user id via SupervisorAssignmentPanel's "พิมพ์ user id เอง" field
// without also filling the name box), and listTeam() previously returned
// that blank value as-is instead of resolving a real name from Keycloak
// the way listEmployees() already does. See team.service.ts's
// withDeptPosition for the fix.
describe("TeamService.listTeam display-name backfill", () => {
  const buildService = (membershipRows: any[], keycloakUsers: any[]) => {
    const membershipRepo = { findBy: jest.fn().mockResolvedValue(membershipRows) };
    const departments = { listAllUserDepartments: jest.fn().mockResolvedValue([]) };
    const keycloakAdmin = {
      listAllUsers: jest.fn().mockResolvedValue(keycloakUsers),
      listUsersWithRole: jest.fn(),
    };
    const service = new TeamService(
      membershipRepo as any, {} as any, {} as any, {} as any, {} as any, {} as any,
      keycloakAdmin as any, {} as any, departments as any, {} as any, {} as any, {} as any, {} as any
    );
    return { service, membershipRepo, keycloakAdmin };
  };

  it("fills in a real name from Keycloak when the stored userDisplayName is blank", async () => {
    const { service, keycloakAdmin } = buildService(
      [{ userId: "b3a1c2d4-e5f6-4789-a0b1-c2d3e4f5a6b7", managerId: "mgr-1", userDisplayName: undefined }],
      [{ id: "b3a1c2d4-e5f6-4789-a0b1-c2d3e4f5a6b7", username: "supat.t", firstName: "สุพัฒน์", lastName: "แตงอ่อน" }]
    );

    const result = await service.listTeam("mgr-1");

    expect(result).toEqual([
      expect.objectContaining({ userId: "b3a1c2d4-e5f6-4789-a0b1-c2d3e4f5a6b7", userDisplayName: "สุพัฒน์ แตงอ่อน" }),
    ]);
    expect(keycloakAdmin.listAllUsers).toHaveBeenCalled();
  });

  it("keeps the stored userDisplayName as-is and skips the Keycloak call when every row already has one", async () => {
    const { service, keycloakAdmin } = buildService(
      [{ userId: "u1", managerId: "mgr-1", userDisplayName: "Already Named" }],
      []
    );

    const result = await service.listTeam("mgr-1");

    expect(result).toEqual([expect.objectContaining({ userId: "u1", userDisplayName: "Already Named" })]);
    expect(keycloakAdmin.listAllUsers).not.toHaveBeenCalled();
  });

  it("never lets a raw UUID pass through as the display name when Keycloak also has no user for this id", async () => {
    const missingUserId = "b3a1c2d4-e5f6-4789-a0b1-c2d3e4f5a6b7";
    const { service } = buildService([{ userId: missingUserId, managerId: "mgr-1", userDisplayName: undefined }], []);

    const result = await service.listTeam("mgr-1");
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    expect(result[0].userDisplayName).toBeUndefined();
    // The frontend's own fallback (never the backend) is what must catch
    // this case — this assertion just documents that the backend is not
    // silently manufacturing a UUID-shaped "name" here.
    if (result[0].userDisplayName) {
      expect(uuidPattern.test(result[0].userDisplayName)).toBe(false);
    }
  });
});

// Regression coverage for NETKA_IMPROVEMENTS.md §9.2 — the same
// "userDisplayName saved blank via SupervisorAssignmentPanel's raw
// user-id entry" bug class, but for managerDisplayName in listManagers()
// (used by the admin "view as หัวหน้างาน" manager picker), which previously
// had no Keycloak fallback at all unlike listTeam()/withDeptPosition().
describe("TeamService.listManagers display-name backfill", () => {
  const buildService = (membershipRows: any[], keycloakUsers: any[]) => {
    const membershipRepo = { find: jest.fn().mockResolvedValue(membershipRows) };
    const keycloakAdmin = {
      listAllUsers: jest.fn().mockResolvedValue(keycloakUsers),
      listUsersWithRole: jest.fn(),
    };
    const service = new TeamService(
      membershipRepo as any, {} as any, {} as any, {} as any, {} as any, {} as any,
      keycloakAdmin as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any
    );
    return { service, membershipRepo, keycloakAdmin };
  };

  it("fills in a real manager name from Keycloak when the stored managerDisplayName is blank", async () => {
    const managerId = "b3a1c2d4-e5f6-4789-a0b1-c2d3e4f5a6b7";
    const { service, keycloakAdmin } = buildService(
      [{ userId: "emp-1", managerId, managerDisplayName: undefined }],
      [{ id: managerId, username: "supat.t", firstName: "สุพัฒน์", lastName: "แตงอ่อน" }]
    );

    const result = await service.listManagers();

    expect(result).toEqual([expect.objectContaining({ managerId, managerDisplayName: "สุพัฒน์ แตงอ่อน", teamSize: 1 })]);
    expect(keycloakAdmin.listAllUsers).toHaveBeenCalled();
  });

  it("keeps the stored managerDisplayName as-is and skips the Keycloak call when every manager already has one", async () => {
    const { service, keycloakAdmin } = buildService(
      [{ userId: "emp-1", managerId: "mgr-1", managerDisplayName: "Already Named" }],
      []
    );

    const result = await service.listManagers();

    expect(result).toEqual([expect.objectContaining({ managerId: "mgr-1", managerDisplayName: "Already Named" })]);
    expect(keycloakAdmin.listAllUsers).not.toHaveBeenCalled();
  });
});

// New coverage for the atomic "แต่งตั้งเป็นหัวหน้างาน" workflow — the real
// fix for the data-model gap described at the top of
// TeamService.appointManagerWithReports: role-tier + >=1 direct report must
// be set together, and a failure partway through must say clearly which
// half succeeded rather than leaving a silent half-applied state.
describe("TeamService.appointManagerWithReports", () => {
  const buildService = (overrides: { permissions?: any; dataSource?: any; keycloakAdmin?: any } = {}) => {
    const permissions = overrides.permissions ?? { setUserRoleTier: jest.fn().mockResolvedValue(undefined) };
    const keycloakAdmin = overrides.keycloakAdmin ?? {
      listAllUsers: jest.fn().mockResolvedValue([
        { id: "mgr-1", username: "mgr", firstName: "Manager", lastName: "One" },
        { id: "report-1", username: "r1", firstName: "Report", lastName: "One" },
        { id: "report-2", username: "r2", firstName: "Report", lastName: "Two" },
      ]),
    };
    const txRepo = {
      findOneBy: jest.fn().mockResolvedValue(null),
      create: jest.fn((row: any) => row),
      save: jest.fn((row: any) => Promise.resolve(row)),
    };
    const manager = { getRepository: jest.fn().mockReturnValue(txRepo) };
    const dataSource = overrides.dataSource ?? {
      transaction: jest.fn((fn: any) => fn(manager)),
    };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const service = new TeamService(
      {} as any, {} as any, {} as any, {} as any, {} as any, {} as any,
      keycloakAdmin as any, audit as any, {} as any, {} as any, {} as any,
      permissions as any, dataSource as any
    );
    return { service, permissions, keycloakAdmin, dataSource, audit, txRepo };
  };

  it("rejects an empty reports list — the exact bug this feature exists to prevent", async () => {
    const { service, permissions } = buildService();
    await expect(service.appointManagerWithReports("mgr-1", "Manager One", [], "admin-1")).rejects.toThrow(
      /อย่างน้อย 1 คน/
    );
    expect(permissions.setUserRoleTier).not.toHaveBeenCalled();
  });

  it("rejects appointing a manager over themselves", async () => {
    const { service, permissions } = buildService();
    await expect(
      service.appointManagerWithReports("mgr-1", "Manager One", ["mgr-1"], "admin-1")
    ).rejects.toThrow(/ลูกทีมของตัวเอง/);
    expect(permissions.setUserRoleTier).not.toHaveBeenCalled();
  });

  it("sets the Keycloak role tier and assigns every report in one call when both steps succeed", async () => {
    const { service, permissions, dataSource } = buildService();

    const result = await service.appointManagerWithReports(
      "mgr-1",
      "Manager One",
      ["report-1", "report-2"],
      "admin-1",
      "Admin One"
    );

    expect(permissions.setUserRoleTier).toHaveBeenCalledWith("mgr-1", "manager", "admin-1", "Admin One", "Manager One");
    expect(dataSource.transaction).toHaveBeenCalled();
    expect(result.reports).toHaveLength(2);
    expect(result.reports.every((r: any) => r.managerId === "mgr-1")).toBe(true);
  });

  it("surfaces which half failed when the Keycloak role change itself fails — no report gets touched", async () => {
    const permissions = { setUserRoleTier: jest.fn().mockRejectedValue(new Error("Keycloak down")) };
    const { service, dataSource } = buildService({ permissions });

    await expect(
      service.appointManagerWithReports("mgr-1", "Manager One", ["report-1"], "admin-1")
    ).rejects.toThrow(/Keycloak down/);
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it("surfaces the half-applied state when the role change succeeds but the report-assignment transaction fails", async () => {
    const dataSource = { transaction: jest.fn().mockRejectedValue(new Error("DB write failed")) };
    const { service, permissions } = buildService({ dataSource });

    await expect(
      service.appointManagerWithReports("mgr-1", "Manager One", ["report-1"], "admin-1")
    ).rejects.toThrow(/สำเร็จแล้ว แต่กำหนดลูกทีมไม่สำเร็จ/);
    expect(permissions.setUserRoleTier).toHaveBeenCalled();
  });
});
