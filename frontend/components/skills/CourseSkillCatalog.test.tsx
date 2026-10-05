import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const overview = vi.fn().mockResolvedValue({
  courses: [
    { courseId: "1", title: "NLG 101", product: "NLG", level: "101", status: "published", mapped: [{ skillName: "Log Management", weight: 100 }], quizSkills: [], coverage: "mapped" },
    { courseId: "2", title: "NLG 201", product: "NLG", level: "201", status: "draft", mapped: [], quizSkills: [{ skillName: "SIEM", questionCount: 4 }], coverage: "quiz_only" },
    { courseId: "3", title: "ไม่มีทักษะ", product: null, level: "101", status: "published", mapped: [], quizSkills: [], coverage: "none" },
  ],
  products: [
    { product: "NLG", courseCount: 2, template: [{ skillName: "Syslog", weight: 50 }] },
    { product: "SOAR", courseCount: 0, template: [] },
  ],
  totals: { courses: 3, mapped: 1, quizOnly: 1, none: 1, publishedWithoutMapping: 1 },
});
const setForCourse = vi.fn().mockResolvedValue([]);
const setProductTemplate = vi.fn().mockResolvedValue([]);

vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: any) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/lib/api", () => ({
  api: {
    skillMapping: { overview: () => overview(), setForCourse: (...a: any[]) => setForCourse(...a), setProductTemplate: (...a: any[]) => setProductTemplate(...a) },
    competency: {
      list: vi.fn().mockResolvedValue([{ skillId: "s1", competencyId: "c1", competencyName: "Technical", name: "Linux" }]),
      listCompetencies: vi.fn().mockResolvedValue([{ competencyId: "c1", name: "Technical", status: "active", createdAt: "" }]),
      addSkill: vi.fn(),
    },
  },
}));

import { CourseSkillCatalog } from "./CourseSkillCatalog";

describe("CourseSkillCatalog", () => {
  it("shows every course grouped by product with coverage, and warns about published courses without skills", async () => {
    render(<CourseSkillCatalog />);
    expect(await screen.findByText("NLG 201")).toBeTruthy();
    expect(screen.getByText("ไม่มีทักษะ")).toBeTruthy();
    expect(screen.getByText(/มี 1 คอร์สที่เผยแพร่แล้วแต่ยังไม่ได้ผูกทักษะ/)).toBeTruthy();
    expect(screen.getByText("ไม่ระบุผลิตภัณฑ์")).toBeTruthy();
  });

  it("maps a course from quiz + product-template suggestions with tiered weights", async () => {
    render(<CourseSkillCatalog />);
    await screen.findByText("NLG 201");
    fireEvent.click(screen.getAllByText("ผูกทักษะ")[0]);
    expect(screen.getByText(/ข้อสอบวัด 4 ข้อ/)).toBeTruthy();
    expect(screen.getByText(/ชุดทักษะ NLG/)).toBeTruthy();
    expect(screen.getByText(/คอร์สอื่นใน NLG/)).toBeTruthy();
    fireEvent.click(screen.getByText("รับทั้งหมด (3)"));
    fireEvent.change(screen.getByLabelText("น้ำหนักของ SIEM"), { target: { value: "primary" } });
    fireEvent.click(screen.getByText("บันทึก"));
    await waitFor(() =>
      expect(setForCourse).toHaveBeenCalledWith("2", [
        { skillName: "SIEM", weight: 100 },
        { skillName: "Syslog", weight: 50 },
        { skillName: "Log Management", weight: 20 },
      ])
    );
  });

  it("sets a product skill set ahead of its courses", async () => {
    render(<CourseSkillCatalog />);
    await screen.findByText("NLG 201");
    fireEvent.click(screen.getByText("ชุดทักษะประจำผลิตภัณฑ์"));
    expect(screen.getByText("ยังไม่มีคอร์สในระบบ")).toBeTruthy();
    fireEvent.click(screen.getByText("ตั้งชุดทักษะ"));
    fireEvent.change(screen.getByLabelText("ค้นหาทักษะ"), { target: { value: "lin" } });
    fireEvent.click(screen.getByText(/\+ Linux/));
    fireEvent.click(screen.getByText("บันทึก"));
    await waitFor(() => expect(setProductTemplate).toHaveBeenCalledWith("SOAR", [{ skillName: "Linux", weight: 100 }]));
  });
});
