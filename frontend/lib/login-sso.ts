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
