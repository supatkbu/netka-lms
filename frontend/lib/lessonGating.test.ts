import { describe, expect, it } from "vitest";
import {
  createWatchTracker,
  getNextNavState,
  isVideoGateSatisfied,
  isVideoWatched,
  pickExamHostLessonId,
} from "./lessonGating";

// Simulates the browser: timeupdate every 0.25 s, last one at currentTime === duration.
function playThrough(duration: number, order: "completion-first" | "tick-first") {
  const t = createWatchTracker();
  let completedAt: number | null = null;
  const times: number[] = [];
  for (let c = 0.25; c < duration; c += 0.25) times.push(c);
  times.push(duration);
  for (const c of times) {
    const check = () => {
      const percent = (t.trusted(c) / duration) * 100;
      if (completedAt === null && percent >= 100) completedAt = c;
    };
    if (order === "completion-first") {
      check();
      t.tick(c);
    } else {
      t.tick(c);
      check();
    }
  }
  return completedAt;
}

describe("first full watch completes the lesson (root cause of 'watch twice')", () => {
  it("OLD order (completion check before tracker update) never completes on the first pass", () => {
    expect(playThrough(185.5, "completion-first")).toBeNull();
  });
  it("NEW order (tracker first) completes on the final timeupdate of the first pass", () => {
    expect(playThrough(185.5, "tick-first")).toBe(185.5);
  });
  it("a forward seek does not advance the trusted position", () => {
    const t = createWatchTracker();
    t.tick(1);
    t.tick(1.25);
    t.tick(120); // seek
    expect(t.max).toBe(1.25);
    expect(t.trusted(120)).toBe(1.25);
    expect(t.trusted(120, true)).toBe(120);
  });
});

describe("video gate", () => {
  it("treats 99.9..100 as watched, 99.7 as not (DB duration 186 vs real 185.5 case)", () => {
    expect(isVideoWatched(100)).toBe(true);
    expect(isVideoWatched(99.95)).toBe(true);
    expect(isVideoWatched((185.5 / 186) * 100)).toBe(false);
    expect(isVideoWatched(undefined)).toBe(false);
  });
  it("no video -> satisfied", () => {
    expect(isVideoGateSatisfied({ hasVideo: false, watchPercent: 0, lessonCompleted: false, canSkip: false })).toBe(true);
  });
  it("first-round learner with a completed lesson but <100% watched stays gated", () => {
    expect(isVideoGateSatisfied({ hasVideo: true, watchPercent: 92, lessonCompleted: true, canSkip: false })).toBe(false);
  });
  it("round-2 learner who marked the lesson done passes without replay", () => {
    expect(isVideoGateSatisfied({ hasVideo: true, watchPercent: 0, lessonCompleted: true, canSkip: true })).toBe(true);
    expect(isVideoGateSatisfied({ hasVideo: true, watchPercent: 0, lessonCompleted: false, canSkip: true })).toBe(false);
  });
});

describe("next navigation", () => {
  const base = { lessonCompleted: true, videoGateOk: true, allLessonsInChapterComplete: true, chapterCompleted: false };
  it("unlocks next lesson once lesson done + video ok", () => {
    expect(getNextNavState(base).nextLessonLocked).toBe(false);
    expect(getNextNavState({ ...base, lessonCompleted: false }).nextLessonLocked).toBe(true);
    expect(getNextNavState({ ...base, videoGateOk: false }).nextLessonLocked).toBe(true);
  });
  it("first pass stays locked until the lesson is complete; round-2 learner (canSkip) can move on freely", () => {
    const notDone = { ...base, lessonCompleted: false, videoGateOk: false };
    expect(getNextNavState(notDone).nextLessonLocked).toBe(true);
    expect(getNextNavState({ ...notDone, canSkip: false }).nextLessonLocked).toBe(true);
    expect(getNextNavState({ ...notDone, canSkip: true }).nextLessonLocked).toBe(false);
  });
  it("round-2 does not relax the chapter gate (every lesson must still be complete)", () => {
    const s = getNextNavState({ ...base, allLessonsInChapterComplete: false, canSkip: true });
    expect(s.nextChapterLocked).toBe(true);
  });
  it("last lesson of chapter: next-chapter unlocked without separate chapter click, and flags that it must mark the chapter", () => {
    const s = getNextNavState(base);
    expect(s.nextChapterLocked).toBe(false);
    expect(s.nextChapterNeedsMarking).toBe(true);
  });
  it("next chapter stays locked while another lesson in the chapter is incomplete", () => {
    expect(getNextNavState({ ...base, allLessonsInChapterComplete: false }).nextChapterLocked).toBe(true);
  });
  it("already-marked chapter needs no marking", () => {
    const s = getNextNavState({ ...base, chapterCompleted: true });
    expect(s.nextChapterNeedsMarking).toBe(false);
    expect(s.nextChapterLocked).toBe(false);
  });
});

describe("exam host lesson", () => {
  it("uses the Quiz lesson when present", () => {
    expect(pickExamHostLessonId([{ lessonId: "a", type: "Article" }, { lessonId: "q", type: "Quiz" }, { lessonId: "z", type: "Article" }])).toBe("q");
  });
  it("falls back to the last lesson when the course has no Quiz lesson", () => {
    expect(pickExamHostLessonId([{ lessonId: "a", type: "Article" }, { lessonId: "b", type: "Article" }])).toBe("b");
    expect(pickExamHostLessonId([])).toBeNull();
  });
});
