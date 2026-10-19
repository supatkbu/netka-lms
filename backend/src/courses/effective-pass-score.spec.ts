import { effectivePassScore } from "./effective-pass-score";

describe("effectivePassScore", () => {
  it("uses the published exam's pass score, since that is what grading applies", () => {
    // 13 NDPP courses: course_meta.passScore 70 but the exam requires 80.
    expect(effectivePassScore(70, [{ passScore: 80, status: "published" }])).toBe(80);
  });

  it("ignores unpublished exams and falls back to the course setting", () => {
    expect(effectivePassScore(70, [{ passScore: 80, status: "draft" }])).toBe(70);
    expect(effectivePassScore(70, [])).toBe(70);
  });

  it("falls back to 70 when neither is set", () => {
    expect(effectivePassScore(undefined, [])).toBe(70);
  });
});
