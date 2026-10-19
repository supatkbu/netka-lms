import { describe, expect, it } from "vitest";
import { courseLabel, courseName } from "./course-name";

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
