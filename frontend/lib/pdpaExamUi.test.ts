import { describe, expect, it } from "vitest";
import {
  PDPA_EXAM_ALREADY_TAKEN_NOTICE,
  PDPA_EXAM_ONE_TIME_NOTICE,
  PDPA_EXAM_OVERVIEW,
  canSubmitExam,
  isOneTimeExamUsed,
  unansweredQuestionNumbers,
} from "./pdpaExamUi";

const PDPA = { code: "PDPA-EXAM-2569" };
const OTHER = { code: "NDPP100" };
const full = Array.from({ length: 30 }, () => 1);

describe("ข้อความแท็บภาพรวม (ตรงตามที่ Supat ให้ทุกตัวอักษร)", () => {
  it("หัวข้อ หัวข้อรอง และ 3 แถว", () => {
    expect(PDPA_EXAM_OVERVIEW.title).toBe("แบบทดสอบ PDPA ประจำปี 2569");
    expect(PDPA_EXAM_OVERVIEW.subtitle).toBe("หลักสูตรทบทวน พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA) สำหรับพนักงาน");
    expect(PDPA_EXAM_OVERVIEW.rows).toEqual([
      { label: "จำนวนข้อ / คะแนน", value: "30 ข้อ / 30 คะแนน (ข้อละ 1 คะแนน)" },
      { label: "คำชี้แจง", value: "โปรดเลือกคำตอบที่ถูกต้องที่สุดเพียงข้อเดียว" },
      {
        label: "ขอบเขตเนื้อหา",
        value:
          "ครอบคลุม 6 ส่วนของการทบทวนประจำปี 2569 ได้แก่ (1) ที่มาและความสำคัญ (2) ขอบเขตการบังคับใช้ (3) เนื้อหาสำคัญ (4) บทลงโทษ (5) PDPA กับการใช้งาน AI และ (6) กรณีศึกษา Data Breach & Privacy",
      },
    ]);
  });
  it("บรรทัดเตือนแยกต่างหาก ไม่ปนกับข้อความที่ให้มา", () => {
    expect(PDPA_EXAM_OVERVIEW.notes).toEqual(["สอบได้ครั้งเดียวเท่านั้น", "ต้องตอบครบทุกข้อก่อนส่ง"]);
    for (const r of PDPA_EXAM_OVERVIEW.rows) for (const n of PDPA_EXAM_OVERVIEW.notes) expect(r.value).not.toContain(n);
    expect(PDPA_EXAM_ONE_TIME_NOTICE).toBe("สอบได้ครั้งเดียวเท่านั้น");
    expect(PDPA_EXAM_ALREADY_TAKEN_NOTICE).toContain("สอบแล้ว");
  });
});

describe("canSubmitExam", () => {
  it("PDPA: ตอบไม่ครบ = ส่งไม่ได้, ตอบครบ 30 = ส่งได้", () => {
    const partial = [...full];
    partial[6] = -1;
    expect(canSubmitExam(PDPA, partial, 30)).toBe(false);
    expect(canSubmitExam(PDPA, full, 30)).toBe(true);
    expect(canSubmitExam(PDPA, [], 30)).toBe(false);
    expect(canSubmitExam(PDPA, [], 0)).toBe(false);
  });
  it("วิชาอื่น/ข้อมูลว่าง: ไม่ถูกจำกัด (true เสมอ) เหมือนเดิม", () => {
    expect(canSubmitExam(OTHER, [-1, -1], 2)).toBe(true);
    expect(canSubmitExam(null, [], 0)).toBe(true);
    expect(canSubmitExam(undefined, [], 0)).toBe(true);
    expect(canSubmitExam({}, [-1], 1)).toBe(true);
  });
});

describe("unansweredQuestionNumbers", () => {
  it("บอกเลขข้อที่ยังไม่ตอบ (เริ่มที่ 1)", () => {
    expect(unansweredQuestionNumbers([0, -1, 2, null, undefined], 5)).toEqual([2, 4, 5]);
    expect(unansweredQuestionNumbers([], 3)).toEqual([1, 2, 3]);
    expect(unansweredQuestionNumbers(full, 30)).toEqual([]);
  });
});

describe("isOneTimeExamUsed", () => {
  it("PDPA: สอบแล้ว = true; ยังไม่สอบ/ว่าง = false", () => {
    expect(isOneTimeExamUsed(PDPA, 1)).toBe(true);
    expect(isOneTimeExamUsed(PDPA, 2)).toBe(true);
    expect(isOneTimeExamUsed(PDPA, 0)).toBe(false);
    expect(isOneTimeExamUsed(PDPA, undefined)).toBe(false);
  });
  it("วิชาอื่น/ข้อมูลว่าง: false เสมอ", () => {
    expect(isOneTimeExamUsed(OTHER, 5)).toBe(false);
    expect(isOneTimeExamUsed(null, 5)).toBe(false);
  });
});
