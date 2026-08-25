import { act, render } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IdleSessionGuard } from "./IdleSessionGuard";

let session: { user: { id: string }; error?: string } | null = { user: { id: "user-1" } };

vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: session }),
}));

describe("IdleSessionGuard", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    session = { user: { id: "user-1" } };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("uses federated logout when an authenticated session becomes idle", () => {
    const navigateTo = vi.fn();
    const { unmount } = render(<IdleSessionGuard navigateTo={navigateTo} />);

    act(() => {
      vi.advanceTimersByTime(30 * 60 * 1000);
    });

    expect(navigateTo).toHaveBeenCalledOnce();
    expect(navigateTo).toHaveBeenCalledWith("/api/auth/federated-logout");
    unmount();
  });

  it("clears a session whose Keycloak access token cannot be refreshed", () => {
    session = { user: { id: "user-1" }, error: "RefreshAccessTokenError" };
    const navigateTo = vi.fn();

    render(<IdleSessionGuard navigateTo={navigateTo} />);

    expect(navigateTo).toHaveBeenCalledOnce();
    expect(navigateTo).toHaveBeenCalledWith("/api/auth/federated-logout");
  });

  it("does not start an idle timer without a session", () => {
    session = null;
    const navigateTo = vi.fn();
    render(<IdleSessionGuard navigateTo={navigateTo} />);

    act(() => {
      vi.advanceTimersByTime(30 * 60 * 1000);
    });

    expect(navigateTo).not.toHaveBeenCalled();
  });
});
