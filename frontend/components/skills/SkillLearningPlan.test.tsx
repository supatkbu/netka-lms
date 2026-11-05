import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const learningPlan = vi.fn(async (_employeeId: string, skillName: string) => ({
  employeeId: "u1",
  skillName,
  verificationStatus: "POLICY_APPLIED",
  targetLevel: 3,
  isMustHave: true,
  layer: "department",
  currentLevel: 1,
  managerLevel: null,
  courses: [
    { courseId: "c1", title: "Network 101", level: "101", levelNumber: 1, hours: 3, weight: 60, status: "passed", projectedLevel: null },
    { courseId: "c2", title: "Network 201", level: "201", levelNumber: 2, hours: 4, weight: 40, status: "not-enrolled", projectedLevel: 2 },
  ],
  projectedIfAllCompleted: 2,
}));

vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: any) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/lib/api", () => ({ api: { skillWorkspace: { learningPlan: (e: string, s: string) => learningPlan(e, s) } } }));

import { SkillLearningPlan } from "./SkillLearningPlan";

describe("SkillLearningPlan", () => {
  it("shows the level gap, the courses in order and the projected level", async () => {
    render(<SkillLearningPlan employeeId="u1" skillName="Network" />);
    expect(await screen.findByText(/ขาดอีก 2 ระดับ/)).toBeTruthy();
    expect(screen.getByText("Network 201").closest("a")?.getAttribute("href")).toBe("/course/c2");
    expect(screen.getByText(/เรียนจบแล้ว → L2/)).toBeTruthy();
    expect(screen.getByText("เรียนผ่านแล้ว")).toBeTruthy();
    expect(screen.getByText("แผนก")).toBeTruthy();
    expect(screen.getByText("ยังไม่มีผลประเมินจากหัวหน้าสำหรับทักษะนี้")).toBeTruthy();
  });
});
