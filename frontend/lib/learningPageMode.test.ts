import { describe, expect, it } from "vitest";
import { getLearningPageMode } from "./learningPageMode";

describe("getLearningPageMode", () => {
  it("uses exam-first mode for a Solution course containing only Quiz lessons", () => {
    expect(getLearningPageMode([{ type: "Quiz" }])).toBe("exam-first");
  });

  it("keeps course content mode for mixed and not-yet-loaded lesson data", () => {
    expect(getLearningPageMode([{ type: "Article" }, { type: "Quiz" }])).toBe("course-content");
    expect(getLearningPageMode([])).toBe("course-content");
    expect(getLearningPageMode(undefined)).toBe("course-content");
  });
});
