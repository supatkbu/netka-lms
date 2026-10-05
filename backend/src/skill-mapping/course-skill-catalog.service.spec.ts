import { CourseSkillCatalogService } from "./course-skill-catalog.service";

const repo = (rows: any[]) => ({ find: jest.fn().mockResolvedValue(rows), delete: jest.fn(), save: jest.fn((r) => r), create: jest.fn((r) => r) }) as any;

describe("CourseSkillCatalogService.overview", () => {
  const make = (products: any) =>
    new CourseSkillCatalogService(
      repo([
        { courseId: "1", skillName: "Linux", weight: 100 },
        { courseId: "1", skillName: "KPI", weight: 50 },
      ]),
      repo([{ product: "NLG", skillName: "Log Management", weight: 100 }]),
      repo([
        { courseId: "1", titleTh: "Linux 101", tag: "NDPP", level: "101", status: "published" },
        { courseId: "2", titleTh: "ข้อสอบล้วน", tag: "NDPP", level: "201", status: "published" },
        { courseId: "3", titleTh: "ร่าง", tag: "", level: "101", status: "draft" },
      ]),
      repo([{ courseId: "2", questions: [{ skill: "Docker" }, { skill: "Docker" }, { skill: " " }] }]),
      products
    );

  it("lists every course with its coverage, ignoring KPI-like mappings", async () => {
    const res = await make(repo([])).overview();
    expect(res.courses.map((c) => [c.courseId, c.coverage])).toEqual([
      ["1", "mapped"],
      ["2", "quiz_only"],
      ["3", "none"],
    ]);
    expect(res.courses[0].mapped).toEqual([{ skillName: "Linux", weight: 100 }]);
    expect(res.courses[1].quizSkills).toEqual([{ skillName: "Docker", questionCount: 2 }]);
    expect(res.courses[2].product).toBeNull();
    expect(res.totals).toEqual({ courses: 3, mapped: 1, quizOnly: 1, none: 1, publishedWithoutMapping: 1 });
  });

  it("includes products that have only a template or only a products row, and survives a products-table error", async () => {
    const withProducts = await make(repo([{ productId: "SOAR", name: "SOAR", status: "active" }])).overview();
    expect(withProducts.products.map((p) => [p.product, p.courseCount])).toEqual([
      ["NDPP", 2],
      ["NLG", 0],
      ["SOAR", 0],
    ]);
    expect(withProducts.products.find((p) => p.product === "NLG")!.template).toEqual([{ skillName: "Log Management", weight: 100 }]);

    const broken = { find: jest.fn().mockRejectedValue(new Error("relation does not exist")) } as any;
    const res = await make(broken).overview();
    expect(res.products.map((p) => p.product)).toEqual(["NDPP", "NLG"]);
  });

  it("replaces a product template as a whole set", async () => {
    const templates = repo([]);
    const svc = new CourseSkillCatalogService(repo([]), templates, repo([]), repo([]), repo([]));
    await svc.setProductTemplate(" NLG ", [{ skillName: "SIEM", weight: 50 }], "admin-1");
    expect(templates.delete).toHaveBeenCalledWith({ product: "NLG" });
    expect(templates.save).toHaveBeenCalledWith([{ product: "NLG", skillName: "SIEM", weight: 50, updatedBy: "admin-1" }]);
  });
});
