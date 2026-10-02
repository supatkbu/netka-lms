import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { SkillWorkspaceData } from "@/lib/api";
import { SkillScoresPanel } from "./SkillScoresPanel";

const base: SkillWorkspaceData = { employeeId: "u1", evidence: [], history: [], isMock: false, verificationStatus: "UNVERIFIED" };

describe("SkillScoresPanel", () => {
  it("shows the reason and no score when no approved policy applies", () => {
    render(<SkillScoresPanel data={{ ...base, unavailableReason: "แผนก Solution ยังไม่มีนโยบาย" }} />);
    expect(screen.getByRole("status").textContent).toContain("แผนก Solution ยังไม่มีนโยบาย");
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("renders per-skill scores under an approved policy", () => {
    render(
      <SkillScoresPanel
        data={{
          ...base,
          verificationStatus: "POLICY_APPLIED",
          policy: { department: "Solution", passScore: 65, requiredCovered: 1, reassessMonths: 12, managerWeight: 40, mustHave: ["Networking"], approvedBy: "a", approvedAt: "2026-10-02" },
          scores: {
            skills: [
              { skillName: "Networking", score: 72, basis: "blended", managerScore: 90, learningScore: 60, components: { quiz: 70, course: 50 }, evidenceCount: 3, lastEvidenceAt: "2026-09-15", passed: true },
            ],
            passedCount: 1,
            requiredCovered: 1,
            mustHaveMissing: [],
            ready: true,
            windowStart: "2025-10-02",
          },
        }}
      />
    );
    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.getByText("72")).toBeTruthy();
    expect(screen.getByText("ผ่านเกณฑ์แผนก")).toBeTruthy();
  });
});

describe("SkillScoresPanel radar", () => {
  const skill = (skillName: string, score: number) => ({
    skillName, score, basis: "manager_only" as const, managerScore: score, learningScore: null, components: {}, evidenceCount: 1, lastEvidenceAt: "2026-09-15", passed: score >= 65,
  });
  const withSkills = (skills: ReturnType<typeof skill>[]): SkillWorkspaceData => ({
    ...base,
    verificationStatus: "POLICY_APPLIED",
    policy: { department: "Solution", passScore: 65, requiredCovered: 1, reassessMonths: 12, managerWeight: 40, mustHave: [], approvedBy: "a", approvedAt: "2026-10-02" },
    scores: { skills, passedCount: skills.filter((s) => s.passed).length, requiredCovered: 1, mustHaveMissing: [], ready: true, windowStart: "2025-10-02" },
  });

  it("draws a radar with one axis per skill and the pass score as the target ring", () => {
    const { container } = render(<SkillScoresPanel data={withSkills([skill("Networking", 80), skill("Linux", 50), skill("Python", 70)])} />);
    expect(container.querySelector(".sw-radar-svg")).toBeTruthy();
    expect(container.querySelectorAll(".sw-radar-handle")).toHaveLength(3);
    expect(screen.getByText(/เส้นประ = เกณฑ์ผ่าน 65 คะแนน/)).toBeTruthy();
  });

  it("skips the radar when there are fewer than 3 skills", () => {
    const { container } = render(<SkillScoresPanel data={withSkills([skill("Networking", 80)])} />);
    expect(container.querySelector(".sw-radar-svg")).toBeNull();
    expect(screen.getByRole("table")).toBeTruthy();
  });
});
