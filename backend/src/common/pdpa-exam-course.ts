// วิชา "แบบทดสอบ PDPA ประจำปี 2569": สอบได้ครั้งเดียว + ต้องตอบครบทุกข้อ
// ระบุวิชาด้วย Moodle shortname (Course.code) ตรงตัวเท่านั้น (ไม่ใช้ courseId เพราะ local/prod ต่างกัน)
// fail-closed ฝั่งวิชาอื่น: ค่าว่าง/ไม่ตรง/ดึงข้อมูลวิชาไม่ได้ = ไม่ใช่วิชานี้ (พฤติกรรมวิชาอื่นเท่าเดิม)
export const PDPA_EXAM_COURSE_CODE = "PDPA-EXAM";

export function isPdpaExamCourseCode(code: unknown): boolean {
  // Exact legacy alias keeps the old code protected during rolling deployment/local parity.
  return typeof code === "string" && (code === PDPA_EXAM_COURSE_CODE || code === "PDPA-EXAM-2569");
}

// shortname ของวิชาแทบไม่เปลี่ยน cache เล็กน้อยกันไม่ให้ทุกการนับ attempt ต้องยิง Moodle ซ้ำ
// (เฉพาะผลที่ดึงสำเร็จ; ดึงไม่สำเร็จไม่ cache และตีความว่าไม่ใช่ PDPA)
const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { value: boolean; at: number }>();

export function clearPdpaExamCourseCache() {
  cache.clear();
}

export async function isPdpaExamCourseId(
  courses: { get(courseId: string): Promise<{ code?: unknown } | null | undefined> } | null | undefined,
  courseId: string,
  now = Date.now()
): Promise<boolean> {
  if (!courses || !courseId) return false;
  const hit = cache.get(courseId);
  if (hit && now - hit.at < CACHE_TTL_MS) return hit.value;
  try {
    const course = await courses.get(courseId);
    const value = isPdpaExamCourseCode(course?.code);
    cache.set(courseId, { value, at: now });
    return value;
  } catch {
    return false;
  }
}
