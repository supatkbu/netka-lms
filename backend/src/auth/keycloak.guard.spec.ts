import { ExecutionContext, UnauthorizedException } from "@nestjs/common";
import * as jwt from "jsonwebtoken";
import { KeycloakGuard } from "./keycloak.guard";

// Real network calls (JWKS fetch, signature verification against Keycloak's
// live keys) are exactly what this guard exists to do at runtime — for a
// unit test we stub both jwks-rsa and jsonwebtoken so we can drive
// verify()'s final callback directly, the same way main.ts's global guard
// wiring drives it in production, without needing a live Keycloak.
jest.mock("jwks-rsa", () => ({
  JwksClient: jest.fn().mockImplementation(() => ({
    getSigningKey: jest.fn(),
  })),
}));

jest.mock("jsonwebtoken", () => ({
  verify: jest.fn(),
}));

// Single mutable request object per test, shared by getRequest() so the
// guard's `req.user = ...` side effect is observable afterwards.
const context = (headers: Record<string, string> = {}) => {
  const req: any = { headers };
  const ctx = {
    getHandler: () => function handler() {},
    getClass: () => class Controller {},
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
  return { ctx, req };
};

describe("KeycloakGuard", () => {
  const reflector = { getAllAndOverride: jest.fn() } as any;
  let guard: KeycloakGuard;

  beforeEach(() => {
    jest.clearAllMocks();
    guard = new KeycloakGuard(reflector);
  });

  it("allows a route marked @Public() without inspecting the Authorization header at all", async () => {
    reflector.getAllAndOverride.mockReturnValue(true);
    const { ctx } = context();
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(jwt.verify).not.toHaveBeenCalled();
  });

  it("rejects a request with no Authorization header", async () => {
    reflector.getAllAndOverride.mockReturnValue(false);
    const { ctx } = context();
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("rejects a request with a non-Bearer Authorization header", async () => {
    reflector.getAllAndOverride.mockReturnValue(false);
    const { ctx } = context({ authorization: "Basic dXNlcjpwYXNz" });
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("rejects a token that fails signature/issuer verification against Keycloak's JWKS", async () => {
    reflector.getAllAndOverride.mockReturnValue(false);
    (jwt.verify as unknown as jest.Mock).mockImplementation((_token, _getKey, _opts, cb) =>
      cb(new Error("invalid signature"))
    );
    const { ctx } = context({ authorization: "Bearer bad-token" });
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("attaches req.user from a valid token, keeping only the 4 real app roles", async () => {
    reflector.getAllAndOverride.mockReturnValue(false);
    (jwt.verify as unknown as jest.Mock).mockImplementation((_token, _getKey, _opts, cb) =>
      cb(null, {
        sub: "user-1",
        email: "user1@example.com",
        // realm_access carries Keycloak's own built-in roles too
        // (offline_access, uma_authorization) — the guard must filter those
        // out so RolesGuard/PermissionGuard never see a role that isn't one
        // of the 4 this app actually understands.
        realm_access: { roles: ["employee", "offline_access", "uma_authorization"] },
      })
    );
    const { ctx, req } = context({ authorization: "Bearer good-token" });
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(req.user).toEqual({ sub: "user-1", email: "user1@example.com", roles: ["employee"] });
  });

  it("attaches an empty roles array when the token carries no recognized realm role", async () => {
    reflector.getAllAndOverride.mockReturnValue(false);
    (jwt.verify as unknown as jest.Mock).mockImplementation((_token, _getKey, _opts, cb) =>
      cb(null, { sub: "user-2", email: "user2@example.com", realm_access: { roles: [] } })
    );
    const { ctx, req } = context({ authorization: "Bearer good-token" });
    await guard.canActivate(ctx);
    expect(req.user.roles).toEqual([]);
  });
});
