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
    } as any;
    const departments = { setUserDepartment: jest.fn().mockResolvedValue(undefined) } as any;
    const audit = { record: jest.fn().mockResolvedValue(undefined) } as any;
    const deletions = { getPending: jest.fn().mockResolvedValue(null) } as any;
    const service = new BulkImportService(orgUnitRepo, userOrgUnitRepo, jobRepo, keycloak, departments, audit, deletions);
    return { service, orgUnitRepo, userOrgUnitRepo, jobRepo, keycloak, departments, audit };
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
