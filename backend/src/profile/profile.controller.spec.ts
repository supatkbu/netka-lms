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
