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
