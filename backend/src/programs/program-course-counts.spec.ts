import { countProgramCourses, sameProgramKey } from "./program-course-counts";

describe("program course counts", () => {
  it("matches a program to course tags regardless of letter case (program 'pmp' vs tag 'PMP')", () => {
    expect(sameProgramKey("pmp", "PMP")).toBe(true);
    expect(sameProgramKey(" NDPP ", "ndpp")).toBe(true);
    expect(sameProgramKey("NET", "NDPP")).toBe(false);
  });

  it("counts every course and, separately, the published ones", () => {
    const rows = [
      { tag: "NDPP", status: "published" },
      { tag: "NDPP", status: "published" },
      { tag: "NDPP", status: "draft" },
      { tag: "PMP", status: "published" },
      { tag: "PMP", status: "published" },
      { tag: "PMP", status: "published" },
    ];
    const counts = countProgramCourses(["NDPP", "pmp", "CSA"], rows);
    expect(counts.get("NDPP")).toEqual({ total: 3, published: 2 });
    expect(counts.get("pmp")).toEqual({ total: 3, published: 3 });
    expect(counts.get("CSA")).toEqual({ total: 0, published: 0 });
  });
});
