import { BulkImportService } from "./bulk-import.module";

// Covers the 2026-08-17 fix: the CSV import path previously never called
// DepartmentService.setUserDepartment(), so every user onboarded via
// bulk-import was invisible to any department-gated report/rule (only the
// single-user createEmployee() path wrote user_department). See
// SYSTEM_STATUS_REPORT.md section 6, 5 ส.ค. 2569 entry (marked fixed
// 17 ส.ค. 2569).
describe("BulkImportService.import", () => {
  const toFile = (csv: string): Express.Multer.File => ({ buffer: Buffer.from(csv, "utf-8") } as any);

  const makeService = () => {
    const orgUnitRepo = { findOneBy: jest.fn().mockResolvedValue({ orgUnitId: "hrm" }) } as any;
    const userOrgUnitRepo = {
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => value),
    } as any;
    const jobRepo = {
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => ({ jobId: "job-1", createdAt: new Date(), ...value })),
    } as any;
    const keycloak = {
      createUser: jest.fn().mockResolvedValue({ userId: "kc-user-1", temporaryPassword: "TempPass123!" }),
      setUserRealmRole: jest.fn().mockResolvedValue(undefined),
      listAllUsers: jest.fn().mockResolvedValue([]),
      getUser: jest.fn().mockResolvedValue(undefined),
      getUserFederatedIdentities: jest.fn().mockResolvedValue([]),
    } as any;
    const departments = {
      setUserDepartment: jest.fn().mockResolvedValue(undefined),
      listAllUserDepartments: jest.fn().mockResolvedValue([]),
    } as any;
    const audit = { record: jest.fn().mockResolvedValue(undefined) } as any;
    const deletions = { getPending: jest.fn().mockResolvedValue(null) } as any;
    const service = new BulkImportService(orgUnitRepo, userOrgUnitRepo, jobRepo, keycloak, departments, audit, deletions);
    return { service, orgUnitRepo, userOrgUnitRepo, jobRepo, keycloak, departments, audit, deletions };
  };

  const validCsv =
    "username,first_name,last_name,email,org_unit_slug,position,role_level,department\n" +
    "somchai.j,Somchai,Jaidee,somchai.j@netka.example,hrm,HR Officer,employee,Marketing\n";

  it("writes a user_department row for each successfully imported CSV row", async () => {
    const { service, departments } = makeService();
    const result = await service.import(toFile(validCsv), "admin-1");

    expect(departments.setUserDepartment).toHaveBeenCalledWith("kc-user-1", "Marketing", "HR Officer", "admin-1");
    expect(result.results).toEqual([
      { row: 2, username: "somchai.j", ok: true, temporaryPassword: "TempPass123!" },
    ]);
    expect(result.successCount).toBe(1);
  });

  it("fails only the offending row (without creating a Keycloak user) when department is missing/unrecognized", async () => {
    const { service, keycloak, departments } = makeService();
    const csv =
      "username,first_name,last_name,email,org_unit_slug,position,role_level,department\n" +
      "bad.dept,Bad,Dept,bad.dept@netka.example,hrm,HR Officer,employee,NotARealDepartment\n";

    const result = await service.import(toFile(csv), "admin-1");

    expect(result.results).toEqual([
      { row: 2, username: "bad.dept", ok: false, error: expect.stringContaining("department") },
    ]);
    expect(keycloak.createUser).not.toHaveBeenCalled();
    expect(departments.setUserDepartment).not.toHaveBeenCalled();
  });

  it("still fails the row (without leaving it silently unrecorded) if setUserDepartment itself rejects", async () => {
    const { service, departments } = makeService();
    departments.setUserDepartment.mockRejectedValueOnce(new Error("ไม่พบผู้ใช้นี้ใน Keycloak"));

    const result = await service.import(toFile(validCsv), "admin-1");

    expect(result.results).toEqual([
      { row: 2, username: "somchai.j", ok: false, error: expect.stringContaining("ไม่พบผู้ใช้นี้ใน Keycloak") },
    ]);
  });
});

// Covers the 3 ก.ย. 2569 root cause: the "microsoft" Entra ID SSO IdP broker
// auto-creates a local Keycloak user on first login, but nothing in this app
// ever runs for that event — no user_department row, no user_org_units row,
// no real role tier. Confirmed against a real user, fixed by hand that day;
// these two methods are the proper "admin resolves it from the UI" version
// of that same manual fix (see the DTO/method header comments in
// bulk-import.module.ts for the full story).
describe("BulkImportService.listPendingSsoUsers", () => {
  const makeService = () => {
    const orgUnitRepo = { findOneBy: jest.fn() } as any;
    const userOrgUnitRepo = { create: jest.fn((v) => v), save: jest.fn(async (v) => v) } as any;
    const jobRepo = {} as any;
    const keycloak = {
      listAllUsers: jest.fn(),
      getUser: jest.fn(),
      getUserFederatedIdentities: jest.fn().mockResolvedValue([]),
      setUserRealmRole: jest.fn().mockResolvedValue(undefined),
    } as any;
    const departments = {
      listAllUserDepartments: jest.fn(),
      setUserDepartment: jest.fn().mockResolvedValue(undefined),
    } as any;
    const audit = { record: jest.fn().mockResolvedValue(undefined) } as any;
    const deletions = { getPending: jest.fn().mockResolvedValue(null) } as any;
    const service = new BulkImportService(orgUnitRepo, userOrgUnitRepo, jobRepo, keycloak, departments, audit, deletions);
    return { service, orgUnitRepo, userOrgUnitRepo, keycloak, departments, audit, deletions };
  };

  it("returns only Keycloak users with no user_department row, newest first, with federated-identity info", async () => {
    const { service, keycloak, departments } = makeService();
    keycloak.listAllUsers.mockResolvedValue([
      { id: "kc-old", username: "old.user", email: "old@netka.example", createdTimestamp: 1000 },
      { id: "kc-new", username: "new.user", email: "new@netka.example", createdTimestamp: 2000 },
      { id: "kc-already-set-up", username: "done.user", email: "done@netka.example", createdTimestamp: 3000 },
    ]);
    departments.listAllUserDepartments.mockResolvedValue([{ userId: "kc-already-set-up", department: "Marketing" }]);
    keycloak.getUserFederatedIdentities.mockImplementation(async (userId: string) =>
      userId === "kc-new" ? [{ identityProvider: "microsoft", userId: "ext-1", userName: "new.user" }] : []
    );

    const result = await service.listPendingSsoUsers();

    expect(result.map((r) => r.userId)).toEqual(["kc-new", "kc-old"]);
    expect(result[0]).toMatchObject({ userId: "kc-new", isFederated: true, identityProvider: "microsoft" });
    expect(result[1]).toMatchObject({ userId: "kc-old", isFederated: false, identityProvider: undefined });
  });
});

describe("BulkImportService.claimPendingSsoUser", () => {
  const makeService = () => {
    const orgUnitRepo = { findOneBy: jest.fn().mockResolvedValue({ orgUnitId: "hrm" }) } as any;
    const userOrgUnitRepo = { create: jest.fn((v) => v), save: jest.fn(async (v) => v) } as any;
    const jobRepo = {} as any;
    const keycloak = {
      getUser: jest.fn().mockResolvedValue({ id: "kc-user-1", username: "nipas" }),
      setUserRealmRole: jest.fn().mockResolvedValue(undefined),
      createUser: jest.fn(),
      deleteUser: jest.fn(),
    } as any;
    const departments = { setUserDepartment: jest.fn().mockResolvedValue(undefined) } as any;
    const audit = { record: jest.fn().mockResolvedValue(undefined) } as any;
    const deletions = { getPending: jest.fn().mockResolvedValue(null) } as any;
    const service = new BulkImportService(orgUnitRepo, userOrgUnitRepo, jobRepo, keycloak, departments, audit, deletions);
    return { service, orgUnitRepo, userOrgUnitRepo, keycloak, departments, audit, deletions };
  };

  const dto = { roleLevel: "employee", orgUnitId: "hrm", department: "Marketing" as const, position: "HR Officer" };

  it("assigns role/department/org-unit without ever calling Keycloak createUser/deleteUser (account already exists)", async () => {
    const { service, keycloak, departments, userOrgUnitRepo } = makeService();

    const result = await service.claimPendingSsoUser("kc-user-1", dto, "admin-1", "แอดมิน คนจริง");

    expect(keycloak.setUserRealmRole).toHaveBeenCalledWith("kc-user-1", "employee", ["employee", "manager", "executive", "admin"]);
    expect(departments.setUserDepartment).toHaveBeenCalledWith("kc-user-1", "Marketing", "HR Officer", "admin-1", "แอดมิน คนจริง");
    expect(userOrgUnitRepo.save).toHaveBeenCalledWith({ userId: "kc-user-1", orgUnitId: "hrm", position: "HR Officer" });
    expect(keycloak.createUser).not.toHaveBeenCalled();
    expect(keycloak.deleteUser).not.toHaveBeenCalled();
    expect(result).toEqual({
      userId: "kc-user-1",
      roleLevel: "employee",
      department: "Marketing",
      position: "HR Officer",
      orgUnitId: "hrm",
    });
  });

  it("throws NotFoundException (Thai message) when the userId doesn't exist in Keycloak", async () => {
    const { service, keycloak } = makeService();
    keycloak.getUser.mockResolvedValue(undefined);

    await expect(service.claimPendingSsoUser("ghost-user", dto)).rejects.toThrow("ไม่พบผู้ใช้นี้ใน Keycloak");
  });

  it("throws BadRequestException (Thai message) when the org unit doesn't exist", async () => {
    const { service, orgUnitRepo } = makeService();
    orgUnitRepo.findOneBy.mockResolvedValue(null);

    await expect(service.claimPendingSsoUser("kc-user-1", dto)).rejects.toThrow('org_unit_slug "hrm" ไม่มีอยู่จริง');
  });
});
