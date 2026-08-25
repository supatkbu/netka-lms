"use client";

import { useEffect, useRef } from "react";
import { useSession } from "next-auth/react";

const IDLE_TIMEOUT_MS = 30 * 60 * 1000;

// Real client-side idle timeout — distinct from lib/auth.ts's server-side
// session.maxAge (a backstop only). That mechanism only resets when a
// request happens to hit the server (page nav, API call); someone sitting
// on an already-loaded page moving the mouse but firing no requests would
// have kept the session alive forever under that alone. This tracks actual
// user interaction directly and forces a real sign-out after 30 minutes of
// none, matching "if there's mouse movement, restart the count".
type IdleSessionGuardProps = {
  navigateTo?: (url: string) => void;
};

const navigateToFederatedLogout = (url: string) => {
  window.location.assign(url);
};

export function IdleSessionGuard({
  navigateTo = navigateToFederatedLogout,
}: IdleSessionGuardProps = {}) {
  const { data: session } = useSession();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!session) return;
    if ((session as { error?: string }).error === "RefreshAccessTokenError") {
      navigateTo("/api/auth/federated-logout");
      return;
    }

    const resetTimer = () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        navigateTo("/api/auth/federated-logout");
      }, IDLE_TIMEOUT_MS);
    };

    const events: (keyof WindowEventMap)[] = ["mousemove", "mousedown", "keydown", "scroll", "touchstart"];
    events.forEach((e) => window.addEventListener(e, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      events.forEach((e) => window.removeEventListener(e, resetTimer));
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [navigateTo, session]);

  return null;
}
