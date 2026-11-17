import { ForbiddenException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { CertificatesController } from "./certificates.controller";
import { RolesGuard } from "../auth/roles.guard";

describe("CertificatesController authorization", () => {
  const service = {
    findForUser: jest.fn(),
    listPendingApprovalsForUser: jest.fn(),
    listPendingApprovals: jest.fn(),
    approve: jest.fn(),
  } as any;
  const controller = new CertificatesController(service);

  beforeEach(() => jest.clearAllMocks());

  it("derives the normal certificate owner from the verified request subject", () => {
    controller.findMine({ user: { sub: "signed-in-user" } });
    expect(service.findForUser).toHaveBeenCalledWith("signed-in-user");
  });

  it("rejects an unauthenticated normal certificate request", () => {
    expect(() => controller.findMine({ user: {} })).toThrow(ForbiddenException);
    expect(service.findForUser).not.toHaveBeenCalled();
  });

  it("requires admin role before the preview route can read another user", () => {
    const reflector = new Reflector();
    const guard = new RolesGuard(reflector);
    const context = {
      getHandler: () => controller.findForPreview,
      getClass: () => CertificatesController,
      switchToHttp: () => ({ getRequest: () => ({ user: { sub: "employee", roles: ["employee"] } }) }),
    } as any;
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);

    const adminContext = {
      ...context,
      switchToHttp: () => ({ getRequest: () => ({ user: { sub: "admin", roles: ["admin"] } }) }),
    } as any;
    expect(guard.canActivate(adminContext)).toBe(true);
  });

  // Confirmed engineering decision (2026-08-26): certificate issuance is
  // admin-approval-gated — a non-admin (e.g. the learner's own manager, or
  // the learner themselves) must never be able to trigger real issuance.
  it("requires admin role before the approve action can be reached", () => {
    const reflector = new Reflector();
    const guard = new RolesGuard(reflector);
    const context = {
      getHandler: () => controller.approve,
      getClass: () => CertificatesController,
      switchToHttp: () => ({ getRequest: () => ({ user: { sub: "manager", roles: ["manager"] } }) }),
    } as any;
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
    expect(service.approve).not.toHaveBeenCalled();

    const adminContext = {
      ...context,
      switchToHttp: () => ({ getRequest: () => ({ user: { sub: "admin", roles: ["admin"] } }) }),
    } as any;
    expect(guard.canActivate(adminContext)).toBe(true);
  });

  it("approve() delegates to the service with the verified admin's own subject, never a client-supplied value", () => {
    controller.approve("approval-1", { user: { sub: "admin-1", roles: ["admin"] } });
    expect(service.approve).toHaveBeenCalledWith("approval-1", "admin-1");
  });

  it("findPendingApprovalsForUser() delegates straight through to the service", () => {
    controller.findPendingApprovalsForUser("employee-9");
    expect(service.listPendingApprovalsForUser).toHaveBeenCalledWith("employee-9");
  });

  // Central admin queue (admin menu "อนุมัติใบประกาศ"): lists every learner
  // waiting for approval, so it must stay admin-only like the approve action.
  it("requires admin role before the central pending-approvals queue can be read", () => {
    const reflector = new Reflector();
    const guard = new RolesGuard(reflector);
    const context = {
      getHandler: () => controller.findPendingApprovals,
      getClass: () => CertificatesController,
      switchToHttp: () => ({ getRequest: () => ({ user: { sub: "manager", roles: ["manager"] } }) }),
    } as any;
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
    expect(service.listPendingApprovals).not.toHaveBeenCalled();

    const adminContext = {
      ...context,
      switchToHttp: () => ({ getRequest: () => ({ user: { sub: "admin", roles: ["admin"] } }) }),
    } as any;
    expect(guard.canActivate(adminContext)).toBe(true);
  });

  it("findPendingApprovals() delegates straight through to the service", () => {
    controller.findPendingApprovals();
    expect(service.listPendingApprovals).toHaveBeenCalledTimes(1);
  });
});