import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SkillWorkspaceData } from "@/lib/api";

const learningPlan = vi.fn(async (_employeeId: string, skillName: string) => ({
  employeeId: "u1",
  skillName,
  verificationStatus: "POLICY_APPLIED",
  passScore: 65,
  isMustHave: skillName === "Networking",
  currentScore: 40,
  managerScore: null,
  courses: [
    { courseId: "c1", title: "Network 101", level: "101", hours: 3, weight: 60, status: "not-enrolled", projectedScore: 76 },
    { courseId: "c2", title: "Network 201", level: "201", hours: 4, weight: 40, status: "passed", projectedScore: null },
  ],
  projectedIfAllCompleted: 76,
}));

vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: any) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/lib/api", () => ({ api: { skillWorkspace: { learningPlan: (e: string, s: string) => learningPlan(e, s) } } }));

import { SkillLearningPlan } from "./SkillLearningPlan";
import { SkillScoresPanel } from "./SkillScoresPanel";

describe("SkillLearningPlan", () => {
  it("shows the gap, the courses to take and the projected score", async () => {
    render(<SkillLearningPlan employeeId="u1" skillName="Networking" />);
    expect(await screen.findByText(/ขาดอีก 25 คะแนน/)).toBeTruthy();
    expect(screen.getByText("Network 101").closest("a")?.getAttribute("href")).toBe("/course/c1");
    expect(screen.getByText(/เรียนจบแล้ว → 76 คะแนน \(\+36\)/)).toBeTruthy();
    expect(screen.getByText("เรียนผ่านแล้ว")).toBeTruthy();
    expect(screen.getByText("ทักษะบังคับ")).toBeTruthy();
  });
});

describe("SkillScoresPanel skill selection", () => {
  const skill = (skillName: string, score: number) => ({
    skillName, score, basis: "manager_only" as const, managerScore: score, learningScore: null, components: {}, evidenceCount: 1, lastEvidenceAt: "2026-09-15", passed: score >= 65,
  });
  const data: SkillWorkspaceData = {
    employeeId: "u1", evidence: [], history: [], isMock: false, verificationStatus: "POLICY_APPLIED",
    policy: { department: "Solution", passScore: 65, requiredCovered: 1, reassessMonths: 12, managerWeight: 40, mustHave: [], approvedBy: "a", approvedAt: "2026-10-02" },
    scores: { skills: [skill("Linux", 80), skill("Python", 50)], passedCount: 1, requiredCovered: 1, mustHaveMissing: [], ready: true, windowStart: "2025-10-02" },
  };
  const catalog = [{ skillId: "s1", competencyId: "c", competencyName: "Infra", name: "Networking" }];

  it("adds a new skill to the radar and shows what to learn for it", async () => {
    const { container } = render(<SkillScoresPanel data={data} catalog={catalog} />);
    expect(container.querySelector(".sw-radar-svg")).toBeNull(); // only 2 skills yet
    fireEvent.change(screen.getByLabelText("เพิ่มทักษะที่อยากพัฒนา"), { target: { value: "Networking" } });
    expect(container.querySelectorAll(".sw-radar-handle")).toHaveLength(3);
    expect(container.querySelector(".sw-radar-label--selected")?.textContent).toContain("Networking");
    expect(await screen.findByText(/ต้องเรียนรู้อะไรเพิ่ม: Networking/)).toBeTruthy();
  });

  it("opens the learning plan when a skill on the radar is clicked", async () => {
    const { container } = render(<SkillScoresPanel data={{ ...data, scores: { ...data.scores!, skills: [...data.scores!.skills, skill("Docker", 70)] } }} catalog={catalog} />);
    const label = [...container.querySelectorAll(".sw-radar-label")].find((el) => el.textContent?.includes("Python"))!;
    fireEvent.click(label);
    expect(await screen.findByText(/ต้องเรียนรู้อะไรเพิ่ม: Python/)).toBeTruthy();
    expect(learningPlan).toHaveBeenLastCalledWith("u1", "Python");
  });
});
