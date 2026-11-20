"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { loginRuntime, requestKeycloakRedirect } from "@/lib/login-sso";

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
