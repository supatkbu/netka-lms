import {
  countOverduePeople, countTopicsOverSla, findDuplicateUsers, findEmployeesWithoutManager, findProgramsWithoutCourses,
  findTracksWithMissingCodes, findUnflaggedTestAccounts, findUsersWithoutCourses, pipelineCounts,
} from "./admin-overview.logic";

const u = (id: string, name: string, extra: object = {}) => ({ id, name, ...extra });

describe("admin overview checks", () => {
  it("finds the same name on more than one account, ignoring case and spacing", () => {
    const dup = findDuplicateUsers([u("1", "Khatawut  Thongyoy"), u("2", "khatawut thongyoy"), u("3", "Somchai")]);
    expect(dup).toEqual([{ name: "Khatawut  Thongyoy", count: 2, userIds: ["1", "2"] }]);
    expect(findDuplicateUsers([u("1", "A"), u("2", "B")])).toEqual([]);
  });

  it("flags test-looking accounts that are not already excluded from reports", () => {
    const users = [u("1", "SSO SmokeTest"), u("2", "admin Test"), u("3", "Somchai", { email: "somchai@netka.internal" }), u("4", "X", { username: "qa-dummy" })];
    expect(findUnflaggedTestAccounts(users, new Set(["2"])).map((x) => x.userId)).toEqual(["1", "4"]);
  });

  it("finds programs with no course, matching the tag case-insensitively", () => {
    const programs = [{ programId: "pmp", name: "PMP" }, { programId: "csa", name: "CSA" }];
    expect(findProgramsWithoutCourses(programs, [{ tag: "PMP", status: "published" }])).toEqual([{ programId: "csa", name: "CSA" }]);
  });

  it("finds tracks that cite a course code nobody has", () => {
    const tracks = [
      { trackId: "t1", name: "NDPP Certified Consultant Track", objectives: "NDPP101, NDPP201 then NDPP100" },
      { trackId: "t2", name: "Privacy", objectives: "NDPP100" },
      { trackId: "t3", name: "No codes", objectives: null },
    ];
    expect(findTracksWithMissingCodes(tracks, ["ndpp100", "NDPP200"])).toEqual([
      { trackId: "t1", name: "NDPP Certified Consultant Track", missingCodes: ["NDPP101", "NDPP201"] },
    ]);
  });

  it("lists employees with no manager and users with no enrolment", () => {
    const emps = [u("1", "A"), u("2", "B")];
    expect(findEmployeesWithoutManager(emps, new Set(["1"])).map((e) => e.id)).toEqual(["2"]);
    expect(findUsersWithoutCourses(emps, new Set(["2"])).map((e) => e.id)).toEqual(["1"]);
  });

  it("counts overdue as people, only for assigned unfinished work, skipping excluded accounts", () => {
    const rows = [
      { userId: "a", type: "assigned", status: "in-progress", dueDate: "2026-10-01" },
      { userId: "a", type: "assigned", status: "overdue", dueDate: "2026-09-01" },
      { userId: "b", type: "assigned", status: "passed", dueDate: "2026-09-01" },
      { userId: "c", type: "self", status: "in-progress", dueDate: "2026-09-01" },
      { userId: "d", type: "assigned", status: "in-progress", dueDate: "2026-12-01" },
      { userId: "x", type: "assigned", status: "in-progress", dueDate: "2026-09-01" },
      { userId: "e", type: "assigned", status: "in-progress", dueDate: new Date("2026-10-18T00:00:00Z") },
    ];
    expect(countOverduePeople(rows, new Set(["x"]), "2026-10-19")).toBe(2);
  });

  it("counts topics over the SLA only when there is no real answer yet", () => {
    const now = new Date("2026-10-19T12:00:00Z");
    const old = "2026-10-18T00:00:00Z";
    const topics = [
      { status: "open", replyCount: 0, createdAt: old },
      { status: "answered", replyCount: 0, createdAt: old }, // "answered" with no reply is not settled
      { status: "answered", replyCount: 2, createdAt: old }, // settled
      { status: "resolved", replyCount: 0, createdAt: old }, // settled
      { status: "draft", replyCount: 0, createdAt: old }, // not published
      { status: "open", replyCount: 0, createdAt: "2026-10-19T08:00:00Z" }, // only 4h old
    ];
    expect(countTopicsOverSla(topics, now)).toBe(2);
  });

  it("counts courses per production stage", () => {
    expect(pipelineCounts([{ status: "draft" }, { status: "draft" }, { status: "published" }, { status: "weird" }, {}])).toEqual({
      draft: 2, review: 0, needs_revision: 0, ready: 0, published: 1,
    });
  });
});
