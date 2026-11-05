import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TeamSkillHeatmap } from "./TeamSkillHeatmap";

describe("TeamSkillHeatmap", () => {
  it("colors each cell against the skill's target and lets the manager open a member", () => {
    const onSelect = vi.fn();
    const { container } = render(
      <TeamSkillHeatmap
        onSelect={onSelect}
        rows={[
          {
            userId: "u1",
            userDisplayName: "สมชาย",
            department: "Solution",
            position: "Presales Engineer",
            verificationStatus: "POLICY_APPLIED",
            ready: false,
            skills: [
              { skillName: "Demo", layer: "department", level: 3, targetLevel: 3, passed: true, stale: false, basis: "manager" },
              { skillName: "Proposal", layer: "department", level: 2, targetLevel: 3, passed: false, stale: true, basis: "learning" },
              { skillName: "Cross-team", layer: "core", level: 0, targetLevel: 2, passed: false, stale: false, basis: "none" },
            ],
          },
        ]}
      />
    );
    const cells = [...container.querySelectorAll("td div")].map((d) => [d.textContent, d.className]);
    expect(cells[0][0]).toBe("L3");
    expect(cells[0][1]).toContain("bg-green-100");
    expect(cells[1][0]).toBe("L2*");
    expect(cells[1][1]).toContain("bg-amber-100");
    expect(cells[2][1]).toContain("bg-red-50");
    fireEvent.click(screen.getByText("สมชาย"));
    expect(onSelect).toHaveBeenCalledWith("u1");
  });

  it("explains when the manager has no team yet", () => {
    render(<TeamSkillHeatmap rows={[]} />);
    expect(screen.getByText(/ยังไม่มีลูกทีม/)).toBeTruthy();
  });
});
