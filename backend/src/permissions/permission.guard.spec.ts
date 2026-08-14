import { ExecutionContext, ForbiddenException } from "@nestjs/common";
import { PermissionGuard } from "./permission.guard";

const context = (roles: string[] = [], sub = "user-1") => ({
  getHandler: () => function handler() {},
  switchToHttp: () => ({ getRequest: () => ({ user: { roles, sub } }) }),
}) as unknown as ExecutionContext;

describe("PermissionGuard", () => {
  it("allows routes without permission metadata", async () => {
    const reflector = { get: jest.fn().mockReturnValue(undefined) } as any;
    const permissions = { hasPermission: jest.fn() } as any;
    await expect(new PermissionGuard(reflector, permissions).canActivate(context())).resolves.toBe(true);
    expect(permissions.hasPermission).not.toHaveBeenCalled();
  });

  it("allows admin without querying permission overrides", async () => {
    const reflector = { get: jest.fn().mockReturnValue("assign-course") } as any;
    const permissions = { hasPermission: jest.fn() } as any;
    await expect(new PermissionGuard(reflector, permissions).canActivate(context(["admin"]))).resolves.toBe(true);
    expect(permissions.hasPermission).not.toHaveBeenCalled();
  });

  it("queries the resolved role tier and rejects denied users", async () => {
    const reflector = { get: jest.fn().mockReturnValue("assign-course") } as any;
    const permissions = { hasPermission: jest.fn().mockResolvedValue(false) } as any;
    await expect(new PermissionGuard(reflector, permissions).canActivate(context(["employee"]))).rejects.toBeInstanceOf(ForbiddenException);
    expect(permissions.hasPermission).toHaveBeenCalledWith("user-1", "employee", "assign-course");
  });
});
