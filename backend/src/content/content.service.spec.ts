import { In } from "typeorm";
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
