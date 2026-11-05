import { describe, expect, it } from "vitest";
import { PER_KIND_LIMIT, searchPalette, type PaletteSources } from "./command-palette";

const src: PaletteSources = {
  menu: [
    { label: "รายวิชา", href: "/admin/courses", group: "หลักสูตร" },
    { label: "ผลการเรียนและผลสอบ", href: "/admin/learning-results", group: "ผู้เรียน" },
    { label: "ผู้ใช้และองค์กร", href: "/admin/users", group: "คนและสิทธิ์" },
  ],
  courses: [
    { courseId: "1", code: "NDPP100", title: "Privacy Foundation" },
    { courseId: "2", code: "NDPP1000", title: "Advanced" },
    { courseId: "3", code: "PMP101", title: "Foundations of Project Management" },
  ],
  users: [
    { userId: "u1", userDisplayName: "Khatawut Thongyoy", roleTier: "admin" },
    { userId: "u2", userDisplayName: "ณัฐวุฒิ ศรีสมบูรณ์", roleTier: "manager" },
  ],
};

describe("searchPalette", () => {
  it("shows the menu when nothing is typed", () => {
    const r = searchPalette("  ", src);
    expect(r.map((x) => x.kind)).toEqual(["menu", "menu", "menu"]);
    expect(r[0]).toMatchObject({ label: "รายวิชา", href: "/admin/courses", sub: "หลักสูตร" });
  });

  it("finds people, courses and menu pages in one list, grouped menu → course → user", () => {
    const r = searchPalette("found", src);
    // a title that starts with the query comes before one that only has it as a later word
    expect(r.map((x) => x.key)).toEqual(["c:3", "c:1"]);
    expect(searchPalette("khata", src).map((x) => x.key)).toEqual(["u:u1"]);
    expect(searchPalette("ผู้", src).map((x) => x.kind)).toEqual(["menu", "menu"]);
  });

  it("ranks an exact course-code start above a later match (P3-14 behaviour)", () => {
    const r = searchPalette("ndpp100", src);
    expect(r.map((x) => x.key)).toEqual(["c:1", "c:2"]); // NDPP100 first, NDPP1000 second
  });

  it("puts the exact course code first even when a longer code is listed before it", () => {
    const swapped: PaletteSources = { ...src, courses: [src.courses[1], src.courses[0]] }; // NDPP1000 before NDPP100
    expect(searchPalette("NDPP100", swapped).map((x) => x.key)).toEqual(["c:1", "c:2"]);
  });

  it("matches case-insensitively and ignores no-match input", () => {
    expect(searchPalette("PMP", src).map((x) => x.key)).toEqual(["c:3"]);
    expect(searchPalette("zzzz", src)).toEqual([]);
  });

  it("builds links that the target pages understand and caps each group", () => {
    const course = searchPalette("pmp101", src)[0];
    expect(course.href).toBe("/admin/courses?q=PMP101");
    const user = searchPalette("khata", src)[0];
    expect(user.href).toBe("/admin/users?q=Khatawut%20Thongyoy");
    const many: PaletteSources = { ...src, courses: Array.from({ length: 20 }, (_, i) => ({ courseId: String(i), code: `X${i}`, title: "t" })) };
    expect(searchPalette("x", many).filter((r) => r.kind === "course")).toHaveLength(PER_KIND_LIMIT);
  });
});
