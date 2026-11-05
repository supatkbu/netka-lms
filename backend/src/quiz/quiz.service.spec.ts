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
  let setAssignmentRepo: any;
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
    setAssignmentRepo = {};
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
      setAssignmentRepo,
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
});

// Admin-pinned question set (NET501 fixed certification forms A/B/C): a
// QuizSetAssignment row overrides the random "anything but last time" draw.
describe("QuizService — admin-pinned question set", () => {
  const questions = Array.from({ length: 60 }, (_, i) => ({
    questionText: `Q${i}`,
    choices: ["a", "b", "c", "d"],
    correctIndex: 0,
    status: "ready",
  }));
  const quiz = {
    quizId: "quiz-1",
    courseId: "net501",
    status: "published",
    questions,
    questionsPerSet: 20,
    randomizeQuestions: true,
    shuffleChoices: true,
    requireLessonComplete: false,
    examType: "Final Exam",
  };
  let quizRepo: any;
  let attemptRepo: any;
  let draftRepo: any;
  let setAssignmentRepo: any;
  let enrollments: any;
  let service: QuizService;

  beforeEach(() => {
    quizRepo = { findOneBy: jest.fn().mockResolvedValue(quiz) };
    attemptRepo = {
      count: jest.fn().mockResolvedValue(0),
      findOne: jest.fn().mockResolvedValue({ setIndex: 1 }),
      find: jest.fn().mockResolvedValue([]),
    };
    draftRepo = {
      findOneBy: jest.fn().mockResolvedValue(null),
      save: jest.fn().mockImplementation(async (d: any) => ({ ...d, draftId: "draft-1" })),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    setAssignmentRepo = {
      findOneBy: jest.fn().mockResolvedValue(null),
      findBy: jest.fn().mockResolvedValue([]),
      upsert: jest.fn().mockResolvedValue(undefined),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    enrollments = { findAllForCourse: jest.fn().mockResolvedValue([]) };
    const content = { getLastResetAt: jest.fn().mockResolvedValue(null) };
    service = new QuizService(
      quizRepo,
      attemptRepo,
      draftRepo,
      setAssignmentRepo,
      {} as any,
      enrollments,
      {} as any,
      content as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any
    );
  });

  it("serves exactly the pinned set, even if it is the set the last attempt used", async () => {
    setAssignmentRepo.findOneBy.mockResolvedValue({ setIndex: 1 });
    for (let run = 0; run < 10; run++) {
      const res: any = await service.startAttempt("net501", "user-1");
      expect(res.questionOrder).toHaveLength(20);
      expect(res.questionOrder.every((i: number) => i >= 20 && i < 40)).toBe(true);
    }
  });

  it("without a pin, never repeats the last attempt's set", async () => {
    for (let run = 0; run < 20; run++) {
      const res: any = await service.startAttempt("net501", "user-1");
      expect(res.questionOrder.some((i: number) => i >= 20 && i < 40)).toBe(false);
    }
  });

  it("pinning discards an in-progress draft so the new set takes effect", async () => {
    await service.setSetAssignment("net501", "user-1", 2, "admin-1");
    expect(draftRepo.delete).toHaveBeenCalledWith({ userId: "user-1", courseId: "net501" });
    expect(setAssignmentRepo.upsert).toHaveBeenCalledWith(
      { userId: "user-1", courseId: "net501", setIndex: 2, assignedBy: "admin-1" },
      ["userId", "courseId"]
    );
  });

  it("clearing the pin deletes the assignment row", async () => {
    await service.setSetAssignment("net501", "user-1", null);
    expect(setAssignmentRepo.delete).toHaveBeenCalledWith({ userId: "user-1", courseId: "net501" });
    expect(setAssignmentRepo.upsert).not.toHaveBeenCalled();
  });

  it("rejects a set index that does not exist", async () => {
    await expect(service.setSetAssignment("net501", "user-1", 3)).rejects.toThrow();
    expect(setAssignmentRepo.upsert).not.toHaveBeenCalled();
  });

  it("rejects pinning on a single-set quiz", async () => {
    quizRepo.findOneBy.mockResolvedValue({ ...quiz, questions: questions.slice(0, 15) });
    await expect(service.setSetAssignment("net501", "user-1", 0)).rejects.toThrow();
  });
});
