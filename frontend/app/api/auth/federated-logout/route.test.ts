import { beforeEach, describe, expect, it, vi } from "vitest";

const { getTokenMock, redirectMock, cookieSetMock } = vi.hoisted(() => ({
  getTokenMock: vi.fn(),
  redirectMock: vi.fn(),
  cookieSetMock: vi.fn(),
}));

vi.mock("next-auth/jwt", () => ({ getToken: getTokenMock }));
vi.mock("next/server", () => ({
  NextResponse: { redirect: redirectMock },
}));

import { GET } from "./route";

describe("federated logout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXTAUTH_SECRET = "test-secret";
    process.env.NEXTAUTH_URL = "https://learn.netka.internal";
    process.env.KEYCLOAK_ISSUER = "https://sso.netka.internal/realms/netka-academy";
    process.env.KEYCLOAK_CLIENT_ID = "netka-lms";
    redirectMock.mockImplementation((url: string) => ({
      url,
      cookies: { set: cookieSetMock },
    }));
  });

  it("logs out of Keycloak and returns to the LMS login page", async () => {
    getTokenMock.mockResolvedValue({ idToken: "id-token" });
    const req = {
      cookies: {
        getAll: () => [
          { name: "next-auth.session-token.0" },
          { name: "unrelated-cookie" },
        ],
      },
    };

    const response = await GET(req as never) as unknown as { url: string };
    const logoutUrl = new URL(response.url);

    expect(logoutUrl.origin + logoutUrl.pathname).toBe(
      "https://sso.netka.internal/realms/netka-academy/protocol/openid-connect/logout",
    );
    expect(logoutUrl.searchParams.get("client_id")).toBe("netka-lms");
    expect(logoutUrl.searchParams.get("id_token_hint")).toBe("id-token");
    expect(logoutUrl.searchParams.get("post_logout_redirect_uri")).toBe(
      "https://learn.netka.internal/login",
    );
    expect(cookieSetMock).toHaveBeenCalledTimes(1);
    expect(cookieSetMock).toHaveBeenCalledWith(
      "next-auth.session-token.0",
      "",
      { maxAge: 0, path: "/" },
    );
  });

  it("still returns to login when the app session no longer has an ID token", async () => {
    getTokenMock.mockResolvedValue(null);
    const req = { cookies: { getAll: () => [] } };

    const response = await GET(req as never) as unknown as { url: string };
    const logoutUrl = new URL(response.url);

    expect(logoutUrl.searchParams.get("client_id")).toBe("netka-lms");
    expect(logoutUrl.searchParams.has("id_token_hint")).toBe(false);
    expect(logoutUrl.searchParams.get("post_logout_redirect_uri")).toBe(
      "https://learn.netka.internal/login",
    );
  });
});
