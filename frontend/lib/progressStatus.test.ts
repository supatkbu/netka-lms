import { describe, expect, it } from "vitest";
import { scoreLabel, statusMeta } from "./progressStatus";

describe("scoreLabel", () => {
  it("shows the best score next to a lower latest score so 'เสร็จแล้ว' + 0% is explained", () => {
    // Patiphat / NDPP100: passed once, then two failed retakes (latest 0).
    const row = { status: "passed", latestScore: 0, bestScore: 85, passScore: 80 };
    expect(statusMeta(row).label).toBe("เสร็จแล้ว");
    expect(scoreLabel(row)).toBe("0% · สูงสุด 85%");
  });

  it("shows a single value when latest is the best", () => {
    expect(scoreLabel({ status: "passed", latestScore: 90, bestScore: 90 })).toBe("90%");
  });

  it("shows a dash when never attempted", () => {
    expect(scoreLabel({ status: "in-progress" })).toBe("-");
  });
});
