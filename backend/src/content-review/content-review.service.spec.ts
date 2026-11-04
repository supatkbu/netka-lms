import { BadRequestException } from "@nestjs/common";
import { ContentReviewService } from "./content-review.service";
import { REQUIRED_CONTENT_REVIEW_CHECKS } from "./content-review.policy";

function makeService(parts: Record<string, unknown> = {}): ContentReviewService {
  const service = Object.create(ContentReviewService.prototype) as ContentReviewService;
  Object.entries(parts).forEach(([key, value]) => Object.defineProperty(service, key, { value }));
  return service;
}

describe("ContentReviewService release controls", () => {
  it("allows the authenticated submitter and owner to be assigned reviewer", async () => {
    const repo = { find: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0), create: jest.fn((v) => v), save: jest.fn(async (v) => v) };
    const service = makeService({ repo, courses: { get: jest.fn().mockResolvedValue({ ownerUserId: "creator-1" }), updateStatus: jest.fn() }, notifications: { notifyContentReviewRequested: jest.fn().mockResolvedValue(undefined) } });
    await expect(service.submitForReview({
      courseId: "course-1",
      submittedBy: "creator-1",
      reviewerId: "creator-1",
    })).resolves.toEqual(expect.objectContaining({ submittedBy: "creator-1", reviewerId: "creator-1", status: "pending" }));
  });

  it("fails closed when submission has no authenticated actor", async () => {
    await expect(makeService().submitForReview({ courseId: "1", submittedBy: undefined as any, reviewerId: "admin-1" })).rejects.toThrow("authenticated submitter");
  });

  it("rejects client attempts to inject the reserved approval marker", async () => {
    const service = makeService({ repo: { findOneBy: jest.fn().mockResolvedValue({ reviewerId: "admin-1", status: "pending" }) } });
    await expect(service.updateChecklist("r", { __assigned_admin_review_v1: true }, "admin-1")).rejects.toThrow("reserved");
  });

  it("records an assigned self-review with real actor, timestamp and server policy evidence", async () => {
    const review = { courseId: "1", submittedBy: "admin-1", reviewerId: "admin-1", status: "pending", checklist: { ...Object.fromEntries(REQUIRED_CONTENT_REVIEW_CHECKS.map((k) => [k, true])), legal_not_applicable: true } };
    const service = makeService({ repo: { findOneBy: jest.fn().mockResolvedValue(review), save: jest.fn(async (v) => v) }, courses: { get: jest.fn().mockResolvedValue({ ownerUserId: "admin-1" }), applyContentReviewOutcome: jest.fn() }, notifications: { notifyContentReviewResult: jest.fn().mockResolvedValue(undefined) } });
    await expect(service.submitResult("r", { status: "passed", comment: "Checked lab" }, "admin-1", "Actual Admin")).resolves.toEqual(expect.objectContaining({ reviewedBy: "admin-1", reviewedAt: expect.any(Date), comment: "Checked lab", checklist: expect.objectContaining({ __assigned_admin_review_v1: true }) }));
  });

  it.each([undefined, "other-admin"])("rejects missing or unassigned approval actor %s", async (actor) => {
    const service = makeService({ repo: { findOneBy: jest.fn().mockResolvedValue({ reviewerId: "admin-1", status: "pending" }) } });
    await expect(service.submitResult("r", { status: "passed" }, actor)).rejects.toThrow("assigned reviewer");
  });

  it("never mutates completed review rounds", async () => {
    const service = makeService({ repo: { findOneBy: jest.fn().mockResolvedValue({ reviewerId: "admin-1", status: "passed" }) } });
    await expect(service.updateChecklist("r", {}, "admin-1")).rejects.toThrow("immutable");
    await expect(service.submitResult("r", { status: "passed" }, "admin-1")).rejects.toThrow("immutable");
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
      .resolves.toEqual(expect.objectContaining({ status: "passed", reviewedBy: "reviewer-1", checklist: expect.objectContaining({ __assigned_admin_review_v1: true }) }));
    expect(courses.applyContentReviewOutcome).toHaveBeenCalledWith("course-1", true);
  });
});
