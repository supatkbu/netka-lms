import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const learningMap = vi.fn().mockResolvedValue({
  employeeId: "u1",
  department: "Solution",
  levelsVisible: true,
  courses: [
    { courseId: "c1", title: "เครือข่ายเบื้องต้น", status: "passed", updatedAt: "", skills: [{ skillName: "Networking", via: ["mapping"], questionCount: 0 }] },
    { courseId: "c2", title: "Linux 201", status: "in-progress", updatedAt: "", skills: [{ skillName: "Linux", via: ["quiz"], questionCount: 4 }] },
  ],
  skillsGained: [{ skillName: "Networking", fromCourses: ["เครือข่ายเบื้องต้น"], level: 3 }],
  missing: [
    { skillName: "Linux", layer: "department", targetLevel: 3, level: 1, courses: [{ courseId: "c2", title: "Linux 201", level: "201", via: ["quiz"], status: "in-progress" }] },
    { skillName: "Negotiation", layer: "department", targetLevel: 3, level: 0, courses: [] },
  ],
});

vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: any) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/lib/api", () => ({ api: { skillWorkspace: { learningMap: (id: string) => learningMap(id) } } }));

import { LearningSkillMap } from "./LearningSkillMap";

describe("LearningSkillMap", () => {
  it("shows what was learned with the skills each course gives, and missing skills with courses that help", async () => {
    render(<LearningSkillMap employeeId="u1" />);
    expect(await screen.findByText("เครือข่ายเบื้องต้น")).toBeTruthy();
    expect(learningMap).toHaveBeenCalledWith("u1");
    expect(screen.getByText("ได้ทักษะ:", { exact: false })).toBeTruthy();
    expect(screen.getByText("เรียนผ่านแล้วจะได้:", { exact: false })).toBeTruthy();
    expect(screen.getByText(/ทักษะที่ยังขาด \(2\)/)).toBeTruthy();
    expect(screen.getAllByText("Linux 201").length).toBe(2);
    expect(screen.getByText(/ยังไม่มีคอร์สที่สอนทักษะนี้/)).toBeTruthy();
  });
});
