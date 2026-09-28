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

// วิชาที่ไม่มีแบบทดสอบ (CourseMeta.autoCompleteOnLessons, 2026-09-28) — ต้องคืน
// true เฉพาะเมื่อเปิด flag + ไม่มี Quiz ที่เผยแพร่ + เรียนครบทุกบท/ทุก Lesson
// ทุกกรณีอื่นต้องเป็น false เพื่อไม่กระทบวิชาที่มีอยู่แล้ว
describe("ContentService#isCompletedWithoutAssessment", () => {
  const makeCtx = (overrides: Record<string, any> = {}) => ({
    courseMetaRepo: { findOneBy: jest.fn().mockResolvedValue({ courseId: "c1", autoCompleteOnLessons: true }) },
    quizRepo: { findOneBy: jest.fn().mockResolvedValue(null) },
    listChapters: jest.fn().mockResolvedValue([{ chapterId: "ch1" }, { chapterId: "ch2" }]),
    getChapterProgress: jest.fn().mockResolvedValue(["ch1", "ch2"]),
    areAllChaptersComplete: jest.fn().mockResolvedValue(true),
    ...overrides,
  });
  const call = (ctx: any) => ContentService.prototype.isCompletedWithoutAssessment.call(ctx, "u1", "c1");

  it("is true when the flag is on, there is no quiz, and every chapter and lesson is done", async () => {
    await expect(call(makeCtx())).resolves.toBe(true);
  });

  it("is false for a course that has not opted in (every existing course)", async () => {
    const ctx = makeCtx({ courseMetaRepo: { findOneBy: jest.fn().mockResolvedValue({ courseId: "c1", autoCompleteOnLessons: false }) } });
    await expect(call(ctx)).resolves.toBe(false);
    expect(ctx.quizRepo.findOneBy).not.toHaveBeenCalled();
  });

  it("is false when the course meta row is missing", async () => {
    const ctx = makeCtx({ courseMetaRepo: { findOneBy: jest.fn().mockResolvedValue(null) } });
    await expect(call(ctx)).resolves.toBe(false);
  });

  it("is false when a published quiz exists, even with the flag on (quiz decides the pass)", async () => {
    const ctx = makeCtx({ quizRepo: { findOneBy: jest.fn().mockResolvedValue({ status: "published" }) } });
    await expect(call(ctx)).resolves.toBe(false);
  });

  it("still completes when only an unpublished draft quiz exists", async () => {
    const ctx = makeCtx({ quizRepo: { findOneBy: jest.fn().mockResolvedValue({ status: "draft" }) } });
    await expect(call(ctx)).resolves.toBe(true);
  });

  it("is false while any chapter is not yet marked complete", async () => {
    const ctx = makeCtx({ getChapterProgress: jest.fn().mockResolvedValue(["ch1"]) });
    await expect(call(ctx)).resolves.toBe(false);
    expect(ctx.areAllChaptersComplete).not.toHaveBeenCalled();
  });

  it("is false when the course has no chapters at all", async () => {
    const ctx = makeCtx({ listChapters: jest.fn().mockResolvedValue([]) });
    await expect(call(ctx)).resolves.toBe(false);
  });

  it("is false while a lesson is still incomplete even if chapters look done", async () => {
    const ctx = makeCtx({ areAllChaptersComplete: jest.fn().mockResolvedValue(false) });
    await expect(call(ctx)).resolves.toBe(false);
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
