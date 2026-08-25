import { BadRequestException } from "@nestjs/common";
import { CourseRevisionService } from "./course-revision.service";

function makeService(parts: Record<string, unknown> = {}): CourseRevisionService {
  const service = Object.create(CourseRevisionService.prototype) as CourseRevisionService;
  Object.entries(parts).forEach(([key, value]) => Object.defineProperty(service, key, { value }));
  return service;
}

describe("CourseRevisionService release controls", () => {
  it("rejects assigning the revision creator as reviewer", async () => {
    const repo = {
      findOneBy: jest.fn().mockResolvedValue({
        revisionId: "revision-1",
        courseId: "course-1",
        createdBy: "creator-1",
        changeSummary: "Updated content",
      }),
    };
    const contentReviews = { submitForReview: jest.fn() };
    const service = makeService({ repo, contentReviews });

    await expect(service.submitForReview("revision-1", "creator-1"))
      .rejects.toThrow("Reviewer must be different from the revision creator");
    expect(contentReviews.submitForReview).not.toHaveBeenCalled();
  });

  it("rejects replaying publication for an immutable revision", async () => {
    const repo = {
      findOneBy: jest.fn().mockResolvedValue({
        revisionId: "revision-1",
        courseId: "course-1",
        publicationId: "publication-1",
        publishedAt: new Date(),
      }),
    };
    const service = makeService({ repo });

    await expect(service.publishRevision("revision-1", "2026-08-21"))
      .rejects.toThrow("already been published");
  });

  it("rejects review evidence that conflicts with the revision creator", async () => {
    const repo = {
      findOneBy: jest.fn().mockResolvedValue({
        revisionId: "revision-1",
        courseId: "course-1",
        createdBy: "creator-1",
        contentReviewId: "review-1",
      }),
    };
    const contentReviews = {
      getById: jest.fn().mockResolvedValue({
        reviewId: "review-1",
        courseId: "course-1",
        status: "passed",
        submittedBy: "creator-1",
        reviewerId: "creator-1",
        reviewedBy: "creator-1",
        checklist: {},
      }),
    };
    const courses = { publish: jest.fn() };
    const service = makeService({ repo, contentReviews, courses });

    await expect(service.publishRevision("revision-1", "2026-08-21"))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(courses.publish).not.toHaveBeenCalled();
  });
});
