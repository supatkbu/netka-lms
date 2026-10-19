import { courseProgressPercent } from "./course-progress";

describe("courseProgressPercent", () => {
  it("is 100 once the course is passed, whatever was stored", () => {
    expect(courseProgressPercent("passed", null, 20)).toBe(100);
  });

  it("uses completed-lesson percent for an in-progress course whose stored value was never written", () => {
    // enrollments.progressPercent is only written on completion, so it reads 0/null mid-course.
    expect(courseProgressPercent("in-progress", 0, 40.4)).toBe(40);
    expect(courseProgressPercent("overdue", null, 62.5)).toBe(63);
  });

  it("never goes below a stored value and is capped at 100", () => {
    expect(courseProgressPercent("in-progress", 80, 20)).toBe(80);
    expect(courseProgressPercent("in-progress", 0, 130)).toBe(100);
  });
});
