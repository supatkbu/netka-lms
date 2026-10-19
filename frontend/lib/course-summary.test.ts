import { describe, expect, it } from "vitest";
import { countPracticalLessons, totalDurationLabel } from "./course-summary";

describe("totalDurationLabel", () => {
  it("sums lesson durations instead of trusting the course's separate hours field", () => {
    // NDPP2000: course.hours said 4 but its lessons add up to 6h30.
    expect(totalDurationLabel(390, 4, "hours")).toBe("6 ชม. 30 นาที");
  });
  it("keeps day-based courses in days", () => {
    expect(totalDurationLabel(390, 3, "days")).toBe("3 วัน");
  });
  it("falls back to the course hours when no lesson has a duration", () => {
    expect(totalDurationLabel(0, 4, "hours")).toBe("4 ชม.");
    expect(totalDurationLabel(0, 3, "days")).toBe("3 วัน");
  });
  it("says 'ไม่ระบุ' rather than 0 when neither is known (PMP101/201/301 have hours = 0)", () => {
    expect(totalDurationLabel(0, 0, "hours")).toBe("ไม่ระบุ");
  });
});

describe("countPracticalLessons", () => {
  it("counts Lab and Assignment lessons, and never reports fewer than the published assessments", () => {
    const lessons = [{ type: "Video" }, { type: "Lab" }, { type: "Assignment" }, { type: "Quiz" }] as any;
    expect(countPracticalLessons(lessons, 0)).toBe(2);
    expect(countPracticalLessons(lessons, 5)).toBe(5);
  });
});
