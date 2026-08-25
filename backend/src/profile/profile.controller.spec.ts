import { ForbiddenException } from "@nestjs/common";
import { ProfileController } from "./profile.controller";

// Regression test for NETKA_IMPROVEMENTS.md §6.1: GET /profile/:userId/feedback
// was the one :userId route in this controller that shipped with no
// ownership check at all — any logged-in user could read any other user's
// Feedback notes just by knowing their userId. Every other route here already
// gates through service.canActOnBehalfOf(); this locks that same pattern in
// for listFeedback so it can't regress silently.
describe("ProfileController#listFeedback (IDOR)", () => {
  const makeController = () => {
    const service = {
      canActOnBehalfOf: jest.fn(),
      listFeedback: jest.fn().mockResolvedValue([{ feedbackId: "f-1" }]),
    } as any;
    return { controller: new ProfileController(service), service };
  };

  const reqAs = (sub: string, roles: string[] = ["employee"]) => ({ user: { sub, roles } });

  it("rejects a caller reading another user's feedback who is neither that user, their manager, nor admin", async () => {
    const { controller, service } = makeController();
    service.canActOnBehalfOf.mockResolvedValue(false);
    await expect(controller.listFeedback("victim-user", reqAs("attacker-user"))).rejects.toBeInstanceOf(
      ForbiddenException
    );
    expect(service.listFeedback).not.toHaveBeenCalled();
  });

  it("allows a user to read their own feedback", async () => {
    const { controller, service } = makeController();
    service.canActOnBehalfOf.mockResolvedValue(true);
    await expect(controller.listFeedback("user-1", reqAs("user-1"))).resolves.toEqual([{ feedbackId: "f-1" }]);
    expect(service.canActOnBehalfOf).toHaveBeenCalledWith("user-1", ["employee"], "user-1");
  });

  it("allows admin to read anyone's feedback", async () => {
    const { controller, service } = makeController();
    service.canActOnBehalfOf.mockResolvedValue(true);
    await expect(controller.listFeedback("some-user", reqAs("admin-1", ["admin"]))).resolves.toEqual([
      { feedbackId: "f-1" },
    ]);
  });
});

describe("ProfileController career-goal permissions", () => {
  const reqAs = (sub: string, roles: string[] = ["employee"], email = `${sub}@example.test`) => ({ user: { sub, roles, email } });
  const makeController = (allowed: boolean) => {
    const service = {
      canManageCareerGoal: jest.fn().mockResolvedValue(allowed),
      setCareerGoal: jest.fn().mockResolvedValue({ goalId: "goal-1" }),
      approveCareerGoal: jest.fn().mockResolvedValue({ goalId: "goal-1", managerApproved: true }),
    } as any;
    return { controller: new ProfileController(service), service };
  };

  it("denies an employee setting their own career target", async () => {
    const { controller, service } = makeController(false);
    await expect(controller.setCareerGoal({ userId: "employee-1", targetPosition: "Lead", requiredCourseIds: [] }, reqAs("employee-1"))).rejects.toBeInstanceOf(ForbiddenException);
    expect(service.setCareerGoal).not.toHaveBeenCalled();
  });

  it("uses the authenticated manager identity instead of actor fields from the body", async () => {
    const { controller, service } = makeController(true);
    await controller.setCareerGoal({ userId: "employee-1", targetPosition: "Lead", requiredCourseIds: ["course-1"], setByManagerId: "spoofed" }, reqAs("manager-1", ["manager"]));
    expect(service.setCareerGoal).toHaveBeenCalledWith(expect.objectContaining({ actorId: "manager-1", actorDisplayName: "manager-1@example.test" }));
    expect(service.setCareerGoal).not.toHaveBeenCalledWith(expect.objectContaining({ actorId: "spoofed" }));
  });

  it("denies approval without a real manager/admin relationship", async () => {
    const { controller, service } = makeController(false);
    await expect(controller.approveCareerGoal("employee-1", reqAs("employee-1"))).rejects.toBeInstanceOf(ForbiddenException);
    expect(service.approveCareerGoal).not.toHaveBeenCalled();
  });
});

describe("ProfileController development-plan permissions", () => {
  const dto = { userId: "employee-1", title: "พัฒนาทักษะ", description: "ฝึกปฏิบัติรายสัปดาห์", responsibleDisplayName: "Employee One", deadline: "2026-12-31", status: "not_started" as const };

  it("denies creation for an unrelated user", async () => {
    const service = { canActOnBehalfOf: jest.fn().mockResolvedValue(false), createDevelopmentPlanItem: jest.fn() } as any;
    const controller = new ProfileController(service);
    await expect(controller.createDevelopmentPlanItem(dto, { user: { sub: "attacker", roles: ["employee"] } })).rejects.toBeInstanceOf(ForbiddenException);
    expect(service.createDevelopmentPlanItem).not.toHaveBeenCalled();
  });

  it("persists the authenticated creator instead of a body-supplied identity", async () => {
    const service = { canActOnBehalfOf: jest.fn().mockResolvedValue(true), createDevelopmentPlanItem: jest.fn().mockResolvedValue({ itemId: "item-1" }) } as any;
    const controller = new ProfileController(service);
    await controller.createDevelopmentPlanItem({ ...dto, createdBy: "spoofed" }, { user: { sub: "employee-1", roles: ["employee"] } });
    expect(service.createDevelopmentPlanItem).toHaveBeenCalledWith(expect.objectContaining({ createdBy: "employee-1", description: dto.description, responsibleDisplayName: dto.responsibleDisplayName }));
  });
});
