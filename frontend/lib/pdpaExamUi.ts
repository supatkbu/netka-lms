import { isPdpaExamCourse } from "@/lib/pdpaExamCourse";

// ข้อความแท็บ "ภาพรวม" ของหน้าเรียนวิชา "แบบทดสอบ PDPA ประจำปี 2569" (ตามที่ Supat ให้ ห้ามปรับถ้อยคำ)
export const PDPA_EXAM_OVERVIEW = {
  title: "แบบทดสอบ PDPA ประจำปี 2569",
  subtitle: "หลักสูตรทบทวน พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA) สำหรับพนักงาน",
  rows: [
    { label: "จำนวนข้อ / คะแนน", value: "30 ข้อ / 30 คะแนน (ข้อละ 1 คะแนน)" },
    { label: "คำชี้แจง", value: "โปรดเลือกคำตอบที่ถูกต้องที่สุดเพียงข้อเดียว" },
    {
      label: "ขอบเขตเนื้อหา",
      value:
        "ครอบคลุม 6 ส่วนของการทบทวนประจำปี 2569 ได้แก่ (1) ที่มาและความสำคัญ (2) ขอบเขตการบังคับใช้ (3) เนื้อหาสำคัญ (4) บทลงโทษ (5) PDPA กับการใช้งาน AI และ (6) กรณีศึกษา Data Breach & Privacy",
    },
  ],
  // บรรทัดแยก ไม่ปนกับข้อความที่ Supat ให้มา
  notes: ["สอบได้ครั้งเดียวเท่านั้น", "ต้องตอบครบทุกข้อก่อนส่ง"],
} as const;

export const PDPA_EXAM_ONE_TIME_NOTICE = "สอบได้ครั้งเดียวเท่านั้น";
export const PDPA_EXAM_ALREADY_TAKEN_NOTICE = "สอบได้ครั้งเดียวเท่านั้น และคุณสอบแล้ว";

/** เลขข้อ (เริ่มที่ 1) ที่ยังไม่ได้ตอบ; null/undefined/ติดลบ = ยังไม่ตอบ */
export function unansweredQuestionNumbers(answers: ReadonlyArray<number | null | undefined>, total: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < total; i++) {
    const a = answers[i];
    if (a == null || a < 0) out.push(i + 1);
  }
  return out;
}

/** PDPA ส่งได้ก็ต่อเมื่อมีข้อสอบและตอบครบทุกข้อ; วิชาอื่นคืน true เสมอ (ไม่จำกัดเพิ่ม) */
export function canSubmitExam(
  course: { code?: unknown } | null | undefined,
  answers: ReadonlyArray<number | null | undefined>,
  total: number,
): boolean {
  if (!isPdpaExamCourse(course)) return true;
  return total > 0 && unansweredQuestionNumbers(answers, total).length === 0;
}

/** PDPA: สอบแล้ว (attemptsUsed >= 1) = ห้ามเริ่ม/ทำซ้ำ; วิชาอื่น false เสมอ (ใช้กติกาเดิมของวิชานั้น) */
export function isOneTimeExamUsed(course: { code?: unknown } | null | undefined, attemptsUsed: number | null | undefined): boolean {
  return isPdpaExamCourse(course) && (attemptsUsed ?? 0) >= 1;
}
