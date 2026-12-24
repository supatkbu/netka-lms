import { describe, expect, it } from "vitest";
import { isQuizOnlyCourse } from "./quizOnlyCourse";

describe("isQuizOnlyCourse", () => {
  it("opens an exam-first course when every loaded lesson is Quiz", () => {
    expect(isQuizOnlyCourse([{ type: "Quiz" }])).toBe(true);
    expect(isQuizOnlyCourse([{ type: "Quiz" }, { type: "Quiz" }])).toBe(true);
  });

  it("keeps lesson navigation for a mixed course", () => {
    expect(isQuizOnlyCourse([{ type: "Article" }, { type: "Quiz" }])).toBe(false);
  });

  it("fails closed while lesson data is missing or empty", () => {
    expect(isQuizOnlyCourse(undefined)).toBe(false);
    expect(isQuizOnlyCourse(null)).toBe(false);
    expect(isQuizOnlyCourse([])).toBe(false);
  });

  it("fails closed for malformed or differently-cased lesson types", () => {
    expect(isQuizOnlyCourse([{}])).toBe(false);
    expect(isQuizOnlyCourse([{ type: null }])).toBe(false);
    expect(isQuizOnlyCourse([{ type: "quiz" }])).toBe(false);
  });
});
