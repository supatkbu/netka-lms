import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ContentReviewStep } from "./ContentReviewStep";
import { api } from "@/lib/api";

vi.mock("@/lib/api", async (original) => {
  const actual = await original<typeof import("@/lib/api")>();
  return { ...actual, api: { courses: { get: vi.fn() }, content: { listFilesForCourse: vi.fn() }, contentReviews: { listForCourse: vi.fn(), submitForReview: vi.fn() } } };
});

const course = { courseId: "146", code: "VP217", title: "Install", ownerUserId: "admin-uuid", status: "draft" } as any;
describe("ContentReviewStep assigned admin self-review", () => {
  beforeEach(() => {
    vi.mocked(api.courses.get).mockResolvedValue(course);
    vi.mocked(api.content.listFilesForCourse).mockResolvedValue([]);
    vi.mocked(api.contentReviews.listForCourse).mockResolvedValue([]);
  });
  it("allows assignment to the owner and warns without preventing submission", async () => {
    render(<ContentReviewStep existingCourses={[course]} preselectedCourseId="146" />);
    const input = await screen.findByPlaceholderText("Admin (Keycloak user id)");
    fireEvent.change(input, { target: { value: "admin-uuid" } });
    expect(screen.getByRole("alert")).toHaveTextContent("ตรวจงานตนเอง");
    fireEvent.click(screen.getByRole("button", { name: "ส่ง Review" }));
    expect(api.contentReviews.submitForReview).toHaveBeenCalledWith(expect.objectContaining({ reviewerId: "admin-uuid" }));
  });
  it("marks actual self-review history using identities rather than display names", async () => {
    vi.mocked(api.contentReviews.listForCourse).mockResolvedValue([{ reviewId: "r", roundNumber: 1, status: "passed", submittedBy: "admin-uuid", reviewerId: "admin-uuid", reviewedBy: "admin-uuid", submittedAt: "2026-11-04", reviewedAt: "2026-11-04", checklist: {} }] as any);
    render(<ContentReviewStep existingCourses={[course]} preselectedCourseId="146" />);
    expect(await screen.findByText("ตรวจงานตนเอง (Admin self-review)")).toBeInTheDocument();
  });
  it.each([
    { reviewerId: "admin-uuid", reviewedBy: "other-admin", self: false },
    { reviewerId: "other-admin", reviewedBy: "admin-uuid", self: true },
  ])("classifies completed history by actual actor: %j", async ({ reviewerId, reviewedBy, self }) => {
    vi.mocked(api.contentReviews.listForCourse).mockResolvedValue([{ reviewId: "legacy", roundNumber: 1, status: "passed", submittedBy: "admin-uuid", reviewerId, reviewedBy, submittedAt: "2026-11-04", reviewedAt: "2026-11-04" }] as any);
    render(<ContentReviewStep existingCourses={[course]} preselectedCourseId="146" />);
    await screen.findByText("ประวัติการตรวจ (1 รอบ)");
    expect(!!screen.queryByText("ตรวจงานตนเอง (Admin self-review)")).toBe(self);
  });
});
