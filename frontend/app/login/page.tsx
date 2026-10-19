"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const CALLBACK_URL = "/";

interface SignInResponse {
  url?: unknown;
}

export const loginRuntime = {
  navigate(url: string) {
    window.location.assign(url);
  },
};

export async function requestKeycloakRedirect(fetcher: typeof fetch = fetch): Promise<string> {
  const csrfResponse = await fetcher("/api/auth/csrf", {
    cache: "no-store",
    credentials: "same-origin",
  });
  if (!csrfResponse.ok) throw new Error("Unable to initialize SSO");
  const csrf = (await csrfResponse.json()) as { csrfToken?: unknown };
  if (typeof csrf.csrfToken !== "string" || !csrf.csrfToken) throw new Error("Missing SSO CSRF token");

  const signInResponse = await fetcher("/api/auth/signin/keycloak", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      csrfToken: csrf.csrfToken,
      callbackUrl: CALLBACK_URL,
      json: "true",
    }),
  });
  const result = (await signInResponse.json()) as SignInResponse;
  if (!signInResponse.ok || typeof result.url !== "string" || !result.url) throw new Error("Unable to open SSO");
  return result.url;
}

export default function LoginPage() {
  const hasStartedSignIn = useRef(false);
  const [signInFailed, setSignInFailed] = useState(false);

  const startKeycloakSignIn = useCallback(async () => {
    setSignInFailed(false);

    try {
      loginRuntime.navigate(await requestKeycloakRedirect());
    } catch {
      setSignInFailed(true);
    }
  }, []);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("error")) {
      hasStartedSignIn.current = true;
      setSignInFailed(true);
      return;
    }

    if (!hasStartedSignIn.current) {
      hasStartedSignIn.current = true;
      void startKeycloakSignIn();
    }
  }, [startKeycloakSignIn]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      {!signInFailed ? (
        <p className="sr-only" role="status" aria-live="polite">
          Opening SSO Portal
        </p>
      ) : (
        <section
          className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm"
          aria-labelledby="sso-error-title"
        >
          <h1 id="sso-error-title" className="text-lg font-semibold text-slate-900">
            Unable to open SSO Portal
          </h1>
          <p className="mt-2 text-sm text-slate-600" role="status">
            Check your connection and try again.
          </p>
          <button
            type="button"
            onClick={() => void startKeycloakSignIn()}
            className="mt-5 min-h-11 rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-primary-fg"
          >
            Try SSO Portal again
          </button>
        </section>
      )}
    </main>
  );
}
