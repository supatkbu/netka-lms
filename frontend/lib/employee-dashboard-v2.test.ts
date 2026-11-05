import { describe, expect, it } from "vitest";
import { buildPathSteps, buildTodos, greetingForHour, skillCells, type TodoInput } from "./employee-dashboard-v2";

const base: TodoInput = {
  overdue: [], dueSoon: [], awaitingQuiz: [], expiringCertificates: [], newAssignments: [], notStarted: [],
  weeklyHoursGoal: 3, hasManager: true,
};

describe("buildTodos", () => {
  it("is empty when nothing needs doing", () => {
    expect(buildTodos(base)).toEqual([]);
  });

  it("orders by urgency: overdue, awaiting quiz, due soon, then setup last", () => {
    const todos = buildTodos({
      ...base,
      weeklyHoursGoal: 0,
      notStarted: [{ courseId: "5", title: "E" }],
      dueSoon: [{ courseId: "3", title: "C", dueDate: "2026-10-30" }],
      awaitingQuiz: [{ courseId: "2", title: "B" }],
      overdue: [{ courseId: "1", title: "A", daysOverdue: 4 }],
    });
    expect(todos.map((t) => t.kind)).toEqual(["overdue", "awaiting-quiz", "due-soon", "not-started", "setup"]);
    expect(todos[0]).toMatchObject({ tone: "danger", detail: "เกินกำหนด 4 วัน", href: "/learning/1" });
  });

  it("asks for the missing weekly goal and missing manager, with no raw enum text", () => {
    const todos = buildTodos({ ...base, weeklyHoursGoal: 0, hasManager: false });
    expect(todos.map((t) => t.id)).toEqual(["setup-weekly-goal", "setup-manager"]);
    expect(todos[0].action).toBe("set-weekly-goal");
    expect(JSON.stringify(todos)).not.toMatch(/MANAGER|NOT_CONFIGURED|LOCKED/);
  });
});

describe("buildPathSteps", () => {
  it("locks only courses that report a real lock and explains why", () => {
    const steps = buildPathSteps([
      { courseId: "1", code: "NDPP100", title: "a", passed: true },
      { courseId: "2", code: "NDPP200", title: "b", passed: false },
      { courseId: "3", code: "NDPP300", title: "c", passed: false, locked: true, lockReason: "ต้องผ่าน NDPP200 ก่อน" },
      { courseId: "4", code: "NDPP400", title: "d", passed: true, locked: true },
    ]);
    expect(steps.map((s) => s.state)).toEqual(["passed", "unlocked", "locked", "passed"]);
    expect(steps[2].reason).toBe("ต้องผ่าน NDPP200 ก่อน");
    expect(steps[3].reason).toBeUndefined();
  });
});

describe("skillCells", () => {
  it("fills L1..current and marks the target level", () => {
    const r = skillCells(65, 80);
    expect(r.level).toBe(3);
    expect(r.target).toBe(4);
    expect(r.cells.map((c) => c.filled)).toEqual([true, true, true, false, false]);
    expect(r.cells.find((c) => c.isTarget)?.n).toBe(4);
  });
  it("has no target marker when none is set", () => {
    expect(skillCells(10, null).target).toBeNull();
  });
});

describe("greetingForHour", () => {
  it("switches at noon and 17:00", () => {
    expect([greetingForHour(8), greetingForHour(13), greetingForHour(19)]).toEqual(["สวัสดีตอนเช้า", "สวัสดีตอนบ่าย", "สวัสดีตอนเย็น"]);
  });
});
