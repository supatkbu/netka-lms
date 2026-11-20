import { In, Not } from "typeorm";
import { ContentService } from "./content.service";

describe("ContentService#listLessons", () => {
  const callListLessons = (chapterRepo: any, lessonRepo: any, chapterId?: string, courseId?: string) =>
    ContentService.prototype.listLessons.call({ chapterRepo, lessonRepo }, chapterId, courseId);

  it("retains chapterId filtering", async () => {
    const chapterRepo = { findOneBy: jest.fn(), find: jest.fn() };
    const lessonRepo = { find: jest.fn().mockResolvedValue([{ lessonId: "lesson-1" }]) };

    await expect(callListLessons(chapterRepo, lessonRepo, "chapter-1")).resolves.toEqual([{ lessonId: "lesson-1" }]);
    expect(lessonRepo.find).toHaveBeenCalledWith({ where: { chapterId: "chapter-1" }, order: { order: "ASC" } });
    expect(chapterRepo.find).not.toHaveBeenCalled();
  });

  it("resolves courseId through chapters and returns chapter/lesson order", async () => {
    const chapterRepo = {
      find: jest.fn().mockResolvedValue([
        { chapterId: "chapter-1", order: 0 },
        { chapterId: "chapter-2", order: 1 },
      ]),
    };
    const lessonRepo = {
      find: jest.fn().mockResolvedValue([
        { lessonId: "lesson-2b", chapterId: "chapter-2", order: 1 },
        { lessonId: "lesson-1b", chapterId: "chapter-1", order: 1 },
        { lessonId: "lesson-1a", chapterId: "chapter-1", order: 0 },
      ]),
    };

    await expect(callListLessons(chapterRepo, lessonRepo, undefined, "course-1")).resolves.toEqual([
      { lessonId: "lesson-1a", chapterId: "chapter-1", order: 0 },
      { lessonId: "lesson-1b", chapterId: "chapter-1", order: 1 },
      { lessonId: "lesson-2b", chapterId: "chapter-2", order: 1 },
    ]);
    expect(chapterRepo.find).toHaveBeenCalledWith({ where: { courseId: "course-1" }, order: { order: "ASC" } });
    expect(lessonRepo.find).toHaveBeenCalledWith({
      where: { chapterId: In(["chapter-1", "chapter-2"]) },
      order: { order: "ASC" },
    });
  });

  it("does not return every lesson when neither filter is present", async () => {
    const chapterRepo = { find: jest.fn() };
    const lessonRepo = { find: jest.fn() };

    await expect(callListLessons(chapterRepo, lessonRepo)).resolves.toEqual([]);
    expect(lessonRepo.find).not.toHaveBeenCalled();
  });
});

describe("ContentService#areAllChaptersComplete", () => {
  const callGate = (service: any, userId = "user-1", courseId = "72") =>
    ContentService.prototype.areAllChaptersComplete.call(service, userId, courseId);

  it("opens the quiz gate when every non-Quiz Lesson is complete", async () => {
    const service = {
      listChapters: jest.fn().mockResolvedValue([{ chapterId: "chapter-1" }]),
      lessonRepo: {
        find: jest.fn().mockResolvedValue([
          { lessonId: "lesson-1", type: "Article" },
          { lessonId: "quiz-lesson", type: "Quiz" },
        ]),
      },
      lessonProgressRepo: {
        find: jest.fn().mockResolvedValue([{ lessonId: "lesson-1" }]),
      },
    };

    await expect(callGate(service)).resolves.toBe(true);
    expect(service.lessonProgressRepo.find).toHaveBeenCalledWith({
      where: { userId: "user-1", lessonId: In(["lesson-1"]) },
    });
  });

  it("keeps the quiz gate closed while a non-Quiz Lesson is incomplete", async () => {
    const service = {
      listChapters: jest.fn().mockResolvedValue([{ chapterId: "chapter-1" }]),
      lessonRepo: {
        find: jest.fn().mockResolvedValue([
          { lessonId: "lesson-1", type: "Article" },
          { lessonId: "lesson-2", type: "Article" },
          { lessonId: "quiz-lesson", type: "Quiz" },
        ]),
      },
      lessonProgressRepo: {
        find: jest.fn().mockResolvedValue([{ lessonId: "lesson-1" }]),
      },
    };

    await expect(callGate(service)).resolves.toBe(false);
  });
});

// Facilitator-only gate (2026-09-25, ContentFile.visibility) — a
// facilitator_only row (Facilitator Guide debrief/model-answer material)
// must be provably excluded by default, not just by inspection.
describe("ContentService#listContentFiles (facilitator-only gate)", () => {
  const callListContentFiles = (fileRepo: any, lessonId: string, includeFacilitatorOnly?: boolean) =>
    ContentService.prototype.listContentFiles.call({ fileRepo }, lessonId, includeFacilitatorOnly);

  it("excludes facilitator_only rows for a non-admin/default caller", async () => {
    const fileRepo = { find: jest.fn().mockResolvedValue([]) };
    await callListContentFiles(fileRepo, "lesson-1");
    expect(fileRepo.find).toHaveBeenCalledWith({
      where: { lessonId: "lesson-1", visibility: Not("facilitator_only") },
      order: { uploadedAt: "DESC" },
    });
  });

  it("includes facilitator_only rows only when explicitly requested (admin)", async () => {
    const fileRepo = { find: jest.fn().mockResolvedValue([]) };
    await callListContentFiles(fileRepo, "lesson-1", true);
    expect(fileRepo.find).toHaveBeenCalledWith({
      where: { lessonId: "lesson-1" },
      order: { uploadedAt: "DESC" },
    });
  });
});

describe("ContentService#listContentFilesForCourse (facilitator-only gate)", () => {
  const callList = (fileRepoFind: jest.Mock, includeUnpublished?: boolean, includeFacilitatorOnly?: boolean) => {
    const chapterRepo = { find: jest.fn().mockResolvedValue([{ chapterId: "chapter-1" }]) };
    const lessonRepo = { find: jest.fn().mockResolvedValue([{ lessonId: "lesson-1", chapterId: "chapter-1" }]) };
    const fileRepo = { find: fileRepoFind };
    return ContentService.prototype.listContentFilesForCourse.call(
      { chapterRepo, lessonRepo, fileRepo },
      "course-1",
      includeUnpublished,
      includeFacilitatorOnly
    );
  };

  it("hides a facilitator_only row from a plain enrolled learner's course content list", async () => {
    const fileRepoFind = jest.fn().mockResolvedValue([]);
    await callList(fileRepoFind);
    expect(fileRepoFind).toHaveBeenCalledWith({
      where: { lessonId: In(["lesson-1"]), published: true, visibility: Not("facilitator_only") },
    });
  });

  it("includes facilitator_only rows only for the admin caller", async () => {
    const fileRepoFind = jest.fn().mockResolvedValue([]);
    await callList(fileRepoFind, true, true);
    expect(fileRepoFind).toHaveBeenCalledWith({
      where: { lessonId: In(["lesson-1"]) },
    });
  });
});

describe("ContentService round-2 mark-as-completed", () => {
  const build = (over: Record<string, any> = {}) => {
    const svc: any = {
      logger: { log: jest.fn() },
      quizAttemptRepo: { count: jest.fn().mockResolvedValue(0) },
      certificates: { hasEverCertified: jest.fn().mockResolvedValue(false) },
      lessonRepo: {
        findOneByOrFail: jest.fn().mockResolvedValue({ lessonId: "L1", chapterId: "C1", completionRule: "manual" }),
      },
      lessonProgressRepo: {
        findOneBy: jest.fn().mockResolvedValue(null),
        create: jest.fn((x) => x),
        save: jest.fn().mockResolvedValue(undefined),
      },
      getCourseIdForLesson: jest.fn().mockResolvedValue("72"),
      unacknowledgedRequiredFiles: jest.fn().mockResolvedValue([]),
      updateLessonProgress: jest.fn().mockResolvedValue({ completed: true }),
      ...over,
    };
    svc.hasPriorCompletion = ContentService.prototype.hasPriorCompletion.bind(svc);
    return svc;
  };
  const run = (svc: any) => ContentService.prototype.markLessonPreviouslyCompleted.call(svc, "u1", "L1", "72");

  it("hasPriorCompletion: false for a first-round learner (no passed attempt, no certificate)", async () => {
    await expect(build().hasPriorCompletion("u1", "72")).resolves.toBe(false);
  });
  it("hasPriorCompletion: true with a passed attempt", async () => {
    const svc = build({ quizAttemptRepo: { count: jest.fn().mockResolvedValue(1) } });
    await expect(svc.hasPriorCompletion("u1", "72")).resolves.toBe(true);
  });
  it("hasPriorCompletion: true with only a revoked/any certificate row", async () => {
    const svc = build({ certificates: { hasEverCertified: jest.fn().mockResolvedValue(true) } });
    await expect(svc.hasPriorCompletion("u1", "72")).resolves.toBe(true);
  });

  it("rejects a first-round learner and writes nothing", async () => {
    const svc = build();
    await expect(run(svc)).rejects.toThrow(/เคยเรียนรายวิชานี้จบ/);
    expect(svc.lessonProgressRepo.save).not.toHaveBeenCalled();
  });
  it("rejects a lesson that belongs to another course", async () => {
    const svc = build({ getCourseIdForLesson: jest.fn().mockResolvedValue("99"), quizAttemptRepo: { count: jest.fn().mockResolvedValue(1) } });
    await expect(run(svc)).rejects.toThrow(/ไม่ได้อยู่ในรายวิชา/);
    expect(svc.lessonProgressRepo.save).not.toHaveBeenCalled();
  });
  it("saves LessonProgress for an eligible round-2 learner (manual lesson)", async () => {
    const svc = build({ quizAttemptRepo: { count: jest.fn().mockResolvedValue(2) } });
    await expect(run(svc)).resolves.toEqual({ completed: true });
    expect(svc.lessonProgressRepo.save).toHaveBeenCalledWith({ userId: "u1", lessonId: "L1", chapterId: "C1", courseId: "72" });
  });
  it("is idempotent when the lesson is already complete", async () => {
    const svc = build({
      quizAttemptRepo: { count: jest.fn().mockResolvedValue(1) },
      lessonProgressRepo: { findOneBy: jest.fn().mockResolvedValue({}), create: jest.fn(), save: jest.fn() },
    });
    await expect(run(svc)).resolves.toEqual({ completed: true });
    expect(svc.lessonProgressRepo.save).not.toHaveBeenCalled();
  });
  it("delegates session_attendance to the real attendance check instead of self-attesting", async () => {
    const svc = build({
      quizAttemptRepo: { count: jest.fn().mockResolvedValue(1) },
      lessonRepo: { findOneByOrFail: jest.fn().mockResolvedValue({ lessonId: "L1", chapterId: "C1", completionRule: "session_attendance" }) },
    });
    await run(svc);
    expect(svc.updateLessonProgress).toHaveBeenCalledWith("u1", "L1", "72");
    expect(svc.lessonProgressRepo.save).not.toHaveBeenCalled();
  });
  it("still honours unacknowledged required documents", async () => {
    const svc = build({
      quizAttemptRepo: { count: jest.fn().mockResolvedValue(1) },
      unacknowledgedRequiredFiles: jest.fn().mockResolvedValue([{ title: "Policy" }]),
    });
    const res: any = await run(svc);
    expect(res.completed).toBe(false);
    expect(svc.lessonProgressRepo.save).not.toHaveBeenCalled();
  });
});
