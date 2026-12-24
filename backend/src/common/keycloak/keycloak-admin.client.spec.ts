import { generateTemporaryPassword } from "./keycloak-admin.client";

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

describe("KeycloakAdminClient.resetPassword", () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  function client() {
    const { KeycloakAdminClient } = require("./keycloak-admin.client");
    const c = new KeycloakAdminClient();
    (c as any).tokenCache = { token: "t", expiresAt: Date.now() + 60000 };
    return c;
  }

  it("PUTs a temporary random password and returns it", async () => {
    const calls: any[] = [];
    global.fetch = jest.fn(async (url: any, init: any) => {
      calls.push({ url: String(url), init });
      return { ok: true, status: 204 } as any;
    }) as any;
    const res = await client().resetPassword("u1");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toMatch(/\/users\/u1\/reset-password$/);
    expect(calls[0].init.method).toBe("PUT");
    const body = JSON.parse(calls[0].init.body);
    expect(body).toMatchObject({ type: "password", temporary: true, value: res.temporaryPassword });
    expect(res.temporaryPassword).toHaveLength(20);
  });

  it("does not leak the password in the error when Keycloak rejects", async () => {
    global.fetch = jest.fn(async () => ({ ok: false, status: 500 }) as any) as any;
    await expect(client().resetPassword("u1")).rejects.toThrow("รีเซ็ตรหัสผ่านไม่สำเร็จ (500)");
  });

  it("reports a missing user", async () => {
    global.fetch = jest.fn(async () => ({ ok: false, status: 404 }) as any) as any;
    await expect(client().resetPassword("nope")).rejects.toThrow("ไม่พบผู้ใช้");
  });
});
