import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LoginPage from "./page";
import { loginRuntime, requestKeycloakRedirect } from "@/lib/login-sso";

const fetchMock = vi.fn();
const navigate = vi.spyOn(loginRuntime, "navigate").mockImplementation(() => undefined);

describe("LoginPage", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    navigate.mockClear();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock
      .mockResolvedValueOnce({ ok: true, json: async () => ({ csrfToken: "csrf-token" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ url: "http://localhost:8081/sso" }) });
    window.history.replaceState({}, "", "/login");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState({}, "", "/login");
  });

  it("shows no intermediate LMS portal and starts Keycloak sign-in once", async () => {
    const { container, rerender } = render(<LoginPage />);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(container.querySelector("section")).not.toBeInTheDocument();

    await waitFor(() => expect(navigate).toHaveBeenCalledWith("http://localhost:8081/sso"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/auth/csrf");
    expect(fetchMock.mock.calls[1][0]).toBe("/api/auth/signin/keycloak");
    const signInBody = fetchMock.mock.calls[1][1]?.body as URLSearchParams;
    expect(signInBody.get("csrfToken")).toBe("csrf-token");
    expect(signInBody.get("callbackUrl")).toBe("/");

    rerender(<LoginPage />);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shows retry instead of looping on an authentication error", async () => {
    window.history.replaceState({}, "", "/login?error=OAuthCallback");
    render(<LoginPage />);

    expect(
      await screen.findByRole("heading", { name: "Unable to open SSO Portal" }),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows retry and retries when automatic sign-in rejects", async () => {
    fetchMock.mockReset();
    fetchMock
      .mockRejectedValueOnce(new Error("Keycloak unavailable"))
      .mockResolvedValueOnce({ ok: true, json: async () => ({ csrfToken: "retry-csrf" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ url: "http://localhost:8081/retry" }) });
    render(<LoginPage />);

    const retryButton = await screen.findByRole("button", {
      name: "Try SSO Portal again",
    });

    fireEvent.click(retryButton);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("http://localhost:8081/retry"));
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("uses the fixed callback and preserves NextAuth CSRF initiation", async () => {
    const isolatedFetch = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ csrfToken: "isolated-csrf" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ url: "https://sso.example.test/auth" }) });
    await expect(requestKeycloakRedirect(isolatedFetch as typeof fetch)).resolves.toBe("https://sso.example.test/auth");
    const body = isolatedFetch.mock.calls[1][1].body as URLSearchParams;
    expect(body.get("callbackUrl")).toBe("/");
    expect(body.get("json")).toBe("true");
  });

  it("has no detectable accessibility violations", async () => {
    const { container } = render(<LoginPage />);
    const results = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(
      results.violations.map(({ id, nodes }) => ({
        id,
        targets: nodes.map((node) => node.target),
      })),
    ).toEqual([]);
  });
});
