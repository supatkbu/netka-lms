import { BadRequestException, NotFoundException } from "@nestjs/common";
import { CoursesService } from "./courses.module";
import { ReleaseControlError } from "../release-control/release-control.types";

describe("CoursesService.updateSkillTags", () => {
  function serviceWithRepo(repo: Record<string, jest.Mock>): CoursesService {
    const service = Object.create(CoursesService.prototype) as CoursesService;
    Object.defineProperty(service, "courseMetaRepo", { value: repo });
    return service;
  }

  it("persists trimmed, unique skill tags selected after course creation", async () => {
    const meta = { courseId: "42", skillTags: ["old"] };
    const repo = {
      findOneBy: jest.fn().mockResolvedValue(meta),
      save: jest.fn().mockImplementation(async (value) => value),
    };
    const service = serviceWithRepo(repo);

    await expect(service.updateSkillTags("42", [" Docker ", "PDPA", "Docker", ""])).resolves.toEqual({
      courseId: "42",
      skillTags: ["Docker", "PDPA"],
    });
    expect(repo.findOneBy).toHaveBeenCalledWith({ courseId: "42" });
    expect(repo.save).toHaveBeenCalledWith(expect.objectContaining({ skillTags: ["Docker", "PDPA"] }));
  });

  it("rejects a course that has no CourseMeta row", async () => {
    const service = serviceWithRepo({
      findOneBy: jest.fn().mockResolvedValue(null),
      save: jest.fn(),
    });

    await expect(service.updateSkillTags("missing", ["PDPA"])).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each(["KPI", "Key Performance Indicator", "\u0e15\u0e31\u0e27\u0e0a\u0e35\u0e49\u0e27\u0e31\u0e14\u0e1c\u0e25\u0e07\u0e32\u0e19"])("rejects KPI-semantic course tags: %s", async (skillName) => {
    const repo = {
      findOneBy: jest.fn(),
      save: jest.fn(),
    };
    const service = serviceWithRepo(repo);

    await expect(service.updateSkillTags("42", [skillName])).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.save).not.toHaveBeenCalled();
  });
});

function makeService(parts: Record<string, unknown> = {}): CoursesService {
  const service = Object.create(CoursesService.prototype) as CoursesService;
  Object.entries(parts).forEach(([key, value]) => Object.defineProperty(service, key, { value }));
  return service;
}

function releasedCourseRecord(version = "v1.0") {
  const gates = ["AG07", "AG17", "AG18", "AG26"] as const;
  return {
    releaseCandidateId: "course-1",
    candidateType: "COURSE",
    candidateVersion: version,
    registryRevision: 6,
    artifactReferences: [{ artifactId: "course-master", artifactType: "COURSE_MASTER", version, checksum: "sha256:master" }],
    creator: { identity: "creator-1", agentId: "AG07" },
    assessmentApplicable: true,
    p0Blockers: 0,
    p1Blockers: 0,
    gateEvidence: gates.map((gateAgent, index) => ({
      evidenceId: `evidence-${index}`,
      gateAgent,
      status: "PASSED",
      candidateVersion: version,
      reviewer: { identity: `reviewer-${index}`, agentId: gateAgent },
      artifact: { artifactId: `artifact-${index}`, artifactType: "QC_REPORT", version, checksum: `sha256:${index}` },
      p0Blockers: 0,
      p1Blockers: 0,
      recordedAt: new Date().toISOString(),
    })),
    requiredGates: gates,
    decisionStatus: "RELEASED",
    finalDecision: {
      status: "RELEASED",
      candidateVersion: version,
      decidedBy: { identity: "ag31-owner", agentId: "AG31", permissions: ["release:final"] },
      rationale: "All gates passed",
      decidedAt: new Date().toISOString(),
    },
    idempotencyKey: "decision-1",
    createdAt: new Date().toISOString(),
  } as const;
}

describe("CoursesService release gates", () => {
  it("creates new course metadata as draft by default", async () => {
    const courseMetaRepo = { save: jest.fn().mockResolvedValue(undefined) };
    const moodle = { createCourse: jest.fn().mockResolvedValue([{ id: 42 }]) };
    const service = makeService({
      courseMetaRepo,
      moodle,
      programRepo: { findOneBy: jest.fn() },
      learningTrackRepo: { findOneBy: jest.fn() },
    });

    await service.create({ shortname: "SAFE101", fullname: "Safe course", level: "101" } as any, "creator-1");
    expect(courseMetaRepo.save).toHaveBeenCalledWith(expect.objectContaining({ courseId: "42", status: "draft" }));
  });

  it("rejects creating a course directly as published", async () => {
    const service = makeService();
    await expect(service.create({ shortname: "SAFE101", fullname: "Safe course", level: "101", status: "published" } as any, "creator-1"))
      .rejects.toThrow("must start as draft");
  });

  it.each(["ready", "published"] as const)("blocks direct %s transitions", async (status) => {
    const repo = { update: jest.fn() };
    const service = makeService({ courseMetaRepo: repo });
    await expect(service.updateStatus("course-1", status)).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.update).not.toHaveBeenCalled();
  });

  it("hides draft detail from a learner while allowing admin authoring access", async () => {
    const service = makeService();
    jest.spyOn(service, "get").mockResolvedValue({ courseId: "course-1", status: "draft" } as any);
    await expect(service.getVisibleCourse("course-1", "learner-1", false)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.getVisibleCourse("course-1", "admin-1", true)).resolves.toEqual(expect.objectContaining({ status: "draft" }));
  });

  // Admin own-access bypass for both course-lock mechanisms (prerequisite +
  // department visibility) — CoursesController only sets isAdmin=true here
  // when there's no ?userId= impersonation target (isAdmin && !requestedUserId),
  // so this never fires while an admin is previewing "as" an employee.
  describe("admin lock bypass", () => {
    it("getVisibleCourse reports an admin's own view as unlocked even with an unmet prerequisite", async () => {
      const service = makeService({ enrollments: { checkPrerequisite: jest.fn() } });
      jest.spyOn(service, "get").mockResolvedValue({
        courseId: "course-1",
        status: "published",
        visibility: "department",
        visibleDepartments: ["Finance"],
        prerequisiteCourseId: "course-0",
      } as any);
      await expect(service.getVisibleCourse("course-1", "admin-1", true)).resolves.toEqual(
        expect.objectContaining({ locked: false, lockReason: undefined })
      );
      expect((service as any).enrollments.checkPrerequisite).not.toHaveBeenCalled();
    });

    it("getVisibleCourse still computes a real locked field for a non-admin viewer", async () => {
      const enrollments = { checkPrerequisite: jest.fn().mockResolvedValue({ satisfied: false, message: "ต้องผ่านรายวิชา X ก่อน" }) };
      const departments = { getUserDepartment: jest.fn().mockResolvedValue(null) };
      const service = makeService({ enrollments, departments });
      jest.spyOn(service, "get").mockResolvedValue({
        courseId: "course-1",
        status: "published",
        visibility: "public",
        prerequisiteCourseId: "course-0",
      } as any);
      await expect(service.getVisibleCourse("course-1", "learner-1", false)).resolves.toEqual(
        expect.objectContaining({ locked: true, lockReason: "ต้องผ่านรายวิชา X ก่อน" })
      );
    });

    it("list() bypasses the department-visibility filter and reports every course unlocked for an admin's own view", async () => {
      const moodle = {
        getCourses: jest.fn().mockResolvedValue([
          { id: 1 }, // site front page, filtered out by mapAll
          { id: 2, shortname: "DEPT201", fullname: "Restricted course" },
        ]),
      };
      const courseMetaRepo = {
        find: jest.fn().mockResolvedValue([
          { courseId: "2", status: "published", visibility: "department", visibleDepartments: ["Finance"] },
        ]),
      };
      const departments = { getUserDepartment: jest.fn() };
      const enrollments = { checkPrerequisite: jest.fn() };
      const service = makeService({ moodle, courseMetaRepo, departments, enrollments });

      const result = await service.list("admin-1", true);
      expect(result).toEqual([expect.objectContaining({ courseId: "2", locked: false, lockReason: undefined })]);
      expect(departments.getUserDepartment).not.toHaveBeenCalled();
      expect(enrollments.checkPrerequisite).not.toHaveBeenCalled();
    });

    it("list() still filters department-restricted courses for a non-admin caller", async () => {
      const moodle = {
        getCourses: jest.fn().mockResolvedValue([{ id: 2, shortname: "DEPT201", fullname: "Restricted course" }]),
      };
      const courseMetaRepo = {
        find: jest.fn().mockResolvedValue([
          { courseId: "2", status: "published", visibility: "department", visibleDepartments: ["Finance"] },
        ]),
      };
      const departments = { getUserDepartment: jest.fn().mockResolvedValue(null) };
      const enrollments = { checkPrerequisite: jest.fn(), isEnrolled: jest.fn().mockResolvedValue(false) };
      const service = makeService({ moodle, courseMetaRepo, departments, enrollments });

      await expect(service.list("learner-1", false)).resolves.toEqual([]);
    });

    it("list() still shows a department-restricted course to a learner who was admin-assigned outside its visible departments", async () => {
      const moodle = {
        getCourses: jest.fn().mockResolvedValue([{ id: 2, shortname: "DEPT201", fullname: "Restricted course" }]),
      };
      const courseMetaRepo = {
        find: jest.fn().mockResolvedValue([
          { courseId: "2", status: "published", visibility: "department", visibleDepartments: ["Finance"] },
        ]),
      };
      const departments = { getUserDepartment: jest.fn().mockResolvedValue(null) };
      const enrollments = {
        checkPrerequisite: jest.fn().mockResolvedValue({ satisfied: true }),
        isEnrolled: jest.fn().mockResolvedValue(true),
      };
      const service = makeService({ moodle, courseMetaRepo, departments, enrollments });

      const result = await service.list("learner-1", false);
      expect(result).toEqual([expect.objectContaining({ courseId: "2" })]);
      expect(enrollments.isEnrolled).toHaveBeenCalledWith("learner-1", "2");
    });

    it("getVisibleCourse rejects a department-restricted course for a learner with no enrollment and no department match", async () => {
      const enrollments = { checkPrerequisite: jest.fn(), isEnrolled: jest.fn().mockResolvedValue(false) };
      const departments = { getUserDepartment: jest.fn().mockResolvedValue(null) };
      const service = makeService({ enrollments, departments });
      jest.spyOn(service, "get").mockResolvedValue({
        courseId: "course-1",
        status: "published",
        visibility: "department",
        visibleDepartments: ["Finance"],
      } as any);

      await expect(service.getVisibleCourse("course-1", "learner-1", false)).rejects.toBeInstanceOf(NotFoundException);
    });

    it("getVisibleCourse lets an admin-assigned learner open a department-restricted course outside their own department", async () => {
      const enrollments = { checkPrerequisite: jest.fn(), isEnrolled: jest.fn().mockResolvedValue(true) };
      const departments = { getUserDepartment: jest.fn().mockResolvedValue(null) };
      const service = makeService({ enrollments, departments });
      jest.spyOn(service, "get").mockResolvedValue({
        courseId: "course-1",
        status: "published",
        visibility: "department",
        visibleDepartments: ["Finance"],
      } as any);

      await expect(service.getVisibleCourse("course-1", "learner-1", false)).resolves.toEqual(
        expect.objectContaining({ courseId: "course-1" })
      );
      expect(enrollments.isEnrolled).toHaveBeenCalledWith("learner-1", "course-1");
    });
  });

  it("fails closed when the exact course release candidate is missing", async () => {
    const releaseControl = { getCurrent: jest.fn(() => { throw new ReleaseControlError("NOT_FOUND", "absent"); }) };
    const service = makeService({ releaseControl });
    await expect((service as any).checkReleaseDependencies("course-1", "v1.0", true)).resolves.toEqual(expect.objectContaining({
      ok: false,
      code: "MISSING_DEPENDENCY",
    }));
  });

  it("reports an exact-version mismatch without exposing registry details", async () => {
    const releaseControl = { getCurrent: jest.fn(() => { throw new ReleaseControlError("VERSION_MISMATCH", "private detail"); }) };
    const service = makeService({ releaseControl });
    const result = await (service as any).checkReleaseDependencies("course-1", "v2.0", true);
    expect(result).toEqual(expect.objectContaining({ ok: false, code: "VERSION_MISMATCH" }));
    expect(result.label).not.toContain("private detail");
  });

  it("fails closed when a mandatory gate is incomplete", async () => {
    const record = releasedCourseRecord();
    const incomplete = { ...record, gateEvidence: record.gateEvidence.filter((evidence) => evidence.gateAgent !== "AG18") };
    const service = makeService({ releaseControl: { getCurrent: jest.fn().mockReturnValue(incomplete) } });
    await expect((service as any).checkReleaseDependencies("course-1", "v1.0", true)).resolves.toEqual(expect.objectContaining({
      ok: false,
      code: "MISSING_DEPENDENCY",
    }));
  });

  it("accepts only a RELEASED exact-version candidate with complete evidence", async () => {
    const service = makeService({ releaseControl: { getCurrent: jest.fn().mockReturnValue(releasedCourseRecord("v1.0")) } });
    await expect((service as any).checkReleaseDependencies("course-1", "v1.0", true)).resolves.toEqual(expect.objectContaining({ ok: true }));
  });

  it("publishes status and history in one pessimistically locked transaction", async () => {
    const metaRepo = {
      findOne: jest.fn().mockResolvedValue({ courseId: "course-1", status: "ready", version: "v1.0" }),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    const publicationRepo = {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn((value) => ({ publicationId: "publication-1", ...value })),
      save: jest.fn().mockImplementation(async (value) => value),
    };
    const manager = {
      getRepository: jest.fn((entity) => entity.name === "CourseMeta" ? metaRepo : publicationRepo),
    };
    const courseMetaRepo = { manager: { transaction: jest.fn((work) => work(manager)) } };
    const service = makeService({ courseMetaRepo });
    jest.spyOn(service, "checkPublishReadiness").mockResolvedValue({ ready: true, checks: [] });

    await expect(service.publish("course-1", "admin-1", "Admin")).resolves.toEqual(expect.objectContaining({
      status: "published",
      publication: expect.objectContaining({ publicationId: "publication-1" }),
    }));
    expect(metaRepo.findOne).toHaveBeenCalledWith(expect.objectContaining({ lock: { mode: "pessimistic_write" } }));
    expect(metaRepo.update).toHaveBeenCalledWith({ courseId: "course-1", status: "ready" }, { status: "published", version: "v1.0" });
    expect(publicationRepo.save).toHaveBeenCalledTimes(1);
  });
});

describe("CoursesService.updateDetails", () => {
  it("updates draft metadata and Moodle-native details/schedule in Bangkok time", async () => {
    const meta = { courseId: "course-1", status: "draft", hours: 1, durationUnit: "hours", passScore: 70 };
    const courseMetaRepo = {
      findOneBy: jest.fn().mockResolvedValue(meta),
      save: jest.fn().mockImplementation(async (value) => value),
    };
    const moodle = { updateCourse: jest.fn().mockResolvedValue(undefined) };
    const service = makeService({ courseMetaRepo, moodle });
    jest.spyOn(service, "get").mockResolvedValue({ courseId: "course-1", title: "Updated" } as any);

    await expect(service.updateDetails("course-1", {
      fullname: "Updated",
      summary: "New description",
      hours: 4,
      durationUnit: "hours",
      passScore: 80,
      startDate: "2026-08-24",
      endDate: "2026-08-31",
    } as any)).resolves.toEqual(expect.objectContaining({ title: "Updated" }));

    expect(moodle.updateCourse).toHaveBeenCalledWith("course-1", expect.objectContaining({
      fullname: "Updated",
      summary: "New description",
      startdate: Math.floor(Date.parse("2026-08-24T00:00:00+07:00") / 1000),
      enddate: Math.floor(Date.parse("2026-08-31T23:59:59+07:00") / 1000),
    }));
    expect(courseMetaRepo.save).toHaveBeenCalledWith(expect.objectContaining({ hours: 4, passScore: 80 }));
  });

  it("allows extending a published course schedule without changing versioned details", async () => {
    const meta = { courseId: "course-1", status: "published", hours: 2, durationUnit: "hours", passScore: 70 };
    const courseMetaRepo = { findOneBy: jest.fn().mockResolvedValue(meta), save: jest.fn().mockResolvedValue(meta) };
    const moodle = { updateCourse: jest.fn().mockResolvedValue(undefined) };
    const service = makeService({ courseMetaRepo, moodle });
    jest.spyOn(service, "get").mockResolvedValue({ courseId: "course-1", status: "published" } as any);

    await service.updateDetails("course-1", { endDate: "2026-09-30" } as any);

    expect(moodle.updateCourse).toHaveBeenCalledWith("course-1", expect.objectContaining({
      enddate: Math.floor(Date.parse("2026-09-30T23:59:59+07:00") / 1000),
    }));
  });

  it("rejects changing versioned details of a published course", async () => {
    const courseMetaRepo = { findOneBy: jest.fn().mockResolvedValue({ courseId: "course-1", status: "published" }) };
    const moodle = { updateCourse: jest.fn() };
    const service = makeService({ courseMetaRepo, moodle });

    await expect(service.updateDetails("course-1", { fullname: "Unsafe live edit" } as any))
      .rejects.toThrow("Published course details are immutable");
    expect(moodle.updateCourse).not.toHaveBeenCalled();
  });

  it("rejects an end date before the start date", async () => {
    const meta = { courseId: "course-1", status: "draft" };
    const courseMetaRepo = { findOneBy: jest.fn().mockResolvedValue(meta) };
    const moodle = { updateCourse: jest.fn() };
    const service = makeService({ courseMetaRepo, moodle });

    await expect(service.updateDetails("course-1", { startDate: "2026-09-02", endDate: "2026-09-01" } as any))
      .rejects.toThrow("วันสิ้นสุดรายวิชาต้องไม่ก่อนวันเริ่มรายวิชา");
    expect(moodle.updateCourse).not.toHaveBeenCalled();
  });
});