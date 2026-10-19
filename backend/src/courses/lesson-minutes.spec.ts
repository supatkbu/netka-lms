import { sumLessonMinutesByCourse } from "./lesson-minutes";

describe("sumLessonMinutesByCourse", () => {
  it("adds up lesson durations per course across all of its chapters", () => {
    const chapters = [
      { chapterId: "c1", courseId: "94" },
      { chapterId: "c2", courseId: "94" },
      { chapterId: "c3", courseId: "93" },
    ];
    const lessons = [
      { chapterId: "c1", durationMinutes: 30 },
      { chapterId: "c2", durationMinutes: 360 },
      { chapterId: "c3", durationMinutes: 45 },
      { chapterId: "c3", durationMinutes: null },
      { chapterId: "orphan", durationMinutes: 99 },
    ];
    expect(sumLessonMinutesByCourse(chapters, lessons)).toEqual(new Map([["94", 390], ["93", 45]]));
  });
});
