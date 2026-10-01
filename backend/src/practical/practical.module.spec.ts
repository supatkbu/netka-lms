import { PracticalService } from "./practical.module";

// Confirmed engineering decision (2026-08-26): a required practical's last
// approval no longer issues a real certificate directly (the SECOND of the
// two trigger points the decision covers — see practical.module.ts's
// maybeIssueCertificate, called from review()) — it records eligibility for
// admin approval instead, same as QuizService's own trigger point (see
// quiz.service.spec.ts).
describe("PracticalService.review — admin-approval-gated certificate issuance", () => {
  let assessmentRepo: any;
  let attemptRepo: any;
  let attachmentRepo: any;
  let quizRepo: any;
  let quizAttemptRepo: any;
  let managerEvalRepo: any;
  let certificates: any;
  let courses: any;
  let keycloakAdmin: any;
  let storage: any;
  let notifications: any;
  let service: PracticalService;

  const attempt = {
    attemptId: "practical-attempt-1",
    userId: "user-1",
    courseId: "course-1",
    assessmentId: "assessment-1",
    status: "submitted",
  };
  const quiz = { courseId: "course-1", issuesCertificate: true, requireManagerApproval: false };

  beforeEach(() => {
    assessmentRepo = {
      findOneBy: jest.fn().mockResolvedValue({ assessmentId: "assessment-1", maxScore: 100 }),
      find: jest.fn().mockResolvedValue([{ assessmentId: "assessment-1", isRequired: true }]),
    };
    attemptRepo = {
      findOneBy: jest.fn().mockResolvedValue({ ...attempt }),
      save: jest.fn((x: any) => Promise.resolve(x)),
      find: jest.fn().mockResolvedValue([{ ...attempt, status: "passed" }]),
    };
    attachmentRepo = {};
    quizRepo = { findOneBy: jest.fn().mockResolvedValue(quiz) };
    quizAttemptRepo = { find: jest.fn().mockResolvedValue([{ userId: "user-1", courseId: "course-1", passed: true }]) };
    managerEvalRepo = { findOneBy: jest.fn() };
    certificates = {
      hasPendingOrIssued: jest.fn().mockResolvedValue(false),
      recordPendingApproval: jest.fn().mockResolvedValue({ approvalId: "approval-1", status: "pending" }),
      issue: jest.fn(),
    };
    courses = { get: jest.fn().mockResolvedValue({ courseId: "course-1", title: "Course One" }) };
    keycloakAdmin = { listAllUsers: jest.fn().mockResolvedValue([{ id: "user-1", firstName: "Test", lastName: "User", username: "test.user" }]) };
    storage = {};
    notifications = {};

    service = new PracticalService(
      assessmentRepo,
      attemptRepo,
      attachmentRepo,
      quizRepo,
      quizAttemptRepo,
      managerEvalRepo,
      certificates,
      courses,
      keycloakAdmin,
      storage,
      notifications
    );
  });

  it("records a pending approval when the last required practical is passed — never calls certificates.issue() directly", async () => {
    await service.review("practical-attempt-1", { status: "passed", comment: "ok" }, "reviewer-1");

    expect(certificates.recordPendingApproval).toHaveBeenCalledWith("user-1", "Test User", "course-1", "Course One");
    expect(certificates.issue).not.toHaveBeenCalled();
  });

  it("does not queue a second pending approval when one is already pending or a certificate already exists", async () => {
    certificates.hasPendingOrIssued.mockResolvedValue(true);

    await service.review("practical-attempt-1", { status: "passed" }, "reviewer-1");

    expect(certificates.recordPendingApproval).not.toHaveBeenCalled();
  });

  it("does not touch certificates on a failed review", async () => {
    await service.review("practical-attempt-1", { status: "failed", comment: "not enough" }, "reviewer-1");

    expect(certificates.recordPendingApproval).not.toHaveBeenCalled();
    expect(certificates.issue).not.toHaveBeenCalled();
  });
});
