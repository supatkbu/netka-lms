import "reflect-metadata";
import { Reflector } from "@nestjs/core";
import { RolesGuard } from "../auth/roles.guard";
import { ContentReviewController } from "./content-review.controller";

describe("ContentReviewController authenticated Admin boundary", () => {
  it.each(["submitForReview", "listForCourse", "updateChecklist", "submitResult"])("restricts %s to Admin", (method) => {
    const guard = new RolesGuard(new Reflector());
    const context = (roles: string[]) => ({ getHandler: () => ContentReviewController.prototype[method], getClass: () => ContentReviewController, switchToHttp: () => ({ getRequest: () => ({ user: { sub: "owner", roles } }) }) } as any);
    expect(() => guard.canActivate(context(["employee", "manager"]))).toThrow();
    expect(guard.canActivate(context(["admin"]))).toBe(true);
  });
  it("uses the real authenticated subject, never a client supplied actor", () => {
    const service = { submitForReview: jest.fn(), submitResult: jest.fn(), updateChecklist: jest.fn() };
    const controller = new ContentReviewController(service as any);
    const request = { user: { sub: "real-admin", name: "Actual" } };
    controller.submitForReview({ courseId: "1", reviewerId: "real-admin", submittedBy: "spoof" } as any, request);
    controller.submitResult("r", { status: "passed", reviewedBy: "spoof" } as any, request);
    controller.updateChecklist("r", { checklist: {} }, request);
    expect(service.submitForReview).toHaveBeenCalledWith(expect.objectContaining({ submittedBy: "real-admin" }));
    expect(service.submitResult).toHaveBeenCalledWith("r", expect.anything(), "real-admin", "Actual");
    expect(service.updateChecklist).toHaveBeenCalledWith("r", {}, "real-admin");
  });
});
