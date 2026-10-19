import { PermissionsService } from "./permissions.service";

const kc = (id: string, firstName: string) => ({ id, username: id, firstName, lastName: "X", enabled: true });

function build(byRole: Record<string, any[]>) {
  const keycloak = { listUsersWithRole: jest.fn(async (role: string) => byRole[role] ?? []) };
  const presence = { listOnlineUserIds: jest.fn().mockResolvedValue(new Set<string>()) };
  return new PermissionsService({} as any, {} as any, keycloak as any, {} as any, presence as any);
}

describe("PermissionsService.listUsersWithRoles", () => {
  it("lists a user holding several realm roles once, at their highest tier, and keeps every role", async () => {
    // Khatawut / Wiphattha in prod: one Keycloak account carrying both admin and employee.
    const svc = build({
      employee: [kc("u-multi", "Khatawut"), kc("u-emp", "Somchai")],
      admin: [kc("u-multi", "Khatawut")],
    });
    const rows = await svc.listUsersWithRoles();
    expect(rows).toHaveLength(2);
    const multi = rows.find((r) => r.userId === "u-multi")!;
    expect(multi.roleTier).toBe("admin");
    expect(multi.roles).toEqual(["employee", "admin"]);
    expect(rows.find((r) => r.userId === "u-emp")).toMatchObject({ roleTier: "employee", roles: ["employee"] });
  });
});
