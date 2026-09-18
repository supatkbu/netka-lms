import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Separate test file (not a second `it()` in useEffectiveUserId.test.tsx) on
// purpose: `previewState`/`employeeRequest` are module-level singletons, so
// a second test in the SAME file would see the first test's already-cached
// `employees` list and never call this file's own manager-scoped loader.
// A fresh test file gets its own fresh module graph.
const mocks = vi.hoisted(() => ({
  listEmployees: vi.fn().mockResolvedValue([{ userId: "any-employee", userDisplayName: "Should Not Be Used" }]),
  listTeam: vi.fn().mockResolvedValue([
    { userId: "report-1", userDisplayName: "Direct Report One", position: "Engineer" },
  ]),
  logImpersonation: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({
    data: { user: { name: "Manager Test" }, userId: "manager-1", roles: ["employee", "manager"] },
  }),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard" }));
vi.mock("./api", () => ({
  api: {
    team: { listEmployees: mocks.listEmployees, listTeam: mocks.listTeam },
    audit: { logImpersonation: mocks.logImpersonation },
  },
}));

import { useEffectiveUserId } from "./useEffectiveUserId";

describe("useEffectiveUserId manager learner context", () => {
  it("scopes the preview roster to this manager's own real team, never the company-wide list", async () => {
    const { result } = renderHook(() => useEffectiveUserId());

    expect(result.current.userId).toBe("manager-1");
    expect(result.current.canPreview).toBe(true);
    await waitFor(() => expect(result.current.employees).toHaveLength(1));

    expect(mocks.listTeam).toHaveBeenCalledWith("manager-1");
    expect(mocks.listEmployees).not.toHaveBeenCalled();
    expect(result.current.employees).toEqual([{ userId: "report-1", userDisplayName: "Direct Report One", position: "Engineer" }]);

    act(() => result.current.setSelected("report-1"));
    expect(result.current.userId).toBe("report-1");
    expect(result.current.isPreviewing).toBe(true);

    act(() => result.current.setSelected(null));
    expect(result.current.userId).toBe("manager-1");
    expect(result.current.isPreviewing).toBe(false);
  });
});
