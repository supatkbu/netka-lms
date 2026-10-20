import { describe, expect, it } from "vitest";
import { courseLabel, courseName, courseNameParts } from "./course-name";

const pmp101 = {
  code: "PMP101",
  title: "PMP101: Foundations of Project Management",
  titleTh: "การจัดการโครงการ: พื้นฐาน (PMP101)",
};

describe("courseName / courseLabel", () => {
  it("prefers the Thai title and drops a trailing '(CODE)' so the code is not printed twice", () => {
    expect(courseName(pmp101)).toBe("การจัดการโครงการ: พื้นฐาน");
    expect(courseLabel(pmp101)).toBe("PMP101 — การจัดการโครงการ: พื้นฐาน");
  });

  it("falls back to the English title and strips a leading 'CODE: '", () => {
    expect(courseName({ code: "PMP101", title: "PMP101: Foundations of Project Management" })).toBe("Foundations of Project Management");
  });

  it("leaves names that do not contain the code untouched", () => {
    expect(courseName({ code: "NET101", title: "พื้นฐานเครือข่าย" })).toBe("พื้นฐานเครือข่าย");
    expect(courseLabel({ code: "NET101", title: "พื้นฐานเครือข่าย" })).toBe("NET101 — พื้นฐานเครือข่าย");
  });

  it("does not choke on regex characters in a code", () => {
    expect(courseName({ code: "C++101", title: "C++101: Intro" })).toBe("Intro");
  });

  it("never returns an empty name", () => {
    expect(courseName({ code: "X1", title: "X1" })).toBe("X1");
  });
});

describe("courseNameParts", () => {
  it("splits a long title at the first colon into a headline and a detail line", () => {
    const p = courseNameParts({
      code: "NET201",
      title: "เครือข่ายบนเครื่อง Linux (นอก Docker): Interface, Netplan, Default route, DNS และ Firewall ในเครื่อง",
    });
    expect(p.main).toBe("เครือข่ายบนเครื่อง Linux (นอก Docker)");
    expect(p.sub).toBe("Interface, Netplan, Default route, DNS และ Firewall ในเครื่อง");
    expect(p.full).toContain(p.main);
  });

  it("keeps a title without a colon whole", () => {
    const p = courseNameParts({ code: "NET302", title: "พอร์ตที่จำเป็น การขอเปิด Firewall และ DNS" });
    expect(p).toEqual({ main: "พอร์ตที่จำเป็น การขอเปิด Firewall และ DNS", full: "พอร์ตที่จำเป็น การขอเปิด Firewall และ DNS" });
  });

  it("does not split on a time-like or very short prefix", () => {
    expect(courseNameParts({ title: "A: B" }).sub).toBeUndefined();
  });
});
