import { BadRequestException, ForbiddenException, ServiceUnavailableException } from "@nestjs/common";
import { EnrollmentsService } from "./enrollments.service";

describe("EnrollmentsService", () => {
  const dto = { userId: "user-1", courseId: "course-1", type: "self" as const };
  const makeService = () => {
    const repo = {
      create: jest.fn((value) => ({ enrollmentId: "enrollment-1", ...value })),
      save: jest.fn(async (value) => value),
      findOneBy: jest.fn(),
      find: jest.fn(),
    } as any;
    const courseMetaRepo = { findOneBy: jest.fn().mockResolvedValue({ courseId: "course-1", visibility: "all" }) } as any;
    const practicalAttemptRepo = { delete: jest.fn().mockResolvedValue({ affected: 0 }) } as any;
    const teamMembershipRepo = { findOneBy: jest.fn() } as any;
    const moodle = { enrolUser: jest.fn().mockResolvedValue(undefined) } as any;
    const moodleUsers = { getOrCreateMoodleUserId: jest.fn().mockResolvedValue(77) } as any;
    const departments = {
      getUserDepartment: jest.fn(),
      getMandatoryCourseIds: jest.fn(),
      getRuleCourseTargets: jest.fn(),
    } as any;
    return {
      service: new EnrollmentsService(repo, courseMetaRepo, practicalAttemptRepo, teamMembershipRepo, moodle, moodleUsers, departments),
      repo,
      courseMetaRepo,
      practicalAttemptRepo,
      teamMembershipRepo,
      moodle,
      moodleUsers,
      departments,
    };
  };

  describe("markPassedForCourse (course completes without a quiz)", () => {
    it("marks an in-progress enrollment passed at 100%", async () => {
      const { service, repo } = makeService();
      repo.update = jest.fn().mockResolvedValue({ affected: 1 });
      repo.findOneBy.mockResolvedValueOnce({ enrollmentId: "enrollment-1", userId: "user-1", courseId: "course-1", status: "in-progress" });
      await expect(service.markPassedForCourse("user-1", "course-1")).resolves.toBe(true);
      expect(repo.update).toHaveBeenCalledWith("enrollment-1", { status: "passed", progressPercent: 100 });
    });

    it("also completes an overdue enrollment", async () => {
      const { service, repo } = makeService();
      repo.update = jest.fn().mockResolvedValue({ affected: 1 });
      repo.findOneBy.mockResolvedValueOnce({ enrollmentId: "enrollment-1", status: "overdue" });
      await expect(service.markPassedForCourse("user-1", "course-1")).resolves.toBe(true);
    });

    it("is idempotent for an already-passed enrollment", async () => {
      const { service, repo } = makeService();
      repo.update = jest.fn();
      repo.findOneBy.mockResolvedValueOnce({ enrollmentId: "enrollment-1", status: "passed" });
      await expect(service.markPassedForCourse("user-1", "course-1")).resolves.toBe(false);
      expect(repo.update).not.toHaveBeenCalled();
    });

    it("never revives a withdrawn enrollment", async () => {
      const { service, repo } = makeService();
      repo.update = jest.fn();
      repo.findOneBy.mockResolvedValueOnce({ enrollmentId: "enrollment-1", status: "withdrawn" });
      await expect(service.markPassedForCourse("user-1", "course-1")).resolves.toBe(false);
      expect(repo.update).not.toHaveBeenCalled();
    });

    it("does nothing when the user has no enrollment (e.g. admin previewing)", async () => {
      const { service, repo } = makeService();
      repo.update = jest.fn();
      repo.findOneBy.mockResolvedValueOnce(null);
      await expect(service.markPassedForCourse("user-1", "course-1")).resolves.toBe(false);
      expect(repo.update).not.toHaveBeenCalled();
    });
  });

  it("rejects an enrollment when the course does not exist", async () => {
    const { service, courseMetaRepo, repo } = makeService();
    courseMetaRepo.findOneBy.mockResolvedValueOnce(null);
    await expect(service.create(dto)).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.save).not.toHaveBeenCalled();
  });

  it("provisions the Moodle user, enrolls it and persists the local record", async () => {
    const { service, repo, moodle, moodleUsers } = makeService();
    const result = await service.create(dto);
    expect(moodleUsers.getOrCreateMoodleUserId).toHaveBeenCalledWith("user-1");
    expect(moodle.enrolUser).toHaveBeenCalledWith(77, "course-1");
    expect(repo.save).toHaveBeenCalledWith(expect.objectContaining({ status: "in-progress", courseId: "course-1" }));
    expect(result.enrollmentId).toBe("enrollment-1");
  });

  it("rejects and does not persist locally when Moodle is temporarily unavailable", async () => {
    const { service, repo, moodle } = makeService();
    moodle.enrolUser.mockRejectedValueOnce(new Error("offline"));
    await expect(service.create(dto)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(repo.save).not.toHaveBeenCalled();
  });

  it("withdrawing clears this learner's practical-assessment history for the course", async () => {
    const { service, repo, practicalAttemptRepo } = makeService();
    const enrollment = { enrollmentId: "enrollment-1", userId: "user-1", courseId: "course-1", status: "in-progress" };
    repo.findOneBy.mockResolvedValueOnce(enrollment);

    await service.withdraw("enrollment-1", "user-1");

    expect(repo.save).toHaveBeenCalledWith(expect.objectContaining({ status: "withdrawn" }));
    expect(practicalAttemptRepo.delete).toHaveBeenCalledWith({ userId: "user-1", courseId: "course-1" });
  });

  it("does not auto-enroll mandatory courses unless MANDATORY_AUTO_ENROLL=true", async () => {
    const { service, repo, departments } = makeService();
    departments.getUserDepartment.mockResolvedValue({ department: "Finance" });
    departments.getRuleCourseTargets.mockResolvedValue([{ courseId: "course-1", deadlineDays: 7 }]);
    repo.find.mockResolvedValue([]);

    await service.findAllForUser("user-1");

    expect(repo.create).not.toHaveBeenCalled();
    expect(departments.getUserDepartment).not.toHaveBeenCalled();
  });

  describe("with MANDATORY_AUTO_ENROLL=true", () => {
    beforeEach(() => { process.env.MANDATORY_AUTO_ENROLL = "true"; });
    afterEach(() => { delete process.env.MANDATORY_AUTO_ENROLL; });

  it("persists department-policy auto-enrollments as mandatory", async () => {
    const { service, repo, departments } = makeService();
    departments.getUserDepartment.mockResolvedValue({ department: "Finance" });
    departments.getMandatoryCourseIds.mockResolvedValue([]);
    departments.getRuleCourseTargets.mockResolvedValue([{ courseId: "course-1", deadlineDays: 7 }]);
    repo.find.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    await service.findAllForUser("user-1");

    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({
      courseId: "course-1",
      type: "assigned",
      assignedBy: "department-policy",
      assignmentType: "mandatory",
    }));
  });

  it("skips (not throws) a mandatory auto-enrollment whose Moodle enrollment fails, and does not persist it", async () => {
    const { service, repo, departments, moodle } = makeService();
    departments.getUserDepartment.mockResolvedValue({ department: "Finance" });
    departments.getMandatoryCourseIds.mockResolvedValue([]);
    departments.getRuleCourseTargets.mockResolvedValue([{ courseId: "course-1", deadlineDays: 7 }]);
    repo.find.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    moodle.enrolUser.mockRejectedValueOnce(new Error("offline"));

    // Must resolve, not reject — this runs on every dashboard/catalog/
    // discussion/profile/skill-gap read via findAllForUser, so a transient
    // Moodle failure for one mandatory course must not 503 that unrelated
    // page load for the caller.
    await expect(service.findAllForUser("user-1")).resolves.toBeDefined();
    expect(repo.create).not.toHaveBeenCalled();
    expect(repo.save).not.toHaveBeenCalledWith(expect.objectContaining({ courseId: "course-1" }));
  });
  });

  // Prerequisite gate (isPrerequisiteSatisfied / checkPrerequisite) — the
  // course-lock rule re-enabled today: a course with a
  // CourseMeta.prerequisiteCourseId must not be enrollable until the user
  // has a `status: "passed"` enrollment row for that prerequisite. This is
  // the single method shared by self-enroll (create, below), the
  // manager-approval request path, and the department-mandatory auto-sync,
  // so covering it here covers all three gates at once.
  describe("prerequisite gate", () => {
    it("rejects self-enroll when the prerequisite course has not been passed", async () => {
      const { service, courseMetaRepo, repo } = makeService();
      courseMetaRepo.findOneBy.mockResolvedValue({
        courseId: "course-1",
        visibility: "all",
        prerequisiteCourseId: "course-0",
      });
      repo.findOneBy.mockResolvedValue(null); // no "passed" row for course-0
      await expect(service.create(dto)).rejects.toBeInstanceOf(BadRequestException);
      expect(repo.save).not.toHaveBeenCalled();
    });

    it("rejects with a human-readable message naming the unmet prerequisite", async () => {
      const { service, courseMetaRepo, repo } = makeService();
      courseMetaRepo.findOneBy.mockResolvedValue({
        courseId: "course-1",
        visibility: "all",
        prerequisiteCourseId: "course-0",
      });
      repo.findOneBy.mockResolvedValue(null);
      await expect(service.create(dto)).rejects.toMatchObject({
        message: expect.stringContaining("ต้องผ่านรายวิชา"),
      });
    });

    it("allows self-enroll once the prerequisite course is passed", async () => {
      const { service, courseMetaRepo, repo } = makeService();
      courseMetaRepo.findOneBy.mockResolvedValue({
        courseId: "course-1",
        visibility: "all",
        prerequisiteCourseId: "course-0",
      });
      repo.findOneBy.mockResolvedValue({ userId: "user-1", courseId: "course-0", status: "passed" });
      await expect(service.create(dto)).resolves.toEqual(expect.objectContaining({ enrollmentId: "enrollment-1" }));
      expect(repo.save).toHaveBeenCalled();
    });

    it("checkPrerequisite reports satisfied:true when the course has no prerequisite", async () => {
      const { service, courseMetaRepo } = makeService();
      courseMetaRepo.findOneBy.mockResolvedValue({ courseId: "course-1", visibility: "all" });
      await expect(service.checkPrerequisite("user-1", "course-1")).resolves.toEqual({ satisfied: true });
    });

    it("checkPrerequisite reports satisfied:false with a message when unmet", async () => {
      const { service, courseMetaRepo, repo } = makeService();
      courseMetaRepo.findOneBy.mockResolvedValue({
        courseId: "course-1",
        visibility: "all",
        prerequisiteCourseId: "course-0",
      });
      repo.findOneBy.mockResolvedValue(null);
      const result = await service.checkPrerequisite("user-1", "course-1");
      expect(result.satisfied).toBe(false);
      expect(result.message).toEqual(expect.stringContaining("course-0"));
    });
  });

  // Admin own-access bypass (EnrollmentsController.create computes
  // bypassLocks = isAdmin && targetUserId === callerId — true only when a
  // real admin enrolls THEMSELVES, never when assigning someone else).
  describe("bypassLocks (admin own-access enrollment)", () => {
    it("skips both the department-visibility and prerequisite gates when bypassLocks is true", async () => {
      const { service, courseMetaRepo, repo, departments } = makeService();
      courseMetaRepo.findOneBy.mockResolvedValue({
        courseId: "course-1",
        visibility: "department",
        visibleDepartments: ["Finance"],
        prerequisiteCourseId: "course-0",
      });
      departments.getUserDepartment.mockResolvedValue(null); // no department on file — would normally fail isVisibleToUser
      repo.findOneBy.mockResolvedValue(null); // prerequisite not passed — would normally fail checkPrerequisite

      await expect(service.create(dto, true)).resolves.toEqual(expect.objectContaining({ enrollmentId: "enrollment-1" }));
      expect(repo.save).toHaveBeenCalled();
    });

    it("still enforces both gates when an admin enrolls another employee (bypassLocks defaults to false)", async () => {
      const { service, courseMetaRepo, repo } = makeService();
      courseMetaRepo.findOneBy.mockResolvedValue({
        courseId: "course-1",
        visibility: "all",
        prerequisiteCourseId: "course-0",
      });
      repo.findOneBy.mockResolvedValue(null); // prerequisite not passed

      // No bypassLocks argument passed — mirrors EnrollmentsController.create
      // when targetUserId !== callerId (admin assigning someone else).
      await expect(service.create(dto)).rejects.toBeInstanceOf(BadRequestException);
      expect(repo.save).not.toHaveBeenCalled();
    });
  });

  describe("updateDueDate authorization", () => {
    const enrollment = {
      enrollmentId: "enrollment-1",
      userId: "employee-1",
      courseId: "course-1",
      dueDate: "2026-09-30",
    };

    it("allows a manager to update a direct report's enrollment", async () => {
      const { service, repo, teamMembershipRepo } = makeService();
      repo.findOneBy.mockResolvedValueOnce({ ...enrollment });
      teamMembershipRepo.findOneBy.mockResolvedValueOnce({ userId: "employee-1", managerId: "manager-1" });

      await expect(service.updateDueDate("enrollment-1", "2026-10-15", "manager-1")).resolves.toMatchObject({
        dueDate: "2026-10-15",
      });
      expect(teamMembershipRepo.findOneBy).toHaveBeenCalledWith({ userId: "employee-1", managerId: "manager-1" });
      expect(repo.save).toHaveBeenCalledWith(expect.objectContaining({ dueDate: "2026-10-15" }));
    });

    it("rejects a manager updating an enrollment outside their team", async () => {
      const { service, repo, teamMembershipRepo } = makeService();
      repo.findOneBy.mockResolvedValueOnce({ ...enrollment });
      teamMembershipRepo.findOneBy.mockResolvedValueOnce(null);

      await expect(service.updateDueDate("enrollment-1", "2026-10-15", "manager-2")).rejects.toBeInstanceOf(
        ForbiddenException
      );
      expect(repo.save).not.toHaveBeenCalled();
    });

    it("allows an Admin override without requiring team membership", async () => {
      const { service, repo, teamMembershipRepo } = makeService();
      repo.findOneBy.mockResolvedValueOnce({ ...enrollment });

      await service.updateDueDate("enrollment-1", "2026-10-15", "admin-1", true);

      expect(teamMembershipRepo.findOneBy).not.toHaveBeenCalled();
      expect(repo.save).toHaveBeenCalledWith(expect.objectContaining({ dueDate: "2026-10-15" }));
    });
  });
});
