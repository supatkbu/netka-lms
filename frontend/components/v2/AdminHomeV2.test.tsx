import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import axe from "axe-core";
import type { AdminOverview } from "@/lib/api";
import { buildHealth, buildQueue } from "@/lib/admin-overview-v2";
import { AdminHomeV2 } from "./AdminHomeV2";

const overview = (o: Partial<AdminOverview> = {}): AdminOverview => ({
  generatedAt: "2026-10-19T04:00:00Z",
  queue: { overduePeople: 3, topicsOverSla: 0, usersWithoutCourses: 4, draftCourses: 1, pendingEnrollmentRequests: 2, practicalToReview: 0, pendingPdpaRequests: 1 },
  health: {
    duplicateUsers: [{ name: "Khatawut Thongyoy", count: 2, userIds: ["1", "2"] }],
    unflaggedTestAccounts: [{ userId: "9", name: "SSO SmokeTest" }],
    programsWithoutCourses: [{ programId: "csa", name: "CSA" }],
    tracksWithMissingCodes: [{ trackId: "t", name: "Consultant Track", missingCodes: ["NDPP101", "NDPP201"] }],
    employeesWithoutManager: [{ userId: "e", name: "Nipa" }],
  },
  pipeline: { draft: 1, review: 2, needs_revision: 0, ready: 3, published: 20 },
  ...o,
});

describe("admin overview view-model", () => {
  it("lists every queue item and keeps the zero ones", () => {
    const q = buildQueue(overview());
    expect(q.map((r) => r.key)).toEqual(["overdue", "pdpa", "sla", "requests", "practical", "nocourse", "draft"]);
    expect(q.find((r) => r.key === "draft")!.href).toBe("/admin/courses?status=draft");
  });

  it("reports only the checks that found something", () => {
    expect(buildHealth(overview()).map((h) => h.key)).toEqual(["dup", "test", "prog", "track", "mgr"]);
    const clean = overview({ health: { duplicateUsers: [], unflaggedTestAccounts: [], programsWithoutCourses: [], tracksWithMissingCodes: [], employeesWithoutManager: [] } });
    expect(buildHealth(clean)).toEqual([]);
  });

  it("summarises long name lists instead of printing all of them", () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ userId: String(i), name: `คน${i}` }));
    const row = buildHealth(overview({ health: { ...overview().health, employeesWithoutManager: many } })).find((h) => h.key === "mgr")!;
    expect(row.detail).toBe("คน0, คน1, คน2 และอีก 3");
  });
});

describe("AdminHomeV2", () => {
  it("shows the queue with big numbers, data health with fix links and the five pipeline stages", () => {
    render(<AdminHomeV2 overview={overview()} />);
    expect(screen.getByRole("heading", { name: "งานของแอดมินวันนี้" })).toBeTruthy();
    expect(screen.getByLabelText("3 รายการ", { selector: "div" })).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "แก้ไข" })).toHaveLength(5);
    expect(screen.getByText(/NDPP101\/NDPP201/)).toBeTruthy();
    for (const label of ["ร่าง", "รอตรวจ", "ต้องแก้ไข", "พร้อมเผยแพร่", "เผยแพร่แล้ว"]) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByText("ร่าง").closest("a")?.getAttribute("href")).toBe("/admin/courses?status=draft");
  });

  it("says so when there is nothing to do or fix", () => {
    const clean = overview({
      queue: { overduePeople: 0, topicsOverSla: 0, usersWithoutCourses: 0, draftCourses: 0, pendingEnrollmentRequests: 0, practicalToReview: 0, pendingPdpaRequests: 0 },
      health: { duplicateUsers: [], unflaggedTestAccounts: [], programsWithoutCourses: [], tracksWithMissingCodes: [], employeesWithoutManager: [] },
    });
    render(<AdminHomeV2 overview={clean} />);
    expect(screen.getByText("ไม่พบปัญหาข้อมูล")).toBeTruthy();
    expect(screen.getAllByText("ไม่มีงานค้าง")).toHaveLength(7);
  });

  it("has no detectable accessibility violations", async () => {
    const { container } = render(<AdminHomeV2 overview={overview()} />);
    const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });
});
