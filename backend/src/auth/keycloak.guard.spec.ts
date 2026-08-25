import { ExecutionContext, UnauthorizedException } from "@nestjs/common";
import * as jwt from "jsonwebtoken";
import { JwksClient } from "jwks-rsa";
import { KeycloakGuard, resolveKeycloakJwtConfig } from "./keycloak.guard";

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
  const originalIssuer = process.env.KEYCLOAK_ISSUER;
  const originalAudience = process.env.KEYCLOAK_AUDIENCE;
  const originalJwksUri = process.env.KEYCLOAK_JWKS_URI;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.KEYCLOAK_ISSUER = "https://identity.example/realms/netka";
    process.env.KEYCLOAK_AUDIENCE = "netka-lms-api";
    process.env.KEYCLOAK_JWKS_URI = "http://keycloak:8080/realms/netka/protocol/openid-connect/certs";
    guard = new KeycloakGuard(reflector);
  });

  afterAll(() => {
    if (originalIssuer === undefined) delete process.env.KEYCLOAK_ISSUER;
    else process.env.KEYCLOAK_ISSUER = originalIssuer;
    if (originalAudience === undefined) delete process.env.KEYCLOAK_AUDIENCE;
    else process.env.KEYCLOAK_AUDIENCE = originalAudience;
    if (originalJwksUri === undefined) delete process.env.KEYCLOAK_JWKS_URI;
    else process.env.KEYCLOAK_JWKS_URI = originalJwksUri;
  });

  it("fails closed when issuer, audience, or JWKS configuration is absent", () => {
    const issuer = "https://identity.example/realms/netka";
    const audience = "netka-lms-api";
    const jwks = "http://keycloak:8080/realms/netka/protocol/openid-connect/certs";
    expect(() => resolveKeycloakJwtConfig({ KEYCLOAK_AUDIENCE: audience, KEYCLOAK_JWKS_URI: jwks })).toThrow(
      "KEYCLOAK_ISSUER",
    );
    expect(() => resolveKeycloakJwtConfig({ KEYCLOAK_ISSUER: issuer, KEYCLOAK_JWKS_URI: jwks })).toThrow(
      "KEYCLOAK_AUDIENCE",
    );
    expect(() => resolveKeycloakJwtConfig({ KEYCLOAK_ISSUER: issuer, KEYCLOAK_AUDIENCE: audience })).toThrow(
      "KEYCLOAK_JWKS_URI",
    );
  });

  it("keeps public issuer validation separate from the backend-reachable JWKS endpoint", () => {
    expect(
      resolveKeycloakJwtConfig({
        KEYCLOAK_ISSUER: "https://identity.example/realms/netka/",
        KEYCLOAK_AUDIENCE: " netka-lms-api ",
        KEYCLOAK_JWKS_URI: " http://keycloak:8080/realms/netka/protocol/openid-connect/certs ",
      }),
    ).toEqual({
      issuer: "https://identity.example/realms/netka",
      audience: "netka-lms-api",
      jwksUri: "http://keycloak:8080/realms/netka/protocol/openid-connect/certs",
    });
    expect(JwksClient).toHaveBeenCalledWith({
      jwksUri: "http://keycloak:8080/realms/netka/protocol/openid-connect/certs",
    });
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
    expect(jwt.verify).toHaveBeenCalledWith(
      "good-token",
      expect.any(Function),
      {
        algorithms: ["RS256"],
        issuer: "https://identity.example/realms/netka",
        audience: "netka-lms-api",
      },
      expect.any(Function),
    );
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
