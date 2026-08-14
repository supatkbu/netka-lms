import { BadRequestException } from "@nestjs/common";
import { EnrollmentsService } from "./enrollments.service";

describe("EnrollmentsService", () => {
  const dto = { userId: "user-1", courseId: "course-1", type: "self" as const };
  const makeService = () => {
    const repo = {
      create: jest.fn((value) => ({ enrollmentId: "enrollment-1", ...value })),
      save: jest.fn(async (value) => value),
      findOneBy: jest.fn(),
    } as any;
    const courseMetaRepo = { findOneBy: jest.fn().mockResolvedValue({ courseId: "course-1", visibility: "all" }) } as any;
    const moodle = { enrolUser: jest.fn().mockResolvedValue(undefined) } as any;
    const moodleUsers = { getOrCreateMoodleUserId: jest.fn().mockResolvedValue(77) } as any;
    const departments = { getUserDepartment: jest.fn() } as any;
    return { service: new EnrollmentsService(repo, courseMetaRepo, moodle, moodleUsers, departments), repo, courseMetaRepo, moodle, moodleUsers };
  };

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

  it("keeps the local enrollment when Moodle is temporarily unavailable", async () => {
    const { service, repo, moodle } = makeService();
    moodle.enrolUser.mockRejectedValueOnce(new Error("offline"));
    await expect(service.create(dto)).resolves.toEqual(expect.objectContaining({ enrollmentId: "enrollment-1" }));
    expect(repo.save).toHaveBeenCalled();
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
});
