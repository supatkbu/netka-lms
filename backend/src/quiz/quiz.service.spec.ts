import { QuizService } from "./quiz.service";

// Confirmed engineering decision (2026-08-26): passing a quiz no longer
// issues a real certificate immediately — it only records eligibility for
// admin approval (CertificatesService.recordPendingApproval). These tests
// exercise correctAttempt() (the admin grading-correction path, one of the
// two call sites the decision covers — see quiz.service.ts ~line 220) since
// it reaches the exact same certificate-issuance branch as submit() without
// needing to mock the full question-shuffling/attempt-draft machinery
// submit() itself requires.
describe("QuizService — admin-approval-gated certificate issuance", () => {
  let quizRepo: any;
  let attemptRepo: any;
  let draftRepo: any;
  let managerEvalRepo: any;
  let enrollments: any;
  let certificates: any;
  let content: any;
  let courses: any;
  let keycloakAdmin: any;
  let practicals: any;
  let notifications: any;
  let service: QuizService;

  const attempt = {
    quizAttemptId: "attempt-1",
    userId: "user-1",
    courseId: "course-1",
    enrollmentId: "enrollment-1",
    score: 60,
  };
  const quiz = { courseId: "course-1", passScore: 80, issuesCertificate: true, keepBestScore: false };

  beforeEach(() => {
    quizRepo = { findOneBy: jest.fn().mockResolvedValue(quiz) };
    attemptRepo = {
      findOneBy: jest.fn().mockResolvedValue(attempt),
      update: jest.fn().mockResolvedValue(undefined),
      find: jest.fn().mockResolvedValue([{ ...attempt, passed: true }]),
      findOneByOrFail: jest.fn().mockResolvedValue({ ...attempt, passed: true }),
    };
    draftRepo = {};
    managerEvalRepo = { findOneBy: jest.fn() };
    enrollments = { markPassed: jest.fn().mockResolvedValue(undefined), markQuizFailed: jest.fn().mockResolvedValue(undefined) };
    certificates = {
      hasPendingOrIssued: jest.fn().mockResolvedValue(false),
      recordPendingApproval: jest.fn().mockResolvedValue({ approvalId: "approval-1", status: "pending" }),
      issue: jest.fn(),
      findForUser: jest.fn().mockResolvedValue([]),
    };
    content = {};
    courses = { get: jest.fn().mockResolvedValue({ courseId: "course-1", title: "Course One" }) };
    keycloakAdmin = { listAllUsers: jest.fn().mockResolvedValue([{ id: "user-1", firstName: "Test", lastName: "User", username: "test.user" }]) };
    practicals = {
      hasUnpassedRequiredPractical: jest.fn().mockResolvedValue(false),
      hasIncompleteRelocatedWorkshop: jest.fn().mockResolvedValue(false),
    };
    notifications = { notifyManagerCourseCompleted: jest.fn() };

    service = new QuizService(
      quizRepo,
      attemptRepo,
      draftRepo,
      managerEvalRepo,
      enrollments,
      certificates,
      content,
      courses,
      keycloakAdmin,
      practicals,
      notifications
    );
  });

  it("records a pending approval on pass — never calls certificates.issue() directly", async () => {
    await service.correctAttempt("attempt-1", { score: 90, passed: true });

    expect(certificates.recordPendingApproval).toHaveBeenCalledWith("user-1", "Test User", "course-1", "Course One");
    expect(certificates.issue).not.toHaveBeenCalled();
    expect(enrollments.markPassed).toHaveBeenCalledWith("enrollment-1");
  });

  it("does not queue a second pending approval when one is already pending or a certificate already exists", async () => {
    certificates.hasPendingOrIssued.mockResolvedValue(true);

    await service.correctAttempt("attempt-1", { score: 90, passed: true });

    expect(certificates.recordPendingApproval).not.toHaveBeenCalled();
  });

  it("does not touch certificates at all on a failed correction", async () => {
    attemptRepo.find.mockResolvedValue([{ ...attempt, passed: false }]);
    attemptRepo.findOneByOrFail.mockResolvedValue({ ...attempt, passed: false });

    await service.correctAttempt("attempt-1", { score: 40, passed: false });

    expect(certificates.recordPendingApproval).not.toHaveBeenCalled();
    expect(certificates.issue).not.toHaveBeenCalled();
    expect(enrollments.markQuizFailed).toHaveBeenCalledWith("enrollment-1");
  });

  it("skips recording a pending approval while a required practical is still unpassed (same gate as before)", async () => {
    practicals.hasUnpassedRequiredPractical.mockResolvedValue(true);

    await service.correctAttempt("attempt-1", { score: 90, passed: true });

    expect(certificates.recordPendingApproval).not.toHaveBeenCalled();
    expect(certificates.issue).not.toHaveBeenCalled();
  });

  // 2026-09 regression fix: course 72's certificate also requires the
  // relocated Workshop Lesson (now under courseId 115) be completed — see
  // PracticalService.hasIncompleteRelocatedWorkshop.
  it("skips recording a pending approval while the relocated Workshop (course 72) is still incomplete", async () => {
    practicals.hasIncompleteRelocatedWorkshop.mockResolvedValue(true);

    await service.correctAttempt("attempt-1", { score: 90, passed: true });

    expect(certificates.recordPendingApproval).not.toHaveBeenCalled();
    expect(certificates.issue).not.toHaveBeenCalled();
  });
});
