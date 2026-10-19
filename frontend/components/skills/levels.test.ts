import { describe, expect, it } from "vitest";
import { scoreToLevel, scoreToLevelText } from "./levels";

describe("scoreToLevel (mirrors backend skill-score-policy scoreToLevel: L = floor(score / 20), 0–5)", () => {
  it("converts the 0–100 target scale to L0–L5", () => {
    expect(scoreToLevel(0)).toBe(0);
    expect(scoreToLevel(19)).toBe(0);
    expect(scoreToLevel(60)).toBe(3);
    expect(scoreToLevel(70)).toBe(3);
    expect(scoreToLevel(99)).toBe(4);
    expect(scoreToLevel(100)).toBe(5);
  });

  it("clamps out-of-range and non-numeric input", () => {
    expect(scoreToLevel(-10)).toBe(0);
    expect(scoreToLevel(250)).toBe(5);
    expect(scoreToLevel(Number.NaN)).toBe(0);
  });

  it("formats the equivalence for display", () => {
    expect(scoreToLevelText(60)).toBe("≈ L3");
  });
});
