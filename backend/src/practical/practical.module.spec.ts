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
  let teamMembershipRepo: any;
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
    // Reviewer "reviewer-1" is user-1's real manager by default, so these
    // tests (about cert-issuance logic, not authorization) exercise the
    // authorized path without each call site needing isAdmin:true — the
    // dedicated team-scoping describe block below covers the ForbiddenException
    // path itself.
    teamMembershipRepo = { findOneBy: jest.fn().mockResolvedValue({ userId: "user-1", managerId: "reviewer-1" }), find: jest.fn().mockResolvedValue([]) };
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
      teamMembershipRepo,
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
  let teamMembershipRepo: any;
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
    teamMembershipRepo = { findOneBy: jest.fn().mockResolvedValue({ userId: "user-1", managerId: "reviewer-1" }), find: jest.fn().mockResolvedValue([]) };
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
      teamMembershipRepo,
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

// 2026-09-11 fix: /practical/attempts/pending and .../review previously had
// no team-boundary check at all — any manager (or admin) could see and
// decide every employee's submission company-wide, not just their own
// team's. Found during a manager-role page audit; this is the one endpoint
// pair in this codebase that had missed the assertIsThisManager/
// canActOnBehalfOf pattern every other manager-facing route already has.
describe("PracticalService team-boundary scoping — listPendingAttempts / review", () => {
  let attemptRepo: any;
  let teamMembershipRepo: any;
  let keycloakAdmin: any;
  let service: PracticalService;

  const teamAttempt = { attemptId: "attempt-team", userId: "report-1", courseId: "course-1", assessmentId: "assessment-1", status: "submitted" };
  const otherTeamAttempt = { attemptId: "attempt-other", userId: "stranger-1", courseId: "course-1", assessmentId: "assessment-1", status: "submitted" };

  beforeEach(() => {
    attemptRepo = {
      find: jest.fn().mockResolvedValue([teamAttempt, otherTeamAttempt]),
      findOneBy: jest.fn((where: any) => Promise.resolve(where.attemptId === "attempt-team" ? { ...teamAttempt } : { ...otherTeamAttempt })),
      save: jest.fn((x: any) => Promise.resolve(x)),
    };
    // manager-1 manages report-1 only — stranger-1 reports to someone else
    teamMembershipRepo = {
      find: jest.fn().mockResolvedValue([{ userId: "report-1", managerId: "manager-1" }]),
      findOneBy: jest.fn(({ userId, managerId }: any) =>
        Promise.resolve(userId === "report-1" && managerId === "manager-1" ? { userId: "report-1", managerId: "manager-1" } : null)
      ),
    };
    keycloakAdmin = { listAllUsers: jest.fn().mockResolvedValue([]) };
    // assessmentRepo/quizRepo just need to no-op safely past the auth check —
    // findOneBy resolving null/undefined makes maybeIssueCertificate's own
    // `if (!quiz ...) return;` short-circuit immediately, and assessment?.
    // maxScore is optional-chained. Not the focus of this describe block.
    const assessmentRepo = { findOneBy: jest.fn().mockResolvedValue(undefined) };
    const quizRepo = { findOneBy: jest.fn().mockResolvedValue(undefined) };

    service = new PracticalService(
      assessmentRepo as any,
      attemptRepo,
      {} as any,
      quizRepo as any,
      {} as any,
      { findOneBy: jest.fn() } as any,
      { findOneBy: jest.fn() } as any,
      teamMembershipRepo,
      {} as any,
      {} as any,
      keycloakAdmin,
      {} as any,
      {} as any
    );
  });

  it("listPendingAttempts scopes a manager to only their own real team's submissions", async () => {
    const result = await service.listPendingAttempts("manager-1", false);
    expect(result.map((a) => a.attemptId)).toEqual(["attempt-team"]);
  });

  it("listPendingAttempts returns everything company-wide for admin", async () => {
    const result = await service.listPendingAttempts("admin-1", true);
    expect(result.map((a) => a.attemptId).sort()).toEqual(["attempt-other", "attempt-team"]);
    expect(teamMembershipRepo.find).not.toHaveBeenCalled();
  });

  it("review() rejects a manager reviewing an attempt from someone NOT on their real team", async () => {
    await expect(service.review("attempt-other", { status: "passed" }, "manager-1", false)).rejects.toThrow(
      "ตรวจงานปฏิบัติได้เฉพาะของสมาชิกในทีมตนเองเท่านั้น"
    );
    expect(attemptRepo.save).not.toHaveBeenCalled();
  });

  it("review() allows a manager to review their own real team member's attempt", async () => {
    await service.review("attempt-team", { status: "passed", comment: "ok" }, "manager-1", false);
    expect(attemptRepo.save).toHaveBeenCalled();
  });

  it("review() allows admin to review anyone's attempt regardless of team", async () => {
    await service.review("attempt-other", { status: "passed" }, "admin-1", true);
    expect(attemptRepo.save).toHaveBeenCalled();
  });
});
