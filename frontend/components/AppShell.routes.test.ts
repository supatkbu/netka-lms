import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { flattenNav } from "@/components/ui/SidebarNav";
import { NAV_BY_ROLE } from "./AppShell";

// Every sidebar link, for every role, must resolve to a real Next.js route.
// Guards against menu items that point at pages that were removed or never
// shipped (these render the default 404 page).
const APP_DIR = join(__dirname, "..", "app", "(app)");

describe("sidebar navigation", () => {
  for (const [role, groups] of Object.entries(NAV_BY_ROLE)) {
    it(`${role}: every menu link has a page.tsx`, () => {
      const missing = flattenNav(groups)
        .map((leaf) => leaf.href)
        .filter((href) => !existsSync(join(APP_DIR, href, "page.tsx")));
      expect(missing).toEqual([]);
    });
  }
});
