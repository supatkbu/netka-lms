import { BadRequestException } from "@nestjs/common";
import { CourseRevisionService } from "./course-revision.service";
import { REQUIRED_CONTENT_REVIEW_CHECKS } from "../content-review/content-review.policy";

function makeService(parts: Record<string, unknown> = {}): CourseRevisionService {
  const service = Object.create(CourseRevisionService.prototype) as CourseRevisionService;
  Object.entries(parts).forEach(([key, value]) => Object.defineProperty(service, key, { value }));
  return service;
}

describe("CourseRevisionService release controls", () => {
  it("allows policy-evidenced creator review but still uses normal publication gates", async () => {
    const revision = { revisionId: "r", courseId: "c", createdBy: "admin", contentReviewId: "review" };
    const review = { courseId: "c", status: "passed", reviewerId: "admin", reviewedBy: "admin", submittedBy: "other-submitter", submittedAt: new Date(Date.now() - 10000), reviewedAt: new Date(), checklist: { ...Object.fromEntries(REQUIRED_CONTENT_REVIEW_CHECKS.map((k) => [k, true])), legal_not_applicable: true, __assigned_admin_review_v1: true } };
    const service = makeService({ repo: { findOneBy: jest.fn().mockResolvedValue(revision), save: jest.fn(async (v) => v) }, contentReviews: { getById: jest.fn().mockResolvedValue(review) }, courses: { publish: jest.fn().mockResolvedValue({ publication: { publicationId: "p" }, version: "v2" }), get: jest.fn().mockResolvedValue({}) }, enrollmentRepo: { find: jest.fn().mockResolvedValue([]) } });
    await expect(service.publishRevision("r", "2026-11-04", "admin")).resolves.toEqual(expect.objectContaining({ publicationId: "p" }));
  });
  it("allows assigning the revision creator while auditing the actual submitting Admin", async () => {
    const repo = {
      findOneBy: jest.fn().mockResolvedValue({
        revisionId: "revision-1",
        courseId: "course-1",
        createdBy: "creator-1",
        changeSummary: "Updated content",
      }), save: jest.fn(async (v) => v),
    };
    const contentReviews = { submitForReview: jest.fn().mockResolvedValue({ reviewId: "r" }) };
    const service = makeService({ repo, contentReviews });

    await expect((service.submitForReview as any)("revision-1", "creator-1", undefined, "real-admin", "Actual"))
      .resolves.toEqual(expect.objectContaining({ contentReviewId: "r" }));
    expect(contentReviews.submitForReview).toHaveBeenCalledWith(expect.objectContaining({ submittedBy: "real-admin", submittedByDisplayName: "Actual" }));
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
        submittedBy: "other-submitter",
        reviewerId: "creator-1",
        reviewedBy: "creator-1",
        submittedAt: new Date(Date.now() - 10000),
        reviewedAt: new Date(),
        checklist: { ...Object.fromEntries(REQUIRED_CONTENT_REVIEW_CHECKS.map((k) => [k, true])), legal_not_applicable: true },
      }),
    };
    const courses = { publish: jest.fn() };
    const service = makeService({ repo, contentReviews, courses });

    await expect(service.publishRevision("revision-1", "2026-08-21"))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(courses.publish).not.toHaveBeenCalled();
  });
});
