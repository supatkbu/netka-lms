import { generateTemporaryPassword, KeycloakAdminClient } from "./keycloak-admin.client";

describe("generateTemporaryPassword", () => {
  it("creates a long, non-deterministic password not derived from a username", () => {
    const values = new Set(Array.from({ length: 64 }, () => generateTemporaryPassword()));
    expect(values.size).toBe(64);
    for (const value of values) {
      expect(value).toHaveLength(20);
      expect(value).not.toContain("Netka-");
      expect(value).toMatch(/^[A-Za-z2-9!@#$%^&*]+$/);
    }
  });
});

describe("KeycloakAdminClient.logoutUser", () => {
  const makeClient = () => {
    const client = new KeycloakAdminClient();
    (client as any).baseUrl = "https://keycloak.internal";
    (client as any).realm = "netka-academy";
    (client as any).tokenCache = { token: "admin-token", expiresAt: Date.now() + 60_000 };
    return client;
  };

  afterEach(() => jest.restoreAllMocks());

  it("revokes all active sessions through the Keycloak admin logout endpoint", async () => {
    const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue({ ok: true, status: 204 } as Response);

    await expect(makeClient().logoutUser("user-1")).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledWith(
      "https://keycloak.internal/admin/realms/netka-academy/users/user-1/logout",
      { method: "POST", headers: { Authorization: "Bearer admin-token" } }
    );
  });

  it("treats an already-missing Keycloak account as successfully logged out", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue({ ok: false, status: 404 } as Response);

    await expect(makeClient().logoutUser("user-1")).resolves.toBeUndefined();
  });
});
