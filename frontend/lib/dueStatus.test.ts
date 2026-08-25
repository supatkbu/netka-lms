import { describe, expect, it } from "vitest";
import { getDeadlineBuckets, getDueStatus } from "./dueStatus";

describe("getDueStatus (Asia/Bangkok)", () => {
  it("handles due states", () => {
    expect(getDueStatus("2026-08-25", new Date("2026-08-24T12:00:00+07:00"))?.daysUntilDue).toBe(1);
    expect(getDueStatus("2026-08-24", new Date("2026-08-24T12:00:00+07:00"))?.dueToday).toBe(true);
    expect(getDueStatus("2026-08-21", new Date("2026-08-24T12:00:00+07:00"))?.daysUntilDue).toBe(-3);
  });

  it("switches days at Bangkok midnight", () => {
    expect(getDueStatus("2026-08-24", new Date("2026-08-23T16:59:59Z"))?.daysUntilDue).toBe(1);
    expect(getDueStatus("2026-08-24", new Date("2026-08-23T17:00:00Z"))?.daysUntilDue).toBe(0);
  });

  it("excludes completed and cancelled courses from all deadline consumers", () => {
    const now = new Date("2026-08-24T12:00:00+07:00");
    const items = [
      { id: "active", status: "in-progress", dueDate: "2026-08-21" },
      { id: "done", status: "passed", dueDate: "2026-08-20" },
      { id: "cancelled", status: "withdrawn", dueDate: "2026-08-20" },
      { id: "soon", status: "in-progress", dueDate: "2026-08-26" },
    ];
    const buckets = getDeadlineBuckets(items, now);
    expect(buckets.overdue.map((item) => item.id)).toEqual(["active"]);
    expect(buckets.dueSoon.map((item) => item.id)).toEqual(["soon"]);
  });
});
