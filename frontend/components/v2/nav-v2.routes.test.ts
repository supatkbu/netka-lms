import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { flattenNav } from "@/components/ui/SidebarNav";
import { ADMIN_NAV_V2, TOP_NAV_V2, findActiveTopNav, flattenTopNav } from "./nav-v2";

const APP_DIR = join(__dirname, "..", "..", "app", "(app)");
const hasPage = (href: string) => existsSync(join(APP_DIR, href, "page.tsx"));

describe("v2 navigation", () => {
  for (const [role, items] of Object.entries(TOP_NAV_V2)) {
    it(`${role}: every top-nav link has a page.tsx`, () => {
      expect(flattenTopNav(items).map((l) => l.href).filter((h) => !hasPage(h))).toEqual([]);
    });
  }
  it("admin: every sidebar link has a page.tsx", () => {
    expect(flattenNav(ADMIN_NAV_V2).map((l) => l.href).filter((h) => !hasPage(h))).toEqual([]);
  });
  it("admin: labels are unique and no group shares a name with its item", () => {
    const leaves = flattenNav(ADMIN_NAV_V2).map((l) => l.label);
    expect(new Set(leaves).size).toBe(leaves.length);
    for (const g of ADMIN_NAV_V2) expect(g.items.map((i) => i.label)).not.toContain(g.group);
  });
  it("highlights the longest matching link", () => {
    expect(findActiveTopNav(TOP_NAV_V2.manager, "/manager")).toBe("/manager");
    expect(findActiveTopNav(TOP_NAV_V2.manager, "/manager/members/42")).toBe("/manager/members");
  });
  it("covers every route the old sidebar exposed (nothing becomes unreachable)", async () => {
    const { NAV_BY_ROLE } = await import("@/components/AppShell");
    const v2 = new Set([
      ...Object.values(TOP_NAV_V2).flatMap(flattenTopNav).map((l) => l.href),
      ...flattenNav(ADMIN_NAV_V2).map((l) => l.href),
    ]);
    // routes intentionally folded into other pages in v2 are listed here
    const folded = new Set(["/admin/new-course", "/settings/account"]);
    const missing = Object.values(NAV_BY_ROLE).flatMap(flattenNav).map((l) => l.href).filter((h) => !v2.has(h) && !folded.has(h));
    expect(missing).toEqual([]);
    // importing AppShell pulls in the whole shell, which is slow when the suite runs in parallel
  }, 30_000);
});
