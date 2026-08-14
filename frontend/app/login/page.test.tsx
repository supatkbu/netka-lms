import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LoginPage from "./page";

const signIn = vi.fn();
const push = vi.fn();
let sessionStatus = "unauthenticated";

vi.mock("next-auth/react", () => ({
  signIn: (...args: unknown[]) => signIn(...args),
  useSession: () => ({ data: null, status: sessionStatus }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

describe("LoginPage", () => {
  beforeEach(() => { signIn.mockReset(); push.mockReset(); sessionStatus = "unauthenticated"; });

  it("starts the Keycloak authorization flow", () => {
    render(<LoginPage />);
    fireEvent.click(screen.getByRole("button"));
    expect(signIn).toHaveBeenCalledWith("keycloak", { callbackUrl: "/dashboard" });
  });

  it("redirects an authenticated session to the dashboard", async () => {
    sessionStatus = "authenticated";
    render(<LoginPage />);
    await waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard"));
  });

  it("keeps the mobile card within the viewport", () => {
    const { container } = render(<LoginPage />);
    expect(container.firstElementChild).toHaveClass("overflow-x-hidden", "px-4");
    expect(container.querySelector(".max-w-\\[460px\\]")).toHaveClass("w-full", "min-w-0");
  });

  it("has no detectable accessibility violations", async () => {
    const { container } = render(<LoginPage />);
    const results = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
  });
});
