import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const listRules = vi.fn().mockResolvedValue([]);
const suggestedSkills = vi.fn().mockResolvedValue([
  { skillName: "Networking", sources: ["position_target"] },
  { skillName: "Linux", sources: ["mandatory_course", "team_learning"] },
]);

vi.mock("@/lib/api", () => ({
  api: { skillWorkspace: { listRules: () => listRules(), suggestedSkills: (d: string) => suggestedSkills(d) } },
}));

import { SkillPolicyRulesPanel } from "./SkillPolicyRulesPanel";

describe("SkillPolicyRulesPanel must-have suggestions", () => {
  it("suggests skills from the department/team and adds them to the must-have list", async () => {
    render(
      <SkillPolicyRulesPanel
        departments={["Solution"]}
        skills={[{ skillId: "s1", competencyId: "c1", competencyName: "Infra", name: "Python" }]}
        nameByUserId={{}}
      />
    );
    fireEvent.click(await screen.findByText("ตั้งนโยบาย"));
    expect(suggestedSkills).toHaveBeenCalledWith("Solution");

    const chip = await screen.findByTitle("เป้าหมายตำแหน่ง");
    expect(chip.textContent).toContain("Networking");
    fireEvent.click(chip);
    expect(screen.getByLabelText("ลบ Networking")).toBeTruthy();

    fireEvent.click(screen.getByText("เพิ่มทั้งหมด (1)"));
    await waitFor(() => expect(screen.getByLabelText("ลบ Linux")).toBeTruthy());
    expect(screen.getByText("เพิ่มทักษะที่แนะนำครบแล้ว")).toBeTruthy();
  });
});
