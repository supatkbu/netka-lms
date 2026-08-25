import { BadRequestException } from "@nestjs/common";
import { ContentReviewService } from "./content-review.service";
import { REQUIRED_CONTENT_REVIEW_CHECKS } from "./content-review.policy";

function makeService(parts: Record<string, unknown> = {}): ContentReviewService {
  const service = Object.create(ContentReviewService.prototype) as ContentReviewService;
  Object.entries(parts).forEach(([key, value]) => Object.defineProperty(service, key, { value }));
  return service;
}

describe("ContentReviewService release controls", () => {
  it("rejects self-review at submission", async () => {
    const service = makeService();
    await expect(service.submitForReview({
      courseId: "course-1",
      submittedBy: "creator-1",
      reviewerId: "creator-1",
    })).rejects.toThrow("Reviewer must be different from the submitter");
  });

  it("allows only the assigned reviewer to update the checklist", async () => {
    const repo = {
      findOneBy: jest.fn().mockResolvedValue({
        reviewId: "review-1",
        status: "pending",
        reviewerId: "reviewer-1",
        submittedBy: "creator-1",
      }),
      save: jest.fn(),
    };
    const service = makeService({ repo });

    await expect(service.updateChecklist("review-1", { title_ok: true }, "other-admin"))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(repo.save).not.toHaveBeenCalled();
  });

  it("rejects approval when the mandatory checklist is incomplete", async () => {
    const repo = {
      findOneBy: jest.fn().mockResolvedValue({
        reviewId: "review-1",
        courseId: "course-1",
        status: "pending",
        reviewerId: "reviewer-1",
        submittedBy: "creator-1",
        checklist: { title_ok: true },
      }),
      save: jest.fn(),
    };
    const service = makeService({ repo });

    await expect(service.submitResult("review-1", { status: "passed" }, "reviewer-1"))
      .rejects.toThrow("Review checklist must be complete before approval");
    expect(repo.save).not.toHaveBeenCalled();
  });

  it("moves a reviewed course to ready only after independent complete approval", async () => {
    const checklist = Object.fromEntries(REQUIRED_CONTENT_REVIEW_CHECKS.map((key) => [key, true]));
    checklist.legal_not_applicable = true;
    const review = {
      reviewId: "review-1",
      courseId: "course-1",
      status: "pending",
      reviewerId: "reviewer-1",
      submittedBy: "creator-1",
      checklist,
    };
    const repo = {
      findOneBy: jest.fn().mockResolvedValue(review),
      save: jest.fn().mockImplementation(async (value) => value),
    };
    const courses = {
      applyContentReviewOutcome: jest.fn().mockResolvedValue({ courseId: "course-1", status: "ready" }),
      get: jest.fn().mockResolvedValue({ title: "Safe course" }),
    };
    const notifications = { notifyContentReviewResult: jest.fn().mockResolvedValue(undefined) };
    const service = makeService({ repo, courses, notifications });

    await expect(service.submitResult("review-1", { status: "passed" }, "reviewer-1"))
      .resolves.toEqual(expect.objectContaining({ status: "passed", reviewedBy: "reviewer-1" }));
    expect(courses.applyContentReviewOutcome).toHaveBeenCalledWith("course-1", true);
  });
});
