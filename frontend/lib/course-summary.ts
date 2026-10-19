import type { Lesson } from "@/lib/api";

// Course-level summary figures shown on the catalog and course detail pages.
// Derived from the lessons themselves so the header, the section list and the
// "includes" list can never disagree (course.hours is a separately edited
// field and had drifted: 4 h in the header vs 6 h 30 min of actual lessons).

export function totalDurationLabel(
  lessonMinutes: number,
  courseHours: number | undefined,
  unit: "hours" | "days" | undefined
): string {
  // Multi-day courses are scheduled in days; lesson minutes do not describe them.
  if (unit === "days" && courseHours && courseHours > 0) return `${courseHours} วัน`;
  if (lessonMinutes > 0) {
    const h = Math.floor(lessonMinutes / 60);
    const m = lessonMinutes % 60;
    if (h === 0) return `${m} นาที`;
    return m === 0 ? `${h} ชม.` : `${h} ชม. ${m} นาที`;
  }
  if (courseHours && courseHours > 0) return `${courseHours} ${unit === "days" ? "วัน" : "ชม."}`;
  return "ไม่ระบุ";
}

// "งานปฏิบัติ (Lab/Assignment)": lessons of those types, but never fewer than
// the published practical-assessment records the course already has.
export function countPracticalLessons(lessons: Pick<Lesson, "type">[], publishedAssessments: number): number {
  const fromLessons = lessons.filter((l) => l.type === "Lab" || l.type === "Assignment").length;
  return Math.max(fromLessons, publishedAssessments);
}
