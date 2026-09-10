// Single source of truth for the one course that gets the redesigned
// mission/step lesson-viewing UI (see the approved plan this implements).
// Every other courseId keeps rendering LegacyLearningView unchanged.
//
// Confirmed 2026-08-28 via a real read-only SQL SELECT against production
// (`netka_reporting-db` on nks-lms-data — this session's own sandbox
// blocked that query; a teammate/coordinator with production DB access ran
// it directly). course_meta courseId "72" = titleTh "01. Privacy
// Foundation", tag "NDPP", status "published". `scripts/seed.sql` /
// `scripts/moodle-course-ids.txt` (which claimed courseId "52") are STALE
// and do not match live data — do not trust them for this course again.
// (courseId 76 = "02. Privacy Law & Compliance" — a different course, not
// this one.)
//
// Also confirmed via that query: the real content shape under courseId 72
// is ONE Chapter row (chapterId 5d422f03-b00e-4af0-846e-ce2ab8b0a667,
// title "01. Privacy Foundation") containing 16 Lesson rows (order 0-15,
// "01-1 Privacy Concept" .. "01-16 Quiz") — NOT 16 Chapters as the
// original plan assumed. See missionGrouping.ts (groups by Lesson.order
// within that one Chapter, not by Chapter.order) and
// usePrivacyFoundationLearningData.ts for how the rest of this view was
// reworked around that real shape.
//
// INTENTIONALLY DISABLED (2026-08-31) — user decision to pause this whole
// initiative pending resumption. Nothing else was touched: LegacyLearningView.tsx,
// ProgressRing.tsx, and every file under components/learning/privacy-foundation/
// stay in the repo exactly as built, just unreferenced while this sentinel
// never matches a real courseId. The route wrapper (learning/[id]/page.tsx)
// therefore falls through to LegacyLearningView for every course, including
// 72, until this is flipped back to "72" (or whatever courseId is confirmed
// current at that time — re-verify against a live DB query first, the way
// this constant's value has already changed once before after "52" turned
// out to be stale).
export const PRIVACY_FOUNDATION_COURSE_ID = "__disabled__";

export function isPrivacyFoundationCourse(courseId: string | null | undefined): boolean {
  return courseId === PRIVACY_FOUNDATION_COURSE_ID;
}
