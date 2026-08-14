import { beforeEach, describe, expect, it, vi } from "vitest";

// api.ts's request()/requestBlob()/requestForm() all attach the Keycloak
// access token from the NextAuth session onto every backend call (see
// backend/src/auth/keycloak.guard.ts, which requires exactly this Bearer
// header) — this is the frontend half of "session handling" and, unlike
// the guard itself, had no coverage at all.
const getSession = vi.fn();
vi.mock("next-auth/react", () => ({ getSession: (...args: unknown[]) => getSession(...args) }));

const jsonResponse = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" }, ...init });

describe("api.ts request()", () => {
  beforeEach(() => {
    getSession.mockReset();
    vi.resetModules();
    vi.stubGlobal("fetch", vi.fn());
  });

  it("attaches the session's accessToken as a Bearer header", async () => {
    getSession.mockResolvedValue({ accessToken: "token-123" });
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(jsonResponse({ ok: true }));
    const { api } = await import("./api");

    await api.courses.list();

    const [, init] = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(init.headers.Authorization).toBe("Bearer token-123");
  });

  it("omits the Authorization header entirely when there is no session", async () => {
    getSession.mockResolvedValue(null);
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(jsonResponse({ ok: true }));
    const { api } = await import("./api");

    await api.courses.list();

    const [, init] = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(init.headers.Authorization).toBeUndefined();
  });

  it("throws NestJS's parsed error message (not the raw JSON body) on a non-ok response", async () => {
    getSession.mockResolvedValue({ accessToken: "token-123" });
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
      new Response(JSON.stringify({ statusCode: 400, message: "ไม่พบรายวิชานี้ในระบบ", error: "Bad Request" }), {
        status: 400,
      })
    );
    const { api } = await import("./api");

    await expect(api.courses.list()).rejects.toThrow("ไม่พบรายวิชานี้ในระบบ");
  });

  it("joins class-validator's array-of-strings message into one string", async () => {
    getSession.mockResolvedValue({ accessToken: "token-123" });
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
      new Response(JSON.stringify({ statusCode: 400, message: ["field a is required", "field b is required"] }), {
        status: 400,
      })
    );
    const { api } = await import("./api");

    await expect(api.courses.list()).rejects.toThrow("field a is required, field b is required");
  });

  it("does not throw JSON-parse errors on an empty-body success response (e.g. 204/void endpoints)", async () => {
    getSession.mockResolvedValue({ accessToken: "token-123" });
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(new Response("", { status: 200 }));
    const { api } = await import("./api");

    await expect(api.courses.list()).resolves.toBeUndefined();
  });
});
