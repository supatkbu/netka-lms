import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getServerSession: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("next-auth", () => ({ getServerSession: mocks.getServerSession }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));

import RootPage from "./page";

describe("RootPage role landing", () => {
  beforeEach(() => {
    mocks.getServerSession.mockReset();
    mocks.redirect.mockReset();
  });

  it.each([
    [["employee"], "/dashboard"],
    [["manager", "employee"], "/manager"],
    [["executive", "employee"], "/executive"],
    [["admin", "manager"], "/admin"],
    [undefined, "/dashboard"],
  ])("redirects roles %j to %s", async (roles, destination) => {
    mocks.getServerSession.mockResolvedValue(roles ? { roles } : null);
    await RootPage();
    expect(mocks.redirect).toHaveBeenCalledWith(destination);
  });
});