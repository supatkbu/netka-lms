import { getSession } from "next-auth/react";

// Every API call used to await getSession(), which is one extra request to
// /api/auth/session per call (a dashboard load made ~22 requests for 11 calls and
// queued behind the browser's per-host connection limit). This shares one lookup
// between calls that overlap, and reuses the result for a few seconds. The access
// token lives for minutes, so a short TTL never serves an expired one in practice;
// a 401 clears it immediately (see invalidateAccessToken in lib/api.ts).
export const TOKEN_TTL_MS = 5000;

let cached: { token: string | undefined; at: number } | null = null;
let inflight: Promise<string | undefined> | null = null;

export async function getAccessToken(now: () => number = Date.now): Promise<string | undefined> {
  if (cached && now() - cached.at < TOKEN_TTL_MS) return cached.token;
  if (!inflight) {
    inflight = getSession()
      .then((session) => {
        const token = (session as { accessToken?: string } | null)?.accessToken;
        cached = { token, at: now() };
        return token;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

export function invalidateAccessToken(): void {
  cached = null;
}
