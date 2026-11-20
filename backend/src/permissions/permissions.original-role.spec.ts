import { PermissionsService } from "./permissions.service";

// audit.listForUser returns newest first (createdAt DESC).
function build(rows: Array<{ field: string; oldValue?: string }>) {
  const audit = { listForUser: jest.fn().mockResolvedValue(rows) };
  const service = new PermissionsService({} as any, {} as any, {} as any, audit as any, {} as any);
  return { service, audit };
}

describe("PermissionsService.getOriginalRoleTier", () => {
  it("returns the tier held before the very first role change", async () => {
    const { service, audit } = build([
      { field: "role", oldValue: "manager" },
      { field: "department", oldValue: "A" },
      { field: "role", oldValue: "employee" },
    ]);
    await expect(service.getOriginalRoleTier("u1")).resolves.toBe("employee");
    expect(audit.listForUser).toHaveBeenCalledWith("u1");
  });

  it("is undefined when the role has never been changed", async () => {
    const { service } = build([{ field: "department", oldValue: "A" }]);
    await expect(service.getOriginalRoleTier("u1")).resolves.toBeUndefined();
  });

  it("is undefined when the first change had no previous tier or an unknown value", async () => {
    await expect(build([{ field: "role" }]).service.getOriginalRoleTier("u1")).resolves.toBeUndefined();
    await expect(build([{ field: "role", oldValue: "superuser" }]).service.getOriginalRoleTier("u1")).resolves.toBeUndefined();
  });
});
