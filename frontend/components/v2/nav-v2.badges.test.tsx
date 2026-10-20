import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { flattenNav, SidebarNav } from "@/components/ui/SidebarNav";
import type { AdminOverview } from "@/lib/api";
import { ADMIN_NAV_V2, withAdminBadges } from "./nav-v2";

const overview = (queue: Partial<AdminOverview["queue"]> = {}): AdminOverview => ({
  generatedAt: "2026-10-19T04:00:00Z",
  queue: { overduePeople: 3, topicsOverSla: 0, usersWithoutCourses: 4, draftCourses: 8, pendingEnrollmentRequests: 0, practicalToReview: 5, pendingPdpaRequests: 1, ...queue },
  health: { duplicateUsers: [], unflaggedTestAccounts: [], programsWithoutCourses: [], tracksWithMissingCodes: [], employeesWithoutManager: [] },
  pipeline: { draft: 8, review: 0, needs_revision: 0, ready: 0, published: 14 },
});

describe("withAdminBadges", () => {
  it("returns the menu unchanged until the counts have loaded", () => {
    expect(withAdminBadges(ADMIN_NAV_V2, null)).toBe(ADMIN_NAV_V2);
  });

  it("puts each count on the page that handles it, urgent for overdue and SLA", () => {
    const leaves = Object.fromEntries(flattenNav(withAdminBadges(ADMIN_NAV_V2, overview())).map((l) => [l.href, l.badge]));
    expect(leaves["/admin/learning-results"]).toEqual({ count: 3, urgent: true });
    expect(leaves["/admin/pdpa-requests"]).toEqual({ count: 1, urgent: true });
    expect(leaves["/admin/courses"]).toEqual({ count: 8 });
    expect(leaves["/admin/practical-review"]).toEqual({ count: 5 });
    expect(leaves["/admin/assign-course"]).toEqual({ count: 4 });
    expect(leaves["/admin/settings"]).toBeUndefined();
  });
});

describe("SidebarNav badges", () => {
  it("shows a leaf badge, hides zero counts and sums a collapsed group", () => {
    const groups = withAdminBadges(ADMIN_NAV_V2, overview());
    render(<SidebarNav groups={groups} activeHref="/admin/courses" />);
    // "หลักสูตร" holds the active page so it is open: its leaf badge shows the 8 drafts
    expect(screen.getByLabelText("8 รายการ")).toBeTruthy();
    // "ผู้เรียน" is collapsed: 3 overdue + 4 without courses + 5 practical reviews = 12
    expect(screen.getByLabelText("12 รายการรอดำเนินการในกลุ่มนี้")).toBeTruthy();
    // a zero count draws nothing
    expect(screen.queryByLabelText("0 รายการ")).toBeNull();
  });
});
