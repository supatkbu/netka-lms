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
  let lessonProgressRepo: any;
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
    // Default: no relocated-workshop row found — courseId "course-1" here
    // has no entry in RELOCATED_WORKSHOP_LESSON_BY_COURSE anyway (only "72"
    // does), but this keeps hasIncompleteRelocatedWorkshop callable without
    // per-test setup for the tests that don't care about it.
    lessonProgressRepo = { findOneBy: jest.fn().mockResolvedValue({ userId: "user-1", lessonId: "lesson-1" }) };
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
      lessonProgressRepo,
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

// 2026-09 regression fix: course 72's certificate must also require the
// relocated Workshop Lesson (now under courseId 115) be completed, on top
// of the pre-existing practical_assessments.isRequired gate — see
// practical.module.ts's RELOCATED_WORKSHOP_LESSON_BY_COURSE and
// hasIncompleteRelocatedWorkshop.
describe("PracticalService.hasIncompleteRelocatedWorkshop / review() — relocated Workshop gate for course 72", () => {
  let assessmentRepo: any;
  let attemptRepo: any;
  let quizRepo: any;
  let quizAttemptRepo: any;
  let managerEvalRepo: any;
  let lessonProgressRepo: any;
  let certificates: any;
  let courses: any;
  let keycloakAdmin: any;
  let service: PracticalService;

  const RELOCATED_LESSON_ID = "34819893-7124-427f-8c48-53bbd24acae4";
  const attempt = {
    attemptId: "practical-attempt-72",
    userId: "user-1",
    courseId: "72",
    assessmentId: "assessment-72",
    status: "submitted",
  };
  const quiz = { courseId: "72", issuesCertificate: true, requireManagerApproval: false };

  beforeEach(() => {
    assessmentRepo = {
      findOneBy: jest.fn().mockResolvedValue({ assessmentId: "assessment-72", maxScore: 100 }),
      find: jest.fn().mockResolvedValue([{ assessmentId: "assessment-72", isRequired: true }]),
    };
    attemptRepo = {
      findOneBy: jest.fn().mockResolvedValue({ ...attempt }),
      save: jest.fn((x: any) => Promise.resolve(x)),
      find: jest.fn().mockResolvedValue([{ ...attempt, status: "passed" }]),
    };
    quizRepo = { findOneBy: jest.fn().mockResolvedValue(quiz) };
    quizAttemptRepo = { find: jest.fn().mockResolvedValue([{ userId: "user-1", courseId: "72", passed: true }]) };
    managerEvalRepo = { findOneBy: jest.fn() };
    lessonProgressRepo = { findOneBy: jest.fn().mockResolvedValue(undefined) }; // not yet completed
    certificates = {
      hasPendingOrIssued: jest.fn().mockResolvedValue(false),
      recordPendingApproval: jest.fn().mockResolvedValue({ approvalId: "approval-72", status: "pending" }),
      issue: jest.fn(),
    };
    courses = { get: jest.fn().mockResolvedValue({ courseId: "72", title: "01. Privacy Foundation" }) };
    keycloakAdmin = { listAllUsers: jest.fn().mockResolvedValue([{ id: "user-1", firstName: "Test", lastName: "User", username: "test.user" }]) };

    service = new PracticalService(
      assessmentRepo,
      attemptRepo,
      {} as any,
      quizRepo,
      quizAttemptRepo,
      managerEvalRepo,
      lessonProgressRepo,
      certificates,
      courses,
      keycloakAdmin,
      {} as any,
      {} as any
    );
  });

  it("hasIncompleteRelocatedWorkshop returns false for courses with no relocated-workshop mapping", async () => {
    await expect(service.hasIncompleteRelocatedWorkshop("user-1", "course-1")).resolves.toBe(false);
    expect(lessonProgressRepo.findOneBy).not.toHaveBeenCalled();
  });

  it("hasIncompleteRelocatedWorkshop returns true for course 72 when the relocated lesson has no lesson_progress row yet", async () => {
    await expect(service.hasIncompleteRelocatedWorkshop("user-1", "72")).resolves.toBe(true);
    expect(lessonProgressRepo.findOneBy).toHaveBeenCalledWith({ userId: "user-1", lessonId: RELOCATED_LESSON_ID });
  });

  it("hasIncompleteRelocatedWorkshop returns false once the relocated lesson has a lesson_progress row", async () => {
    lessonProgressRepo.findOneBy.mockResolvedValue({ userId: "user-1", lessonId: RELOCATED_LESSON_ID });

    await expect(service.hasIncompleteRelocatedWorkshop("user-1", "72")).resolves.toBe(false);
  });

  it("review() does NOT record a pending certificate approval for course 72 while the relocated Workshop is still incomplete, even though the practical assessment itself just passed", async () => {
    await service.review("practical-attempt-72", { status: "passed", comment: "ok" }, "reviewer-1");

    expect(certificates.recordPendingApproval).not.toHaveBeenCalled();
  });

  it("review() DOES record a pending certificate approval for course 72 once the relocated Workshop is also complete", async () => {
    lessonProgressRepo.findOneBy.mockResolvedValue({ userId: "user-1", lessonId: RELOCATED_LESSON_ID });

    await service.review("practical-attempt-72", { status: "passed", comment: "ok" }, "reviewer-1");

    expect(certificates.recordPendingApproval).toHaveBeenCalledWith("user-1", "Test User", "72", "01. Privacy Foundation");
  });
});
