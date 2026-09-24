import { ForbiddenException } from "@nestjs/common";
import { QuizAttemptsController } from "./quiz.controller";

// Ownership checks for the "ผลการสอบ" (quiz results) routes — self-or-admin,
// same boundary as the existing :userId/scores route (see
// QuizAttemptsController.getScores) and CertificatesController's ":id/pdf"
// pattern. A learner may read/download their own results; nobody may read
// another user's without the admin role.
describe("QuizAttemptsController — ผลการสอบ ownership", () => {
  const service = {
    getResultsForUser: jest.fn(),
    generateResultsPdfForUser: jest.fn(),
  } as any;
  const controller = new QuizAttemptsController(service);

  beforeEach(() => jest.clearAllMocks());

  it("getResults() lets a user read their own results", () => {
    controller.getResults("user-1", { user: { sub: "user-1", roles: ["employee"] } });
    expect(service.getResultsForUser).toHaveBeenCalledWith("user-1");
  });

  it("getResults() rejects reading another user's results without admin", () => {
    expect(() => controller.getResults("user-1", { user: { sub: "user-2", roles: ["employee"] } })).toThrow(
      ForbiddenException
    );
    expect(service.getResultsForUser).not.toHaveBeenCalled();
  });

  it("getResults() lets an admin read any user's results", () => {
    controller.getResults("user-1", { user: { sub: "admin-1", roles: ["admin"] } });
    expect(service.getResultsForUser).toHaveBeenCalledWith("user-1");
  });

  it("getResultsPdf() rejects downloading another user's PDF without admin", async () => {
    const res = { setHeader: jest.fn() } as any;
    await expect(
      controller.getResultsPdf("user-1", { user: { sub: "user-2", roles: ["employee"] } }, res)
    ).rejects.toThrow(ForbiddenException);
    expect(service.generateResultsPdfForUser).not.toHaveBeenCalled();
  });

  it("getResultsPdf() streams the PDF for the owning user", async () => {
    const doc = { pipe: jest.fn() };
    service.generateResultsPdfForUser.mockResolvedValue(doc);
    const res = { setHeader: jest.fn() } as any;

    await controller.getResultsPdf("user-1", { user: { sub: "user-1", roles: ["employee"] } }, res);

    expect(service.generateResultsPdfForUser).toHaveBeenCalledWith("user-1");
    expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "application/pdf");
    expect(doc.pipe).toHaveBeenCalledWith(res);
  });
});
