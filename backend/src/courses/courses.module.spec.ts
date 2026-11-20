import { BadRequestException, NotFoundException } from "@nestjs/common";
import { CoursesService } from "./courses.module";
import { ReleaseControlError } from "../release-control/release-control.types";
import { REQUIRED_CONTENT_REVIEW_CHECKS } from "../content-review/content-review.policy";

describe("assigned Admin self-review readiness", () => {
  async function readiness(reviewPatch = {}, missingGate?: string) {
    const checklist = { ...Object.fromEntries(REQUIRED_CONTENT_REVIEW_CHECKS.map((k) => [k, true])), legal_not_applicable: true, __assigned_admin_review_v1: true };
    const service = makeService({
      courseMetaRepo: { findOneBy: jest.fn().mockResolvedValue({ status: "ready", ownerUserId: "admin-1", version: "v1", objectives: "Learn", learningOutcome: "Install" }) },
      chapterRepo: { find: jest.fn().mockResolvedValue([{ chapterId: "c" }]) }, lessonRepo: { find: jest.fn().mockResolvedValue([{ lessonId: "l", chapterId: "c" }]) },
      contentFileRepo: { find: jest.fn().mockResolvedValue(missingGate === "content_files" ? [] : [{ lessonId: "l", published: true, status: "ready" }]) },
      quizRepo: { findOneBy: jest.fn().mockResolvedValue(missingGate === "assessment" ? null : { status: "published", passScore: 70, questions: [{ questionText: "Q", choices: ["A", "B"], correctIndex: 0 }] }) },
      practicalAssessmentRepo: { find: jest.fn().mockResolvedValue([]) },
      skillWeightRepo: { find: jest.fn().mockResolvedValue(missingGate === "skill_mapping" ? [] : [{ skillName: "Install", weight: 100 }]) },
      competencySkillRepo: { find: jest.fn().mockResolvedValue([{ name: "Install", competencyId: "s" }]) }, competencyRepo: { find: jest.fn().mockResolvedValue([{ competencyId: "s", status: "active" }]) },
      courseSourceLinkRepo: { find: jest.fn().mockResolvedValue(missingGate === "source_links" ? [] : [{ sourceDocumentId: "d" }]) }, sourceDocumentRepo: { find: jest.fn().mockResolvedValue([{ sourceDocumentId: "d", status: "uploaded", isLatestVersion: true, storageKey: "source" }]) },
      contentReviewRepo: { find: jest.fn().mockResolvedValue([{ status: "passed", reviewerId: "admin-1", reviewedBy: "admin-1", submittedBy: "admin-1", submittedAt: new Date(Date.now() - 10000), reviewedAt: new Date(), checklist, ...reviewPatch }]) }, publicationRepo: { count: jest.fn().mockResolvedValue(0) },
    });
    jest.spyOn(service as any, "checkReleaseDependencies").mockResolvedValue({ key: "release_dependencies", label: "Release evidence", ok: missingGate !== "release_dependencies" });
    return service.checkPublishReadiness("1");
  }
  it("accepts a new assigned Admin self-review with server policy evidence", async () => {
    expect((await readiness()).ready).toBe(true);
  });
  it("does not retroactively authorize unmarked legacy self-reviews", async () => {
    const result = await readiness({ checklist: { ...Object.fromEntries(REQUIRED_CONTENT_REVIEW_CHECKS.map((k) => [k, true])), legal_not_applicable: true } });
    expect(result.checks.find((c) => c.key === "reviewed")?.ok).toBe(false);
  });
  it.each([{ reviewedBy: "other-admin" }, { reviewedAt: undefined }, { reviewedAt: new Date(Date.now() + 86400000) }, { checklist: { __assigned_admin_review_v1: true } }])("fails closed on incomplete review evidence %j", async (patch) => {
    expect((await readiness(patch)).checks.find((c) => c.key === "reviewed")?.ok).toBe(false);
  });
  it.each(["source_links", "content_files", "assessment", "skill_mapping", "release_dependencies"])("does not bypass %s after self approval", async (gate) => {
    const result = await readiness({}, gate);
    expect(result.ready).toBe(false);
    expect(result.checks.find((c) => c.key === gate)?.ok).toBe(false);
  });
});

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

describe("CoursesService pause / resume (หยุดเผยแพร่ / เผยแพร่คืน)", () => {
  function make(meta: any, latest?: any) {
    const metaRepo = { findOne: jest.fn().mockResolvedValue(meta), update: jest.fn().mockResolvedValue({ affected: 1 }) };
    const historyRepo = { find: jest.fn().mockResolvedValue(latest ? [latest] : []), create: jest.fn((x: any) => x), save: jest.fn().mockResolvedValue({}) };
    const manager = { getRepository: (e: any) => (e?.name === "CourseMeta" ? metaRepo : historyRepo) };
    const service = Object.create(CoursesService.prototype) as CoursesService;
    Object.defineProperty(service, "courseMetaRepo", { value: { manager: { transaction: (fn: any) => fn(manager) } } });
    return { service, metaRepo, historyRepo };
  }

  it("pauses a published course: back to ready, hidden, event recorded, reason optional", async () => {
    const { service, metaRepo, historyRepo } = make({ courseId: "7", status: "published", version: "v1.0" });
    await expect(service.unpublish("7", undefined, "admin-1", "Admin One")).resolves.toEqual({ courseId: "7", status: "ready", paused: true });
    expect(metaRepo.update).toHaveBeenCalledWith({ courseId: "7", status: "published" }, expect.objectContaining({ status: "ready", reviewComment: null }));
    expect(historyRepo.save).toHaveBeenCalledWith(expect.objectContaining({ courseId: "7", version: "v1.0", previousStatus: "published", publishedBy: "admin-1" }));
  });

  it("keeps a typed reason in the review comment", async () => {
    const { service, metaRepo } = make({ courseId: "7", status: "published", version: "v1.0" });
    await service.unpublish("7", "ปรับข้อสอบ", "admin-1");
    expect(metaRepo.update).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ reviewComment: expect.stringContaining("ปรับข้อสอบ") }));
  });

  it("refuses to pause a course that is not published", async () => {
    const { service, historyRepo } = make({ courseId: "7", status: "ready", version: "v1.0" });
    await expect(service.unpublish("7", "", "admin-1")).rejects.toBeInstanceOf(BadRequestException);
    expect(historyRepo.save).not.toHaveBeenCalled();
  });

  it("resumes with one call, without any review or checklist", async () => {
    const { service, metaRepo, historyRepo } = make({ courseId: "7", status: "ready", version: "v1.0", reviewComment: "ถอนการเผยแพร่โดย a: x" }, { previousStatus: "published" });
    await expect(service.resume("7", "admin-1")).resolves.toEqual({ courseId: "7", status: "published", paused: false });
    expect(metaRepo.update).toHaveBeenCalledWith({ courseId: "7" }, expect.objectContaining({ status: "published", reviewComment: null }));
    expect(historyRepo.save).toHaveBeenCalledWith(expect.objectContaining({ previousStatus: "paused", version: "v1.0" }));
  });

  it("also resumes a course unpublished by the earlier needs_revision flow", async () => {
    const { service } = make({ courseId: "153", status: "needs_revision", version: "v1.0", reviewComment: "ถอนการเผยแพร่โดย 28cde71b เมื่อ 2026-11-20" }, { previousStatus: "draft" });
    await expect(service.resume("153", "admin-1")).resolves.toEqual(expect.objectContaining({ status: "published" }));
  });

  it("refuses to resume a course that is merely awaiting review (use the normal publish flow)", async () => {
    const { service, metaRepo } = make({ courseId: "9", status: "ready", version: "v1.0" }, { previousStatus: "draft" });
    await expect(service.resume("9", "admin-1")).rejects.toBeInstanceOf(BadRequestException);
    expect(metaRepo.update).not.toHaveBeenCalled();
  });

  it.each([
    [{ status: "published" }, { previousStatus: "published" }, false],
    [{ status: "ready" }, { previousStatus: "published" }, true],
    [{ status: "ready" }, { previousStatus: "paused" }, false],
    [{ status: "draft" }, { previousStatus: "published" }, false],
    [{ status: "review" }, { previousStatus: "published" }, false],
    [{ status: "needs_revision", reviewComment: "ถอนการเผยแพร่โดย x" }, undefined, true],
    [{ status: "needs_revision", reviewComment: "แก้ข้อ 3" }, undefined, false],
  ])("isPaused(%j, %j) = %s", (meta, latest, expected) => {
    expect(CoursesService.isPaused(meta as any, latest as any)).toBe(expected);
  });
});
