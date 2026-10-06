import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SkillLevel, SkillWorkspaceData } from "@/lib/api";

vi.mock("./SkillLearningPlan", () => ({
  SkillLearningPlan: ({ skillName }: { skillName: string }) => <div>plan:{skillName}</div>,
}));

import { SkillScoresPanel } from "./SkillScoresPanel";

const base: SkillWorkspaceData = { employeeId: "u1", evidence: [], history: [], isMock: false, verificationStatus: "UNVERIFIED" };
const policy = { department: "Solution", passScore: 60, requiredCovered: 2, reassessMonths: 12, managerWeight: 40, mustHave: ["Demo", "Proposal"], approvedBy: "a", approvedAt: "2026-10-05" };
const lvl = (skillName: string, level: number, targetLevel: number | null, layer: SkillLevel["layer"] = "department"): SkillLevel => ({
  skillName, layer, level, targetLevel, basis: "learning", managerLevel: null, learningLevel: level, signals: { courseLevel: 2 },
  evidenceCount: 1, lastEvidenceAt: "2026-09-15", stale: false, passed: targetLevel !== null && level >= targetLevel, score: level * 20,
});
const applied = (skills: SkillLevel[]): SkillWorkspaceData => ({
  ...base,
  verificationStatus: "POLICY_APPLIED",
  policy,
  profileSkills: skills.filter((s) => s.layer).map((s) => ({ skillName: s.skillName, layer: s.layer!, targetLevel: s.targetLevel ?? 0 })),
  scores: { skills, passedCount: skills.filter((s) => s.passed).length, requiredCovered: 2, mustHaveMissing: skills.filter((s) => !s.passed).map((s) => s.skillName), coreMissing: [], ready: skills.every((s) => s.passed), windowStart: "2025-10-05" },
});

describe("SkillScoresPanel", () => {
  it("shows the reason and the required skills with targets when levels are not visible", () => {
    render(
      <SkillScoresPanel
        data={{ ...base, policy, department: "Solution", unavailableReason: "รอหัวหน้าประเมินรอบแรก", profileSkills: [{ skillName: "Demo", layer: "department", targetLevel: 3 }] }}
      />
    );
    expect(screen.getByRole("status").textContent).toContain("รอหัวหน้าประเมินรอบแรก");
    expect(screen.queryByRole("table")).toBeNull();
    fireEvent.click(screen.getByText(/Demo/));
    expect(screen.getByText("plan:Demo")).toBeTruthy();
  });

  it("renders levels against per-skill targets with a radar of the profile skills", () => {
    const { container } = render(<SkillScoresPanel data={applied([lvl("Demo", 3, 3), lvl("Proposal", 1, 3), lvl("Cross-team", 2, 2, "core")])} />);
    expect(screen.getByRole("table")).toBeTruthy();
    expect(container.querySelectorAll(".sw-radar-handle")).toHaveLength(3);
    expect(screen.getByText("ทักษะแผนกยังไม่ถึงเป้าหมาย")).toBeTruthy();
    expect(screen.getAllByLabelText("ถึงเป้าหมาย")).toHaveLength(2);
    expect(screen.getAllByLabelText("ยังไม่ถึงเป้าหมาย")).toHaveLength(1);
  });

  it("labels levels scored by the employee's position when the department has no policy", () => {
    const skills = [lvl("Incident", 3, 3, "role"), lvl("Ticket", 1, 3, "role"), lvl("Docker", 1, null, null)];
    const data = applied(skills);
    render(
      <SkillScoresPanel
        data={{
          ...data,
          position: "Support Engineer",
          policySource: "position",
          policy: { ...policy, mustHave: [], requiredCovered: 0, approvedBy: null, approvedAt: null },
          scores: { ...data.scores!, mustHaveMissing: [], positionMissing: ["Ticket"], ready: false },
        }}
      />
    );
    expect(screen.getByText("ระดับทักษะตามตำแหน่ง Support Engineer")).toBeTruthy();
    expect(screen.getByText("ทักษะตำแหน่งยังไม่ถึงเป้าหมาย")).toBeTruthy();
    expect(screen.getByText(/ทักษะตำแหน่งถึงเป้า 1\/2/)).toBeTruthy();
    expect(screen.getByText(/ทักษะตำแหน่งที่ยังไม่ถึงเป้า: Ticket/)).toBeTruthy();
  });

  it("opens the learning plan for a skill clicked on the radar or added from the catalog", () => {
    const { container } = render(
      <SkillScoresPanel
        data={applied([lvl("Demo", 3, 3), lvl("Proposal", 1, 3), lvl("Cross-team", 2, 2, "core")])}
        catalog={[{ skillId: "s1", competencyId: "c", competencyName: "Tech", name: "Docker" }]}
      />
    );
    const label = [...container.querySelectorAll(".sw-radar-label")].find((el) => el.textContent?.includes("Proposal"))!;
    fireEvent.click(label);
    expect(screen.getByText("plan:Proposal")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("เพิ่มทักษะที่อยากพัฒนา"), { target: { value: "Docker" } });
    expect(container.querySelectorAll(".sw-radar-handle")).toHaveLength(4);
    expect(screen.getByText("plan:Docker")).toBeTruthy();
  });
});
