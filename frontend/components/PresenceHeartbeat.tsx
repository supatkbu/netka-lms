"use client";

import { useEffect } from "react";
import { useSession } from "next-auth/react";
import { api } from "@/lib/api";

// Must stay comfortably shorter than PresenceService.ONLINE_WINDOW_MS (90s)
// on the backend, so one dropped/delayed beat doesn't flip this tab's user
// to offline while they're still here.
const HEARTBEAT_INTERVAL_MS = 30 * 1000;

// Real-time "online" status for the admin user directory
// (app/(app)/admin/users/page.tsx) — a Postgres last-seen heartbeat, not
// Redis/WebSocket (see backend/src/presence). Mounted in AppShell next to
// IdleSessionGuard so every logged-in role sends heartbeats, not just admin
// — admin needs to see everyone ELSE's status, not just their own.
export function PresenceHeartbeat() {
  const { data: session } = useSession();

  useEffect(() => {
    if (!session) return;

    let cancelled = false;
    const beat = () => {
      // Paused while the tab is backgrounded — same "don't pretend someone's
      // here when they're not" intent as IdleSessionGuard's real-interaction
      // tracking, just for presence instead of session expiry.
      if (document.hidden) return;
      api.presence.heartbeat().catch(() => {
        // Best-effort — a missed heartbeat just means this tab looks
        // offline until the next one lands; no user-facing error needed.
      });
    };

    beat();
    const interval = setInterval(() => {
      if (!cancelled) beat();
    }, HEARTBEAT_INTERVAL_MS);

    const onVisibilityChange = () => {
      if (!document.hidden) beat();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [session]);

  return null;
}
