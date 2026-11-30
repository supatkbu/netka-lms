import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AttemptSkillEvidence } from "./AttemptSkillEvidence";

describe("AttemptSkillEvidence", () => {
  it("shows evidence labels and correct over total", () => {
    render(<AttemptSkillEvidence groups={[{ skill: "Network", subSkill: "DNS", correct: 1, total: 2, percentage: 50, status: "partial" }]} />);
    expect(screen.getByText("Network · DNS")).toBeTruthy();
    expect(screen.getByText("1/2 · 50%")).toBeTruthy();
    expect(screen.getByText("มีบางส่วน")).toBeTruthy();
  });

  it("does not fabricate missing historical evidence", () => {
    render(<AttemptSkillEvidence groups={[]} />);
    expect(screen.getByText("ข้อมูลทักษะไม่เพียงพอ")).toBeTruthy();
  });
});
