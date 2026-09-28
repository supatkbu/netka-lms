import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { ContentController } from "./content.controller";

describe("ContentController#presignedUrl", () => {
  const makeController = (fileOverrides: Record<string, unknown> = {}, enrolled = true) => {
    const file = {
      contentFileId: "video-1",
      lessonId: "lesson-1",
      contentType: "Video",
      published: true,
      status: "ready",
      isFreePreview: false,
      ...fileOverrides,
    };
    const service = {
      findOne: jest.fn().mockResolvedValue(file),
      getCourseIdForLesson: jest.fn().mockResolvedValue("course-1"),
      getPresignedDownloadUrl: jest.fn().mockResolvedValue({ url: "https://minio.example/signed" }),
    } as any;
    const enrollments = { isEnrolled: jest.fn().mockResolvedValue(enrolled) } as any;
    return {
      controller: new ContentController(service, {} as any, enrollments),
      service,
      enrollments,
    };
  };

  const employeeRequest = { user: { sub: "employee-1", roles: ["employee"] } };

  it("returns a URL for an enrolled learner's published, ready video", async () => {
    const { controller, service, enrollments } = makeController();
    await expect(controller.presignedUrl("video-1", employeeRequest)).resolves.toEqual({
      url: "https://minio.example/signed",
    });
    expect(enrollments.isEnrolled).toHaveBeenCalledWith("employee-1", "course-1");
    expect(service.getPresignedDownloadUrl).toHaveBeenCalledWith("video-1");
  });

  it.each([
    ["an unpublished video", { published: false }],
    ["a video still under review", { status: "need_review" }],
    ["a non-video content item", { contentType: "Document" }],
  ])("does not disclose a presigned URL for %s", async (_label, overrides) => {
    const { controller, service } = makeController(overrides);
    await expect(controller.presignedUrl("video-1", employeeRequest)).rejects.toBeInstanceOf(NotFoundException);
    expect(service.getPresignedDownloadUrl).not.toHaveBeenCalled();
  });

  it("rejects a learner who is not enrolled", async () => {
    const { controller, service } = makeController({}, false);
    await expect(controller.presignedUrl("video-1", employeeRequest)).rejects.toBeInstanceOf(ForbiddenException);
    expect(service.getPresignedDownloadUrl).not.toHaveBeenCalled();
  });

  it("keeps admin access compatible for draft and non-video content", async () => {
    const { controller, service, enrollments } = makeController({
      contentType: "Document",
      published: false,
      status: "need_review",
    });
    await expect(
      controller.presignedUrl("document-1", { user: { sub: "admin-1", roles: ["admin"] } })
    ).resolves.toEqual({ url: "https://minio.example/signed" });
    expect(enrollments.isEnrolled).not.toHaveBeenCalled();
    expect(service.getPresignedDownloadUrl).toHaveBeenCalledWith("document-1");
  });

  // Facilitator-only gate (2026-09-25, ContentFile.visibility) — a
  // facilitator_only row (Facilitator Guide debrief/model-answer material)
  // must never reach an enrolled, non-admin learner even when the file is
  // otherwise a perfectly normal published+ready+enrolled case.
  it("never discloses a facilitator_only row to an enrolled, non-admin learner", async () => {
    const { controller, service, enrollments } = makeController({ visibility: "facilitator_only" });
    await expect(controller.presignedUrl("video-1", employeeRequest)).rejects.toBeInstanceOf(ForbiddenException);
    expect(enrollments.isEnrolled).not.toHaveBeenCalled();
    expect(service.getPresignedDownloadUrl).not.toHaveBeenCalled();
  });

  it("keeps admin access to a facilitator_only row", async () => {
    const { controller, service, enrollments } = makeController({ visibility: "facilitator_only" });
    await expect(
      controller.presignedUrl("video-1", { user: { sub: "admin-1", roles: ["admin"] } })
    ).resolves.toEqual({ url: "https://minio.example/signed" });
    expect(enrollments.isEnrolled).not.toHaveBeenCalled();
    expect(service.getPresignedDownloadUrl).toHaveBeenCalledWith("video-1");
  });
});

describe("ContentController#markChapterComplete (course completes without a quiz)", () => {
  const makeController = (completedWithoutAssessment: boolean) => {
    const service = {
      markChapterComplete: jest.fn().mockResolvedValue(undefined),
      isCompletedWithoutAssessment: jest.fn().mockResolvedValue(completedWithoutAssessment),
    } as any;
    const enrollments = {
      isEnrolled: jest.fn().mockResolvedValue(true),
      markPassedForCourse: jest.fn().mockResolvedValue(true),
    } as any;
    return { controller: new ContentController(service, {} as any, enrollments), service, enrollments };
  };
  const req = { user: { sub: "employee-1", roles: ["employee"] } };
  const dto = { userId: "employee-1", courseId: "course-1" } as any;

  it("marks the enrollment passed once the course is complete without an assessment", async () => {
    const { controller, service, enrollments } = makeController(true);
    await controller.markChapterComplete("chapter-1", dto, req);
    expect(service.markChapterComplete).toHaveBeenCalledWith("employee-1", "chapter-1", "course-1");
    expect(enrollments.markPassedForCourse).toHaveBeenCalledWith("employee-1", "course-1");
  });

  it("leaves the enrollment alone for every other course (quiz courses, non-opted-in courses, mid-course chapters)", async () => {
    const { controller, enrollments } = makeController(false);
    await controller.markChapterComplete("chapter-1", dto, req);
    expect(enrollments.markPassedForCourse).not.toHaveBeenCalled();
  });

  it("still enforces learner access and never completes the course for someone else", async () => {
    const { controller, service, enrollments } = makeController(true);
    await expect(controller.markChapterComplete("chapter-1", { userId: "someone-else", courseId: "course-1" } as any, req)).rejects.toBeInstanceOf(ForbiddenException);
    expect(service.markChapterComplete).not.toHaveBeenCalled();
    expect(enrollments.markPassedForCourse).not.toHaveBeenCalled();
  });
});

describe("ContentController#listLessons", () => {
  it("forwards courseId filtering without breaking chapterId compatibility", async () => {
    const service = { listLessons: jest.fn().mockResolvedValue([]) } as any;
    const controller = new ContentController(service, {} as any, {} as any);

    await controller.listLessons(undefined, "course-1");
    expect(service.listLessons).toHaveBeenLastCalledWith(undefined, "course-1");

    await controller.listLessons("chapter-1", undefined);
    expect(service.listLessons).toHaveBeenLastCalledWith("chapter-1", undefined);
  });
});
