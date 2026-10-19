import { beforeEach, describe, expect, it, vi } from "vitest";

const getSession = vi.fn();
vi.mock("next-auth/react", () => ({ getSession: (...a: unknown[]) => getSession(...a) }));

import { TOKEN_TTL_MS, getAccessToken, invalidateAccessToken } from "./session-token";

describe("getAccessToken", () => {
  beforeEach(() => {
    getSession.mockReset();
    invalidateAccessToken();
  });

  it("shares one session lookup between overlapping calls", async () => {
    getSession.mockResolvedValue({ accessToken: "t1" });
    const tokens = await Promise.all(Array.from({ length: 11 }, () => getAccessToken()));
    expect(tokens).toEqual(Array(11).fill("t1"));
    expect(getSession).toHaveBeenCalledTimes(1);
  });

  it("reuses the token inside the TTL and looks again after it", async () => {
    getSession.mockResolvedValueOnce({ accessToken: "a" }).mockResolvedValueOnce({ accessToken: "b" });
    let t = 1_000;
    expect(await getAccessToken(() => t)).toBe("a");
    t += TOKEN_TTL_MS - 1;
    expect(await getAccessToken(() => t)).toBe("a");
    t += 2;
    expect(await getAccessToken(() => t)).toBe("b");
    expect(getSession).toHaveBeenCalledTimes(2);
  });

  it("looks again right after invalidation (used on a 401)", async () => {
    getSession.mockResolvedValueOnce({ accessToken: "old" }).mockResolvedValueOnce({ accessToken: "new" });
    expect(await getAccessToken()).toBe("old");
    invalidateAccessToken();
    expect(await getAccessToken()).toBe("new");
  });

  it("returns undefined when signed out and does not hold a failed lookup open", async () => {
    getSession.mockResolvedValueOnce(null);
    expect(await getAccessToken()).toBeUndefined();
    invalidateAccessToken();
    getSession.mockRejectedValueOnce(new Error("network"));
    await expect(getAccessToken()).rejects.toThrow("network");
    getSession.mockResolvedValueOnce({ accessToken: "ok" });
    expect(await getAccessToken()).toBe("ok");
  });
});
