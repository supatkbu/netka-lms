import { ForbiddenException, ExecutionContext } from "@nestjs/common";
import { RolesGuard } from "./roles.guard";

const context = (roles: string[] = []) => ({
  getHandler: () => function handler() {},
  getClass: () => class Controller {},
  switchToHttp: () => ({ getRequest: () => ({ user: { roles } }) }),
}) as unknown as ExecutionContext;

describe("RolesGuard", () => {
  it("allows routes without role metadata", () => {
    const reflector = { getAllAndOverride: jest.fn().mockReturnValue(undefined) } as any;
    expect(new RolesGuard(reflector).canActivate(context())).toBe(true);
  });

  it("allows a matching role and always allows admin", () => {
    const reflector = { getAllAndOverride: jest.fn().mockReturnValue(["manager"]) } as any;
    const guard = new RolesGuard(reflector);
    expect(guard.canActivate(context(["manager"]))).toBe(true);
    expect(guard.canActivate(context(["admin"]))).toBe(true);
  });

  it("rejects a user without a required role", () => {
    const reflector = { getAllAndOverride: jest.fn().mockReturnValue(["manager"]) } as any;
    expect(() => new RolesGuard(reflector).canActivate(context(["employee"]))).toThrow(ForbiddenException);
  });
});
