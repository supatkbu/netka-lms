import {
  CanActivate, ExecutionContext, INestApplication, UnauthorizedException, ValidationPipe,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import { AddressInfo } from "node:net";
import { RolesGuard } from "../auth/roles.guard";
import { CertificatesController } from "./certificates.controller";
import { CertificatesService } from "./certificates.service";

// Regression coverage for the certificates-page 404: a plain unit test on
// the controller (see certificates.controller.spec.ts) can't catch a route
// disappearing from Nest's actual HTTP router — that only shows up once a
// real request is sent through a real listening app, which is what this
// file adds. Also locks in the behavior the original bug report asked for:
// a user with zero certificates gets 200 + [], never 404 — 404 is reserved
// for "this route/resource doesn't exist", not "exists but is empty".
class HeaderIdentityGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const role = request.headers["x-test-role"];
    if (!role) throw new UnauthorizedException("Missing test identity");
    request.user = { sub: String(request.headers["x-test-sub"] ?? "test-user"), roles: [String(role)] };
    return true;
  }
}

describe("Certificates HTTP integration", () => {
  let app: INestApplication;
  let baseUrl: string;
  const service = {
    findForUser: jest.fn(),
    listPendingApprovalsForUser: jest.fn(),
    approve: jest.fn(),
  } as any;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [CertificatesController],
      providers: [{ provide: CertificatesService, useValue: service }],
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

  function call(path: string, role?: string, sub?: string) {
    const headers = new Headers();
    if (role) headers.set("x-test-role", role);
    if (sub) headers.set("x-test-sub", sub);
    return fetch(`${baseUrl}${path}`, { headers });
  }

  function post(path: string, role?: string, sub?: string) {
    const headers = new Headers();
    if (role) headers.set("x-test-role", role);
    if (sub) headers.set("x-test-sub", sub);
    return fetch(`${baseUrl}${path}`, { method: "POST", headers });
  }

  it("GET /certificates/mine returns 200 with the caller's real certificates, never a bare route 404", async () => {
    const certs = [{ certificateId: "cert-1", courseId: "course-1", certificateNumber: "NKA-0001" }];
    service.findForUser.mockResolvedValue(certs);

    const res = await call("/certificates/mine", "employee", "learner-1");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(certs);
    expect(service.findForUser).toHaveBeenCalledWith("learner-1");
  });

  it("GET /certificates/mine returns 200 with an empty array for a learner with no certificates yet — not 404", async () => {
    service.findForUser.mockResolvedValue([]);

    const res = await call("/certificates/mine", "employee", "learner-with-none");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it("GET /certificates/mine rejects an unauthenticated request", async () => {
    const res = await call("/certificates/mine");
    expect(res.status).toBe(401);
    expect(service.findForUser).not.toHaveBeenCalled();
  });

  it("GET /certificates/for-user/:userId requires admin — a non-admin previewing another employee is forbidden", async () => {
    const res = await call("/certificates/for-user/employee-9", "employee", "some-other-employee");
    expect(res.status).toBe(403);
    expect(service.findForUser).not.toHaveBeenCalled();
  });

  it("GET /certificates/for-user/:userId returns 200 + [] for an admin previewing an employee with no certificates", async () => {
    service.findForUser.mockResolvedValue([]);

    const res = await call("/certificates/for-user/employee-9", "admin", "admin-1");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
    expect(service.findForUser).toHaveBeenCalledWith("employee-9");
  });

  it("a plain GET /certificates (no sub-path) is a genuine 404 — that route was intentionally removed, not lost by accident", async () => {
    const res = await call("/certificates", "employee", "learner-1");
    expect(res.status).toBe(404);
  });

  // Confirmed engineering decision (2026-08-26): certificate issuance is
  // admin-approval-gated now — these lock in the real HTTP-level 403 a
  // non-admin gets back, same boundary /for-user/:userId already had.
  it("GET /certificates/pending-approvals/:userId requires admin", async () => {
    const res = await call("/certificates/pending-approvals/employee-9", "employee", "some-other-employee");
    expect(res.status).toBe(403);
    expect(service.listPendingApprovalsForUser).not.toHaveBeenCalled();
  });

  it("GET /certificates/pending-approvals/:userId returns 200 for an admin", async () => {
    const pending = [{ approvalId: "approval-1", courseId: "course-1", status: "pending" }];
    service.listPendingApprovalsForUser.mockResolvedValue(pending);

    const res = await call("/certificates/pending-approvals/employee-9", "admin", "admin-1");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(pending);
    expect(service.listPendingApprovalsForUser).toHaveBeenCalledWith("employee-9");
  });

  it("POST /certificates/approvals/:approvalId/approve requires admin — a non-admin cannot issue a certificate this way", async () => {
    const res = await post("/certificates/approvals/approval-1/approve", "manager", "manager-1");
    expect(res.status).toBe(403);
    expect(service.approve).not.toHaveBeenCalled();
  });

  it("POST /certificates/approvals/:approvalId/approve succeeds for an admin and records who approved it", async () => {
    const cert = { certificateId: "cert-1", courseId: "course-1", certificateNumber: "NETKA-2026-00001" };
    service.approve.mockResolvedValue(cert);

    const res = await post("/certificates/approvals/approval-1/approve", "admin", "admin-1");

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual(cert);
    expect(service.approve).toHaveBeenCalledWith("approval-1", "admin-1");
  });
});
