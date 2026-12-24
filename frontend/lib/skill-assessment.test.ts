import { describe, expect, it } from "vitest";
import { groupAttemptEvidence } from "./skill-assessment";

describe("groupAttemptEvidence", () => {
  it("uses the same status boundaries as the Admin report", () => {
    expect(groupAttemptEvidence([
      { skill: "Network", subSkill: "DNS", correct: true },
      { skill: "Network", subSkill: "DNS", correct: false },
      { skill: "Security", subSkill: "Hardening", correct: false },
    ])).toEqual([
      { skill: "Network", subSkill: "DNS", correct: 1, total: 2, percentage: 50, status: "partial" },
      { skill: "Security", subSkill: "Hardening", correct: 0, total: 1, percentage: 0, status: "insufficient" },
    ]);
  });
});
