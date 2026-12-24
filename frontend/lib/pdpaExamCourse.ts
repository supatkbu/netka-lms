// ปุ่ม "ทำแบบทดสอบ" ท้ายหน้ารายละเอียดวิชา แสดงเฉพาะวิชา "แบบทดสอบ PDPA ประจำปี 2569" วิชาเดียว
// ระบุด้วย Moodle shortname (Course.code) ซึ่ง Moodle บังคับไม่ให้ซ้ำ และต้องตั้งค่าเดียวกันบน prod
// ตอน publish (courseId ต่างกันระหว่าง local/prod จึงไม่ใช้) ตรงตัวเท่านั้น (fail-closed):
// ไม่ trim ไม่ปรับตัวพิมพ์ ค่าว่าง/ไม่ใช่ string = ไม่แสดง
export const PDPA_EXAM_COURSE_CODE = "PDPA-EXAM";

export function isPdpaExamCourse(course: { code?: unknown } | null | undefined): boolean {
  // Exact legacy alias preserves access throughout rolling deployment.
  return typeof course?.code === "string" && (course.code === PDPA_EXAM_COURSE_CODE || course.code === "PDPA-EXAM-2569");
}

// Pin only PDPA; retain the relative order of all other courses and source data.
export function prioritizePdpaExam<T extends { code?: unknown }>(courses: T[]): T[] {
  // Preserve the fetch wrapper's empty-body contract; do not fabricate list data.
  if (!Array.isArray(courses)) return courses;
  return [...courses].sort((a, b) => Number(isPdpaExamCourse(b)) - Number(isPdpaExamCourse(a)));
}

// วิชา PDPA ที่มีแต่บทเรียนประเภท Quiz: ถือว่า "บทเรียนก่อนหน้า" ครบ (ไม่มีอะไรต้องเรียนก่อนสอบ)
// ใช้เป็นเงื่อนไข OR เพิ่มจากตรรกะเดิมของหน้าเรียน เฉพาะวิชา PDPA เท่านั้น fail-closed:
// ไม่ใช่วิชา PDPA, ยังไม่มีบทเรียน (โหลดไม่ครบ) หรือมีบทที่ไม่ใช่ Quiz = false
export function isPdpaQuizOnlyCourse(
  course: { code?: unknown } | null | undefined,
  lessons: ReadonlyArray<{ type?: unknown }> | null | undefined,
): boolean {
  return isPdpaExamCourse(course) && !!lessons && lessons.length > 0 && lessons.every((l) => l.type === "Quiz");
}
