import { describe, expect, it } from "vitest";
import type { TeamDashboardSummary, TeamSkillRow } from "@/lib/api";
import { buildCareCards, buildKpis, buildMemberRows, monthlyPoints, topSkillGaps } from "./manager-dashboard-v2";

type Row = TeamDashboardSummary["individualProgress"][number];
const row = (o: Partial<Row>): Row => ({
  enrollmentId: "e", userId: "u1", userDisplayName: "A", courseId: "c1", courseCode: "NDPP100", courseTitle: "t", progressPercent: 0,
  weightedOverallProgress: 0, type: "assigned", status: "in-progress", health: "normal", totalAttempts: 0, attemptsPassed: 0,
  resetCount: 0, updatedAt: "2026-10-01T00:00:00Z", ...o,
}) as Row;

const summary = (rows: Row[], extra: Partial<TeamDashboardSummary> = {}): TeamDashboardSummary => ({
  teamSize: 3,
  members: [{ userId: "u1", userDisplayName: "Anna" }, { userId: "u2", userDisplayName: "Boon" }, { userId: "u3", userDisplayName: "Chai" }],
  completionRate: 50, learningHours: 12, individualProgress: rows, monthlyCompletion: [], watchList: [],
  ...extra,
}) as unknown as TeamDashboardSummary;

describe("buildKpis", () => {
  it("counts people for mandatory, every attempt for the exam rate, and states numerator/denominator", () => {
    const k = buildKpis(summary([
      row({ userId: "u1", status: "passed", totalAttempts: 3, attemptsPassed: 1 }),
      row({ userId: "u1", enrollmentId: "e2", courseId: "c2", status: "passed", totalAttempts: 1, attemptsPassed: 1 }),
      row({ userId: "u2", status: "passed", totalAttempts: 1, attemptsPassed: 1 }),
      row({ userId: "u2", enrollmentId: "e4", courseId: "c4", status: "in-progress" }),
    ]));
    const by = Object.fromEntries(k.map((x) => [x.key, x]));
    expect(by.mandatory.value).toBe("1/2 คน");
    expect(by.mandatory.percent).toBe(50);
    expect(by.exam.value).toBe("60%");
    expect(by.exam.def).toContain("3 จาก 5 ครั้งที่สอบ");
    expect(by.completion.def).toContain("3 จาก 4 รายวิชา");
    expect(k.every((x) => x.def.length > 0)).toBe(true);
    expect(k.find((x) => x.key === "hours")!.def).toContain("ไม่ใช่เวลาเรียนจริง");
  });

  it("shows — rather than 0% when there is nothing to measure", () => {
    const k = buildKpis(summary([], { completionRate: 0 }));
    const by = Object.fromEntries(k.map((x) => [x.key, x]));
    expect(by.mandatory.value).toBe("—");
    expect(by.exam.value).toBe("—");
    expect(by.completion.value).toBe("—");
    expect(by.exam.percent).toBeNull();
  });
});

describe("buildMemberRows", () => {
  it("returns one row per person, worst health first, with mandatory x/y and latest open course", () => {
    const rows = buildMemberRows(summary([
      row({ userId: "u1", status: "passed" }),
      row({ userId: "u1", enrollmentId: "e2", courseId: "c2", courseCode: "NDPP200", progressPercent: 40, updatedAt: "2026-10-10T00:00:00Z" }),
      row({ userId: "u2", health: "urgent", status: "overdue" }),
    ], { watchList: [{ userId: "u2", health: "urgent", courses: [] }] as never }));
    expect(rows.map((r) => r.name)).toEqual(["Boon", "Anna", "Chai"]);
    const anna = rows.find((r) => r.userId === "u1")!;
    expect(anna).toMatchObject({ mandatoryTotal: 2, mandatoryPassed: 1, learning: { code: "NDPP200", progress: 40 } });
    expect(rows.find((r) => r.userId === "u3")).toMatchObject({ mandatoryTotal: 0, health: "normal" });
  });
});

describe("buildMemberRows: the course shown as กำลังเรียน", () => {
  const current = (rows: Row[]) => buildMemberRows(summary(rows)).find((r) => r.userId === "u1")!.learning;

  it("shows the course actually being studied, not a newer assignment nobody started", () => {
    const l = current([
      row({ courseId: "new", courseCode: "ICW101", progressPercent: 0, updatedAt: "2026-11-13T00:00:00Z" }),
      row({ enrollmentId: "e2", courseId: "old", courseCode: "NDPP300", progressPercent: 73, updatedAt: "2026-10-01T00:00:00Z" }),
    ]);
    expect(l).toMatchObject({ code: "NDPP300", progress: 73, notStarted: false, otherOpen: 1 });
  });

  it("picks the most advanced started course when several are in progress", () => {
    const l = current([
      row({ courseId: "a", courseCode: "A", progressPercent: 20, updatedAt: "2026-11-10T00:00:00Z" }),
      row({ enrollmentId: "e2", courseId: "b", courseCode: "B", progressPercent: 60, updatedAt: "2026-10-01T00:00:00Z" }),
    ]);
    expect(l).toMatchObject({ code: "B", progress: 60, notStarted: false, otherOpen: 1 });
  });

  it("when nothing is started, shows the newest assignment flagged as not started", () => {
    const l = current([
      row({ courseCode: "OLD", progressPercent: 0, updatedAt: "2026-10-01T00:00:00Z" }),
      row({ enrollmentId: "e2", courseId: "c2", courseCode: "ICW101", progressPercent: 0, updatedAt: "2026-11-13T00:00:00Z" }),
    ]);
    expect(l).toMatchObject({ code: "ICW101", progress: 0, notStarted: true, otherOpen: 1 });
  });

  it("shows nothing when every course is passed", () => {
    expect(current([row({ status: "passed" })])).toBeUndefined();
  });
});

describe("buildCareCards", () => {
  it("orders by severity, explains the reason in one line and offers extend only when there is a due date", () => {
    const s = summary([row({ userId: "u2", enrollmentId: "eX", courseId: "c9", status: "overdue", dueDate: "2026-10-01" })], {
      watchList: [
        { userId: "u1", userDisplayName: "Anna", health: "watch", courses: [{ courseId: "c1", courseCode: "NDPP100", courseTitle: "t", health: "watch", progressPercent: 5, failedAttempts: 0 }] },
        { userId: "u2", userDisplayName: "Boon", health: "urgent", courses: [{ courseId: "c9", courseCode: "NDPP900", courseTitle: "t", health: "urgent", progressPercent: 10, failedAttempts: 0, dueDate: "2026-10-01", daysOverdue: 18 }] },
      ] as never,
    });
    const cards = buildCareCards(s);
    expect(cards.map((c) => c.name)).toEqual(["Boon", "Anna"]);
    expect(cards[0]).toMatchObject({ reason: "เกินกำหนด", detail: "NDPP900 เกินกำหนด 18 วัน (ครบ 2026-10-01)", extendEnrollmentId: "eX" });
    expect(cards[1].extendEnrollmentId).toBeUndefined();
  });
});

describe("topSkillGaps / monthlyPoints", () => {
  it("ranks skills by members below target and ignores members with no policy", () => {
    const mk = (id: string, ready: boolean | null, skills: [string, boolean][]): TeamSkillRow => ({
      userId: id, userDisplayName: id, ready, verificationStatus: "VERIFIED" as never,
      skills: skills.map(([skillName, passed]) => ({ skillName, passed, layer: null, level: 1, targetLevel: 3, stale: false, basis: "none" as never })),
    });
    const gaps = topSkillGaps([mk("a", false, [["X", false], ["Y", true]]), mk("b", false, [["X", false]]), mk("c", null, [["X", false]])]);
    expect(gaps).toEqual([{ skill: "X", missing: 2, total: 2 }]);
    expect(topSkillGaps(null)).toEqual([]);
  });
  it("marks only the last month as still open", () => {
    const pts = monthlyPoints([{ month: "ส.ค.", completionRate: 80 }, { month: "ก.ย.", completionRate: null }, { month: "ต.ค.", completionRate: 20 }]);
    expect(pts.map((p) => p.current)).toEqual([false, false, true]);
  });
});
