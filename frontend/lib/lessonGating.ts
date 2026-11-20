// Pure rules for the Lesson Player's "next" navigation and video gate, kept
// out of learning/[id]/page.tsx so they can be unit-tested.

// The learner-facing rule is "watch the video to the end (100%)". A 0.1%
// epsilon only absorbs float rounding of position/duration; it is not a
// lower threshold (0.1% of a 10 minute video is 0.6 s).
export const VIDEO_DONE_PERCENT = 99.9;

export const VIDEO_REQUIREMENT_TEXT = "ต้องดูวิดีโอนี้ให้จบ (อย่างน้อย 100%) จึงจะนับว่าเรียนบทเรียนนี้เสร็จสิ้น";

export function isVideoWatched(watchPercent: number | null | undefined): boolean {
  return (watchPercent ?? 0) >= VIDEO_DONE_PERCENT;
}

// Video part of the "next" gate. A round-2 learner (canSkip) who already has
// the lesson marked complete (via "ทำเครื่องหมายว่าเรียนแล้ว") is not forced to
// replay the video either.
export function isVideoGateSatisfied(args: {
  hasVideo: boolean;
  watchPercent: number | null | undefined;
  lessonCompleted: boolean;
  canSkip: boolean;
}): boolean {
  if (!args.hasVideo) return true;
  if (isVideoWatched(args.watchPercent)) return true;
  return args.canSkip && args.lessonCompleted;
}

export interface NextNavState {
  nextLessonLocked: boolean;
  // Crossing into the next chapter needs the chapter marked complete; that is
  // done by the button itself when every lesson in the chapter is complete.
  nextChapterLocked: boolean;
  nextChapterNeedsMarking: boolean;
}

export function getNextNavState(args: {
  lessonCompleted: boolean;
  videoGateOk: boolean;
  allLessonsInChapterComplete: boolean;
  chapterCompleted: boolean;
  // Round-2 learner (already passed/certified this course before, then reset).
  // The "next lesson" lock only applies to a first pass: a round-2 learner can
  // move on freely. Course completion is still gated server-side (every lesson
  // must be marked complete before the exam opens).
  canSkip?: boolean;
}): NextNavState {
  return {
    nextLessonLocked: !args.canSkip && (!args.lessonCompleted || !args.videoGateOk),
    nextChapterLocked: !args.videoGateOk || !(args.chapterCompleted || args.allLessonsInChapterComplete),
    nextChapterNeedsMarking: !args.chapterCompleted,
  };
}

// Where the end-of-course exam panel is rendered: on the course's Quiz lesson
// when it has one, otherwise on the very last lesson (courses with a published
// exam but no Quiz-type lesson, e.g. ICW101/NWS101, otherwise never show it).
export function pickExamHostLessonId(
  lessonsInCourseOrder: { lessonId: string; type: string }[]
): string | null {
  if (lessonsInCourseOrder.length === 0) return null;
  const quizLesson = lessonsInCourseOrder.find((l) => l.type === "Quiz");
  return (quizLesson ?? lessonsInCourseOrder[lessonsInCourseOrder.length - 1]).lessonId;
}

// Furthest-watched tracker used for the anti-skip clamp. `tick` MUST be
// applied before any completion check that reads `trusted()` in the same
// timeupdate event: the final timeupdate (currentTime === duration) is the
// last event a first-time viewer ever produces.
export function createWatchTracker() {
  let last = 0;
  let max = 0;
  return {
    tick(currentTime: number) {
      const step = currentTime - last;
      if (step > 0 && step < 2 && currentTime > max) max = currentTime;
      last = currentTime;
    },
    trusted(raw: number, alreadyComplete = false) {
      return alreadyComplete ? raw : Math.min(raw, max);
    },
    get max() {
      return max;
    },
  };
}
