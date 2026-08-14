import {
  CanActivate, ExecutionContext, INestApplication, UnauthorizedException, ValidationPipe,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import { AddressInfo } from "node:net";
import { RolesGuard } from "../auth/roles.guard";
import { PermissionsController } from "./permissions.controller";
import { PermissionsService } from "./permissions.service";

class HeaderIdentityGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const role = request.headers["x-test-role"];
    if (!role) throw new UnauthorizedException("Missing test identity");
    request.user = { sub: "integration-user", roles: [String(role)] };
    return true;
  }
}

describe("Permissions HTTP integration", () => {
  let app: INestApplication;
  let baseUrl: string;
  const service = {
    listUsersWithRoles: jest.fn(),
    setOverride: jest.fn(),
  };

  beforeEach(async () => {
    service.listUsersWithRoles.mockResolvedValue([{ userId: "user-1", roleTier: "employee" }]);
    service.setOverride.mockResolvedValue({ permissionKey: "course:read", granted: true });
    const moduleRef = await Test.createTestingModule({
      controllers: [PermissionsController],
      providers: [{ provide: PermissionsService, useValue: service }],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.useGlobalGuards(new HeaderIdentityGuard(), new RolesGuard(app.get(Reflector)));
    await app.listen(0, "127.0.0.1");
    const address = app.getHttpServer().address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    await app.close();
    jest.clearAllMocks();
  });

  function api(path: string, role?: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    if (role) headers.set("x-test-role", role);
    return fetch(`${baseUrl}${path}`, { ...init, headers });
  }

  it("enforces authentication and the controller-level admin role", async () => {
    expect((await api("/permissions/users")).status).toBe(401);
    expect((await api("/permissions/users", "employee")).status).toBe(403);

    const response = await api("/permissions/users", "admin");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([{ userId: "user-1", roleTier: "employee" }]);
  });

  it("applies validation and derives the actor from the authenticated request", async () => {
    const invalid = await api("/permissions/user-1", "admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(invalid.status).toBe(400);

    const valid = await api("/permissions/user-1", "admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ permissionKey: "course:read", granted: true }),
    });
    expect(valid.status).toBe(201);
    expect(service.setOverride).toHaveBeenCalledWith(
      "user-1", undefined, "course:read", true, "integration-user", undefined,
    );
  });
});
