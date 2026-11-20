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
  let lessonProgressRepo: any;
  let teamRepo: any;
  let service: PracticalService;

  const attempt = {
    attemptId: "practical-attempt-1",
    userId: "user-1",
    courseId: "course-1",
    assessmentId: "assessment-1",
    status: "submitted",
  };
  const admin = { userId: "reviewer-1", isAdmin: true, isManager: false };
  const manager = { userId: "mgr-1", isAdmin: false, isManager: true };
  // Legacy rows may still carry requireManagerApproval=true. Admin now owns
  // certificate approval, so that legacy flag must not block the queue.
  const quiz = { courseId: "course-1", issuesCertificate: true, requireManagerApproval: true };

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
    lessonProgressRepo = { findOneBy: jest.fn().mockResolvedValue({ done: true }) };
    teamRepo = { find: jest.fn().mockResolvedValue([]), findOneBy: jest.fn().mockResolvedValue(null) };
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
      teamRepo,
      certificates,
      courses,
      keycloakAdmin,
      storage,
      notifications
    );
  });

  it("records a pending approval when the last required practical is passed — never calls certificates.issue() directly", async () => {
    await service.review("practical-attempt-1", { status: "passed", comment: "ok" }, admin);

    expect(certificates.recordPendingApproval).toHaveBeenCalledWith("user-1", "Test User", "course-1", "Course One");
    expect(certificates.issue).not.toHaveBeenCalled();
  });

  it("does not queue a second pending approval when one is already pending or a certificate already exists", async () => {
    certificates.hasPendingOrIssued.mockResolvedValue(true);

    await service.review("practical-attempt-1", { status: "passed" }, admin);

    expect(certificates.recordPendingApproval).not.toHaveBeenCalled();
  });

  it("does not touch certificates on a failed review", async () => {
    await service.review("practical-attempt-1", { status: "failed", comment: "not enough" }, admin);

    expect(certificates.recordPendingApproval).not.toHaveBeenCalled();
    expect(certificates.issue).not.toHaveBeenCalled();
  });

  describe("team scope (2026-10-20)", () => {
    it("a manager reviews a direct report's attempt", async () => {
      teamRepo.findOneBy.mockResolvedValue({ userId: "user-1", managerId: "mgr-1" });
      await expect(service.review("practical-attempt-1", { status: "failed" }, manager)).resolves.toBeDefined();
    });

    it("a manager cannot review someone outside their team", async () => {
      teamRepo.findOneBy.mockResolvedValue({ userId: "user-1", managerId: "someone-else" });
      await expect(service.review("practical-attempt-1", { status: "passed" }, manager)).rejects.toThrow(/ทีมของคุณ/);
      expect(attemptRepo.save).not.toHaveBeenCalled();
    });

    it("a manager cannot review their own attempt", async () => {
      attemptRepo.findOneBy.mockResolvedValue({ ...attempt, userId: "mgr-1" });
      await expect(service.review("practical-attempt-1", { status: "passed" }, manager)).rejects.toThrow(/ตัวเอง/);
    });

    it("the pending queue for a manager is limited to the team's user ids", async () => {
      teamRepo.find.mockResolvedValue([{ userId: "user-1", managerId: "mgr-1" }]);
      attemptRepo.find.mockResolvedValue([{ ...attempt }]);
      const rows = await service.listPendingAttempts(manager);
      expect(teamRepo.find).toHaveBeenCalledWith({ where: { managerId: "mgr-1" } });
      expect(attemptRepo.find.mock.calls[0][0].where.userId).toBeDefined();
      expect(rows).toHaveLength(1);
    });

    it("a manager with no team sees an empty queue without querying attempts", async () => {
      teamRepo.find.mockResolvedValue([]);
      await expect(service.listPendingAttempts(manager)).resolves.toEqual([]);
      expect(attemptRepo.find).not.toHaveBeenCalled();
    });

    it("an admin sees the whole queue", async () => {
      attemptRepo.find.mockResolvedValue([{ ...attempt }]);
      await service.listPendingAttempts(admin);
      expect(teamRepo.find).not.toHaveBeenCalled();
      expect(attemptRepo.find.mock.calls[0][0].where).toEqual({ status: "submitted" });
    });

    it("attachments: the owner and the team's manager can list, a stranger cannot", async () => {
      attachmentRepo.find = jest.fn().mockResolvedValue([]);
      await expect(service.listAttachments("practical-attempt-1", { userId: "user-1", isAdmin: false, isManager: false })).resolves.toEqual([]);
      teamRepo.findOneBy.mockResolvedValue({ userId: "user-1", managerId: "mgr-1" });
      await expect(service.listAttachments("practical-attempt-1", manager)).resolves.toEqual([]);
      await expect(
        service.listAttachments("practical-attempt-1", { userId: "stranger", isAdmin: false, isManager: false })
      ).rejects.toThrow();
    });
  });
});
