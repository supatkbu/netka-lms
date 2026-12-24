import { describe, expect, it } from "vitest";
import { isPdpaExamCourse, PDPA_EXAM_COURSE_CODE, prioritizePdpaExam } from "./pdpaExamCourse";

it("pins PDPA before other courses without changing their order or mutating input", () => {
  const input = [{code:"NDPP200"}, {code:"NDPP100"}, {code:"PDPA-EXAM"}];
  expect(prioritizePdpaExam(input).map(c=>c.code)).toEqual(["PDPA-EXAM","NDPP200","NDPP100"]);
  expect(input.map(c=>c.code)).toEqual(["NDPP200","NDPP100","PDPA-EXAM"]);
});

// Snapshot shortname (Course.code) ของวิชาทั้งหมดใน Moodle local ณ 2026-11-19 (id: shortname)
// published ใน course_meta = 72,76-85,88,91,92,136,137,138,139 (ส่วนที่เหลือเป็น draft)
const LOCAL_COURSES: Array<{ id: string; code: string; published: boolean }> = [
  ...[
    ["72", "NDPP100"], ["76", "NDPP200"], ["77", "NDPP300"], ["78", "NDPP400"], ["79", "NDPP500"],
    ["80", "NDPP600"], ["81", "NDPP700"], ["82", "NDPP800"], ["83", "NDPP900"], ["84", "NDPP1000"],
    ["85", "NDPP1100"], ["88", "NDPP1600"], ["91", "NDPP1700"], ["92", "NDPP1800"],
    ["136", "ICW101"], ["137", "ICW102"], ["138", "ICW103"], ["139", "PDPA-EXAM-2569"],
  ].map(([id, code]) => ({ id, code, published: true })),
  ...[
    ["86", "NDPP1300"], ["87", "NDPP1400"], ["89", "NDPP1200"], ["90", "NDPP1500"], ["93", "NDPP1900"],
    ["94", "NDPP2000"], ["115", "NDPP2000-WS"], ["116", "NDPP2100"], ["117", "NLG101"], ["118", "ES101"],
    ["119", "NLG201"], ["120", "NLG211"], ["121", "NLG212"], ["122", "NLG221"], ["123", "NLG222"],
    ["124", "NLG301"], ["125", "NLG302"], ["126", "NLG303"], ["127", "NLG231"], ["128", "NLG-VP217"],
    ["129", "NLGD-MDES"], ["130", "NLGD-NTA"], ["131", "NLGD-NTS"], ["132", "NLGD-SAAS"],
    ["133", "NLG401"], ["134", "NLG402"], ["135", "NLG403"],
  ].map(([id, code]) => ({ id, code, published: false })),
];

describe("isPdpaExamCourse", () => {
  it("supports renamed PDPA-EXAM and retains exact legacy alias during rollout", () => {
    expect(isPdpaExamCourse({ code: "PDPA-EXAM" })).toBe(true);
    expect(isPdpaExamCourse({ code: "PDPA-EXAM-2569" })).toBe(true);
    expect(isPdpaExamCourse({ code: "PDPA-EXAM-NEW" })).toBe(false);
  });
  it("วิชาแบบทดสอบ PDPA ตรงเงื่อนไข", () => {
    expect(isPdpaExamCourse({ code: "PDPA-EXAM-2569" })).toBe(true);
  });
  it("ทุกวิชา local (published และ draft) ไม่ตรงเงื่อนไข ยกเว้นวิชา PDPA", () => {
    const matched = LOCAL_COURSES.filter((c) => isPdpaExamCourse({ code: c.code }));
    expect(matched.map((c) => c.id)).toEqual(["139"]);
    const publishedMatched = LOCAL_COURSES.filter((c) => c.published && isPdpaExamCourse({ code: c.code }));
    expect(publishedMatched).toHaveLength(1);
    expect(LOCAL_COURSES.filter((c) => c.published)).toHaveLength(18);
  });
  it("ข้อมูลว่าง/ไม่ครบ/ใกล้เคียง = ไม่แสดง (fail-closed)", () => {
    expect(isPdpaExamCourse(null)).toBe(false);
    expect(isPdpaExamCourse(undefined)).toBe(false);
    expect(isPdpaExamCourse({})).toBe(false);
    expect(isPdpaExamCourse({ code: "" })).toBe(false);
    expect(isPdpaExamCourse({ code: null })).toBe(false);
    expect(isPdpaExamCourse({ code: 139 })).toBe(false);
    expect(isPdpaExamCourse({ code: "pdpa-exam-2569" })).toBe(false);
    expect(isPdpaExamCourse({ code: " PDPA-EXAM-2569" })).toBe(false);
    expect(isPdpaExamCourse({ code: "PDPA-EXAM-2569-B" })).toBe(false);
    expect(isPdpaExamCourse({ code: "PDPA" })).toBe(false);
  });
  it("ค่าคงที่ตรงกับ shortname ที่ตั้งไว้", () => {
    expect(PDPA_EXAM_COURSE_CODE).toBe("PDPA-EXAM");
  });
});

import { isPdpaQuizOnlyCourse } from "./pdpaExamCourse";

describe("isPdpaQuizOnlyCourse (OR เพิ่มของ quizPrerequisitesComplete ในหน้าเรียน)", () => {
  const Q = [{ type: "Quiz" }];
  it("(ก) วิชา PDPA ที่มีแต่ Quiz = true", () => {
    expect(isPdpaQuizOnlyCourse({ code: "PDPA-EXAM-2569" }, Q)).toBe(true);
  });
  it("(ข) วิชาอื่นที่มีแต่ Quiz = false (ผลเดิม)", () => {
    for (const c of LOCAL_COURSES) {
      if (c.code !== "PDPA-EXAM-2569") expect(isPdpaQuizOnlyCourse({ code: c.code }, Q)).toBe(false);
    }
  });
  it("(ค) วิชา PDPA ที่มีบทผสม = false (ใช้ตรรกะเดิม)", () => {
    expect(isPdpaQuizOnlyCourse({ code: "PDPA-EXAM-2569" }, [{ type: "Video" }, { type: "Quiz" }])).toBe(false);
    expect(isPdpaQuizOnlyCourse({ code: "NDPP100" }, [{ type: "Video" }, { type: "Quiz" }])).toBe(false);
  });
  it("(ง) ข้อมูลไม่ครบ = false", () => {
    expect(isPdpaQuizOnlyCourse({ code: "PDPA-EXAM-2569" }, [])).toBe(false);
    expect(isPdpaQuizOnlyCourse({ code: "PDPA-EXAM-2569" }, undefined)).toBe(false);
    expect(isPdpaQuizOnlyCourse({ code: "PDPA-EXAM-2569" }, null)).toBe(false);
    expect(isPdpaQuizOnlyCourse(null, Q)).toBe(false);
    expect(isPdpaQuizOnlyCourse({}, Q)).toBe(false);
    expect(isPdpaQuizOnlyCourse({ code: "PDPA-EXAM-2569" }, [{}])).toBe(false);
  });
});
