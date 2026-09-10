import { Lesson } from "@/lib/api";

// Real shape (confirmed via a live production SQL SELECT — see
// frontend/lib/privacyFoundationCourse.ts's comment): courseId 72 has
// exactly ONE Chapter row, and the 16 real curriculum topics are LESSON
// rows (order 0-15) underneath that single Chapter — "01-1 Privacy
// Concept" .. "01-16 Quiz". Missions group those 16 LESSONS into 4 groups
// of 4 by Lesson.order, purely presentational, not a new backend concept.
// (An earlier draft of this file grouped by Chapter.order instead — wrong,
// based on a stale seed-file assumption of 16 Chapters; fixed after a real
// DB query corrected it.)
export const EXPECTED_LESSON_COUNT = 16;
export const LESSONS_PER_MISSION = 4;

export interface Mission {
  missionNumber: number; // 1-4
  title: string;
  lessons: Lesson[];
}

const MISSION_TITLES: Record<number, string> = {
  1: "ภารกิจที่ 1 · พื้นฐานความเป็นส่วนตัว",
  2: "ภารกิจที่ 2 · หลักการและวงจรชีวิตข้อมูล",
  3: "ภารกิจที่ 3 · การออกแบบและจริยธรรม",
  4: "ภารกิจที่ 4 · ประยุกต์ใช้จริง",
};

// Returns null (rather than a ragged/mis-grouped result) whenever this
// course's real Lesson count under its one Chapter ever drifts from the
// expected 16 — the caller (PrivacyFoundationLearningView) falls back to a
// flat, ungrouped Lesson list in that case instead of silently mislabeling
// missions.
export function groupLessonsIntoMissions(lessons: Lesson[]): Mission[] | null {
  if (lessons.length !== EXPECTED_LESSON_COUNT) return null;
  const sorted = [...lessons].sort((a, b) => a.order - b.order);
  const byMission = new Map<number, Lesson[]>();
  sorted.forEach((lesson, index) => {
    const missionNumber = Math.floor(index / LESSONS_PER_MISSION) + 1;
    if (!byMission.has(missionNumber)) byMission.set(missionNumber, []);
    byMission.get(missionNumber)!.push(lesson);
  });
  return Array.from(byMission.entries())
    .sort(([a], [b]) => a - b)
    .map(([missionNumber, missionLessons]) => ({
      missionNumber,
      title: MISSION_TITLES[missionNumber] ?? `ภารกิจที่ ${missionNumber}`,
      lessons: missionLessons,
    }));
}

// The real, in-data marker for "this Lesson is the end-of-course exam
// gateway" — Lesson.type === "Quiz" (order 15, "01-16 Quiz"), confirmed via
// the same live query. Used to gate LessonStepTabs' Quiz step to only this
// Lesson, since the actual scored assessment (api.quiz.*) is course-scoped,
// not lesson-scoped — there is no real per-lesson quiz to show on the
// other 15 lessons.
export function isQuizLesson(lesson: Lesson | null | undefined): boolean {
  return lesson?.type === "Quiz";
}

// The real, in-data marker for "this Lesson is the hands-on
// Workshop/Assignment" — Lesson.type === "Workshop" (order 14,
// "01-15 Workshop", completionRule "submit_required"), confirmed via the
// same live query. Used to decide where ActivityStep surfaces the
// course-scoped PracticalAssessmentsPanel (see that file's comment for why
// it isn't repeated on all 16 lessons).
export function isWorkshopLesson(lesson: Lesson | null | undefined): boolean {
  return lesson?.type === "Workshop";
}
