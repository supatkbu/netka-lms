import { describe, expect, it } from "vitest";
import type { Course, Enrollment, RecommendedCourse } from "./api";
import { buildCatalogIndex, filterAndSortCatalog } from "./catalog-model";

const course = (courseId: string, code: string, overrides: Partial<Course> = {}) =>
  ({ courseId, code, title: code, hours: 1, tag: "Privacy", level: "101", ...overrides }) as Course;
const enrollment = (courseId: string, status: Enrollment["status"], type: Enrollment["type"] = "self") =>
  ({ enrollmentId: `e-${courseId}`, userId: "target-user", courseId, status, type }) as Enrollment;
const recommendation = (courseId: string) =>
  ({ courseId, competencyName: "Privacy", gapScore: 50 }) as RecommendedCourse;

describe("catalog model", () => {
  it("pins PDPA ahead of recommendations in default order, while respecting filters and explicit sort", () => {
    const list=[course("r","AAA",{hours:1}),course("p","PDPA-EXAM",{hours:3})];
    const index=buildCatalogIndex(list,[],[recommendation("r")]);
    const base={search:"",quickFilter:"ทั้งหมด" as const,category:"ทั้งหมด",level:"ทั้งหมด",duration:"ทั้งหมด" as const};
    expect(filterAndSortCatalog(list,index,{...base,sortBy:"แนะนำ"}).map(c=>c.courseId)).toEqual(["p","r"]);
    expect(filterAndSortCatalog(list,index,{...base,sortBy:"ระยะเวลา"}).map(c=>c.courseId)).toEqual(["r","p"]);
    expect(filterAndSortCatalog(list,index,{...base,search:"AAA",sortBy:"แนะนำ"}).map(c=>c.courseId)).toEqual(["r"]);
  });
  const courses = [
    course("c1", "A101", { hours: 1, createdAt: "2026-01-01" }),
    course("c2", "B201", { hours: 3, tag: "Security", level: "201", createdAt: "2026-03-01" }),
    course("c3", "C301", { hours: 6, createdAt: "2026-02-01" }),
    course("c4", "D101", { hours: 2 }),
  ];
  const enrollments = [
    enrollment("c1", "in-progress", "assigned"),
    enrollment("c2", "passed"),
    enrollment("c3", "withdrawn"),
    enrollment("not-visible", "passed"),
  ];
  const recommendations = [recommendation("c4"), recommendation("not-visible")];

  it("calculates every status only from cards visible for the effective target user", () => {
    const index = buildCatalogIndex(courses, enrollments, recommendations);
    expect(index.stats).toEqual({ recommended: 1, mandatory: 1, inProgress: 1, completed: 1 });
    expect(Object.keys(index.enrollmentByCourse).sort()).toEqual(["c1", "c2"]);
    expect([...index.recommendedCourseIds]).toEqual(["c4"]);
  });

  it("combines search, category, level, duration and status filters", () => {
    const index = buildCatalogIndex(courses, enrollments, recommendations);
    expect(filterAndSortCatalog(courses, index, {
      search: "B2",
      quickFilter: "จบแล้ว",
      category: "Security",
      level: "201",
      duration: "2-5 ชม.",
      sortBy: "ชื่อ A-Z",
    }).map((item) => item.courseId)).toEqual(["c2"]);
  });

  it("keeps quick-filter counts consistent with the cards returned", () => {
    const index = buildCatalogIndex(courses, enrollments, recommendations);
    const cases = [
      ["แนะนำสำหรับคุณ", index.stats.recommended],
      ["ต้องเรียน", index.stats.mandatory],
      ["กำลังเรียน", index.stats.inProgress],
      ["จบแล้ว", index.stats.completed],
    ] as const;
    for (const [quickFilter, expected] of cases) {
      expect(filterAndSortCatalog(courses, index, {
        search: "", quickFilter, category: "ทั้งหมด", level: "ทั้งหมด", duration: "ทั้งหมด", sortBy: "แนะนำ",
      })).toHaveLength(expected);
    }
  });

  it("sorts recommendations first and supports duration/newest ordering", () => {
    const index = buildCatalogIndex(courses, enrollments, recommendations);
    const base = { search: "", quickFilter: "ทั้งหมด" as const, category: "ทั้งหมด", level: "ทั้งหมด", duration: "ทั้งหมด" as const };
    expect(filterAndSortCatalog(courses, index, { ...base, sortBy: "แนะนำ" })[0].courseId).toBe("c4");
    expect(filterAndSortCatalog(courses, index, { ...base, sortBy: "ระยะเวลา" }).map((item) => item.courseId)).toEqual(["c1", "c4", "c2", "c3"]);
    expect(filterAndSortCatalog(courses, index, { ...base, sortBy: "ใหม่ล่าสุด" })[0].courseId).toBe("c2");
  });

  it("returns an empty result instead of fabricated zero-state cards", () => {
    const index = buildCatalogIndex(courses, enrollments, recommendations);
    expect(filterAndSortCatalog(courses, index, {
      search: "ไม่มีรายวิชานี้", quickFilter: "ทั้งหมด", category: "ทั้งหมด", level: "ทั้งหมด", duration: "ทั้งหมด", sortBy: "แนะนำ",
    })).toEqual([]);
  });

  it("lists an exact code match before longer codes that merely start with it (NDPP100 vs NDPP1000)", () => {
    // titles chosen so that plain A-Z order would put NDPP1000 first
    const list = [course("x1", "NDPP1000", { title: "A" }), course("x2", "NDPP100", { title: "Z" }), course("x3", "NDPP2000", { title: "เกี่ยวกับ NDPP100" })];
    const index = buildCatalogIndex(list, [], []);
    const result = filterAndSortCatalog(list, index, { search: "ndpp100", quickFilter: "ทั้งหมด", category: "ทั้งหมด", level: "ทั้งหมด", duration: "ทั้งหมด", sortBy: "ชื่อ A-Z" } as any);
    expect(result.map((c) => c.code)).toEqual(["NDPP100", "NDPP1000", "NDPP2000"]);
  });
});
