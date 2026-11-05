import { activeLearnerIds, type ActivitySources } from "./active-learners";

const to = new Date("2026-10-20T00:00:00+07:00");
const from = new Date("2026-07-22T00:00:00+07:00");
const empty: ActivitySources = { attempts: [], lessonCompletions: [], learningTime: [] };

describe("activeLearnerIds", () => {
  it("counts a person who took an exam, completed a lesson or logged time inside the window", () => {
    const ids = activeLearnerIds(
      {
        attempts: [{ userId: "a", attemptedAt: new Date("2026-09-01T10:00:00Z") }],
        lessonCompletions: [{ userId: "b", completedAt: new Date("2026-10-01T10:00:00Z") }],
        learningTime: [{ userId: "c", learningDate: "2026-10-10", seconds: 60 }],
      },
      from,
      to,
    );
    expect([...ids].sort()).toEqual(["a", "b", "c"]);
  });

  it("does not count activity outside the window, zero seconds, or an enrolment with no activity", () => {
    const ids = activeLearnerIds(
      {
        attempts: [{ userId: "old", attemptedAt: new Date("2026-01-01T00:00:00Z") }],
        lessonCompletions: [{ userId: "future", completedAt: new Date("2026-10-21T00:00:00Z") }],
        learningTime: [{ userId: "zero", learningDate: "2026-10-10", seconds: 0 }],
      },
      from,
      to,
    );
    expect(ids.size).toBe(0);
    expect(activeLearnerIds(empty, from, to).size).toBe(0);
  });

  it("counts each person once even with several kinds of activity", () => {
    const ids = activeLearnerIds(
      {
        attempts: [{ userId: "a", attemptedAt: new Date("2026-09-01T10:00:00Z") }],
        lessonCompletions: [{ userId: "a", completedAt: new Date("2026-09-02T10:00:00Z") }],
        learningTime: [{ userId: "a", learningDate: "2026-09-03", seconds: 5 }],
      },
      from,
      to,
    );
    expect(ids.size).toBe(1);
  });

  it("treats a null start as 'since the beginning' (date range = all)", () => {
    const ids = activeLearnerIds({ ...empty, attempts: [{ userId: "old", attemptedAt: new Date("2025-01-01T00:00:00Z") }] }, null, to);
    expect([...ids]).toEqual(["old"]);
  });

  it("reads a learning day as noon Bangkok time at the window edges", () => {
    const edge = activeLearnerIds({ ...empty, learningTime: [{ userId: "x", learningDate: "2026-07-22", seconds: 1 }] }, from, to);
    expect(edge.has("x")).toBe(true); // 12:00 on the first day is after 00:00 of that day
    const before = activeLearnerIds({ ...empty, learningTime: [{ userId: "y", learningDate: "2026-07-21", seconds: 1 }] }, from, to);
    expect(before.has("y")).toBe(false);
  });
});
