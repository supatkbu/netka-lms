import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listEmployees: vi.fn().mockResolvedValue([
    { userId: "employee-2", userDisplayName: "Employee Two" },
  ]),
  logImpersonation: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({
    data: { user: { name: "Admin Test" }, userId: "admin-1", roles: ["admin"] },
  }),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/catalog" }));
vi.mock("./api", () => ({
  api: {
    team: { listEmployees: mocks.listEmployees },
    audit: { logImpersonation: mocks.logImpersonation },
  },
}));

import { useEffectiveUserId } from "./useEffectiveUserId";

describe("useEffectiveUserId admin learner context", () => {
  it("uses the admin's own identity until an employee is explicitly selected", async () => {
    const { result } = renderHook(() => useEffectiveUserId());

    expect(result.current.userId).toBe("admin-1");
    expect(result.current.isPreviewing).toBe(false);
    await waitFor(() => expect(result.current.employees).toHaveLength(1));
    expect(result.current.userId).toBe("admin-1");
    expect(result.current.isPreviewing).toBe(false);

    act(() => result.current.setSelected("employee-2"));
    expect(result.current.userId).toBe("employee-2");
    expect(result.current.isPreviewing).toBe(true);

    act(() => result.current.setSelected(null));
    expect(result.current.userId).toBe("admin-1");
    expect(result.current.isPreviewing).toBe(false);
  });
});
