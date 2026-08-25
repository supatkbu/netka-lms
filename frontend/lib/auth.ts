// lib/auth.ts
//
// NextAuth config, split out from app/api/auth/[...nextauth]/route.ts because
// Next.js's App Router only allows route.ts files to export HTTP method
// handlers (GET, POST, ...) — exporting authOptions from there fails the
// build with "authOptions is not a valid Route export field".

import { NextAuthOptions } from "next-auth";
import KeycloakProvider from "next-auth/providers/keycloak";

// Two different addresses point at the same Keycloak container:
// - KEYCLOAK_ISSUER (http://localhost:8081/...) is what the user's BROWSER
//   can reach, and what Keycloak stamps into every token's "iss" claim
//   (because KC_HOSTNAME=localhost in docker-compose.yml) — used here only
//   for issuer validation and the login-page redirect.
// - KEYCLOAK_INTERNAL_URL (http://keycloak:8080/...) is the Docker-network
//   address this Next.js server container uses to reach Keycloak directly
//   for the token exchange / userinfo / discovery calls that happen
//   server-side, never through the browser.
const issuer = process.env.KEYCLOAK_ISSUER!;
const internalUrl = process.env.KEYCLOAK_INTERNAL_URL || issuer;

function accessTokenHasAudience(accessToken: unknown, expectedAudience: string): boolean {
  if (typeof accessToken !== "string") return false;
  try {
    const payload = accessToken.split(".")[1];
    if (!payload) return false;
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { aud?: string | string[] };
    return Array.isArray(claims.aud)
      ? claims.aud.includes(expectedAudience)
      : claims.aud === expectedAudience;
  } catch {
    return false;
  }
}

// Keycloak's access token has its own short lifespan (independent of the
// NextAuth session cookie's maxAge/updateAge below) — previously the jwt()
// callback only ever captured it once, at initial sign-in, and never
// refreshed it. Once that access token expired mid-session, every backend
// call kept sending the same stale token, and KeycloakGuard.verify()
// (backend/src/auth/keycloak.guard.ts) rejected it with "Invalid token"
// (jwt.verify's own expiry check) — reproduced as "ใช้งานไปสักพักจะขึ้นหน้านี้".
// This exchanges the refresh_token for a new access token, mirroring
// next-auth's own documented refresh-token rotation pattern.
async function refreshAccessToken(token: any) {
  try {
    const res = await fetch(`${internalUrl}/protocol/openid-connect/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: process.env.KEYCLOAK_CLIENT_ID!,
        client_secret: process.env.KEYCLOAK_CLIENT_SECRET!,
        grant_type: "refresh_token",
        refresh_token: token.refreshToken,
      }),
    });
    const refreshed = await res.json();
    if (!res.ok) throw refreshed;

    return {
      ...token,
      accessToken: refreshed.access_token,
      accessTokenExpires: Date.now() + refreshed.expires_in * 1000,
      refreshToken: refreshed.refresh_token ?? token.refreshToken,
      error: undefined,
    };
  } catch (err) {
    console.error("Failed to refresh Keycloak access token", err);
    // Surfaced on the session object below so the client can force a fresh
    // login instead of silently retrying with a token that'll never work.
    return { ...token, error: "RefreshAccessTokenError" };
  }
}

export const authOptions: NextAuthOptions = {
  // Without this, NextAuth falls back to rendering its own generic
  // /api/auth/signin page (plain gray background, hexagon Keycloak icon,
  // "Sign in with Keycloak" in English) instead of the branded netka
  // Academy login page at app/login/page.tsx. Any redirect NextAuth issues
  // for an unauthenticated request (and any link to /api/auth/signin) now
  // lands on /login instead. The actual signIn("keycloak", {...}) call on
  // that page is unaffected — this only changes which page is shown.
  pages: {
    signIn: "/login",
  },

  providers: [
    KeycloakProvider({
      clientId: process.env.KEYCLOAK_CLIENT_ID!,
      clientSecret: process.env.KEYCLOAK_CLIENT_SECRET!,
      issuer,
      // KeycloakProvider's own factory (next-auth/providers/keycloak) always
      // sets a default `wellKnown: ${issuer}/.well-known/openid-configuration`
      // internally — simply omitting the key here doesn't remove it, since
      // next-auth merges these options on top of that factory's defaults, and
      // omitted keys just leave the default in place. It must be overridden
      // explicitly with `undefined` so next-auth's OAuth client takes the
      // `else` branch and builds the issuer from the manual endpoints below
      // instead of `Issuer.discover(...)` (core/lib/oauth/client.js) — a
      // single discovery fetch returns ONE hostname:port for every endpoint,
      // which can't simultaneously be right for both the browser-facing
      // authorization redirect (localhost:8081) and the server-to-server
      // token/userinfo/jwks calls (keycloak:8080, only reachable inside the
      // Docker network).
      wellKnown: undefined,
      authorization: { url: `${issuer}/protocol/openid-connect/auth` },
      token: `${internalUrl}/protocol/openid-connect/token`,
      userinfo: `${internalUrl}/protocol/openid-connect/userinfo`,
      jwks_endpoint: `${internalUrl}/protocol/openid-connect/certs`,
    }),
  ],

  callbacks: {
    // Copy the Keycloak access token + realm roles onto the NextAuth JWT,
    // so we can (a) call the NestJS backend with a real bearer token and
    // (b) know the user's role (employee/manager/executive/admin) without
    // a separate API call.
    async jwt({ token, account, profile }) {
      if (account) {
        token.accessToken = account.access_token;
        token.idToken = account.id_token;
        token.refreshToken = account.refresh_token;
        // account.expires_at is a Unix timestamp in SECONDS (next-auth computes
        // it from Keycloak's expires_in at sign-in) — convert to ms once here.
        token.accessTokenExpires = (account.expires_at ?? 0) * 1000;
      }
      if (profile) {
        // realm_access.roles comes from Keycloak's ID token claims
        const roles = (profile as any).realm_access?.roles ?? [];
        token.roles = roles.filter((r: string) =>
          ["employee", "manager", "executive", "admin"].includes(r)
        );
      }

      // Sessions created before the API audience mapper was installed can
      // still contain an unexpired but now-unacceptable access token. Refresh
      // those once immediately so users recover without weakening backend JWT
      // verification or manually deleting browser cookies.
      const expectedAudience = process.env.KEYCLOAK_AUDIENCE?.trim();
      if (expectedAudience && token.accessToken && !accessTokenHasAudience(token.accessToken, expectedAudience)) {
        if (!token.refreshToken) return { ...token, error: "RefreshAccessTokenError" };
        return refreshAccessToken(token);
      }

      // Still valid (30s safety margin so a call doesn't race the expiry
      // boundary) — nothing to refresh.
      if (typeof token.accessTokenExpires === "number" && Date.now() < token.accessTokenExpires - 30_000) {
        return token;
      }
      if (!token.refreshToken) {
        // No refresh token to work with — either Keycloak never issued one,
        // or (more likely in practice) this is a session cookie minted
        // BEFORE refresh support existed here, so it never got a
        // refreshToken/accessTokenExpires field in the first place. Just
        // returning the token unchanged would silently keep replaying a
        // stale accessToken forever (every backend call 401s as "Invalid
        // token" with no way to recover) — force a real re-login instead.
        return { ...token, error: "RefreshAccessTokenError" };
      }
      return refreshAccessToken(token);
    },

    // Expose accessToken + roles + the Keycloak user id on the client-side
    // session object (userId replaces the old CURRENT_USER_ID = "me" placeholders).
    // idToken is also exposed here — needed client-side only to pass as
    // id_token_hint to Keycloak's own end_session_endpoint on logout (see
    // app/api/auth/federated-logout/route.ts); without it, next-auth's
    // signOut() only clears OUR session cookie and leaves Keycloak's own SSO
    // session alive, so a subsequent login silently re-authenticates instead
    // of asking for credentials again.
    async session({ session, token }) {
      (session as any).accessToken = token.accessToken;
      (session as any).idToken = token.idToken;
      (session as any).roles = token.roles ?? [];
      (session as any).userId = token.sub;
      // Set only when refresh genuinely failed (e.g. Keycloak SSO session
      // itself expired) — lets the client force a real re-login instead of
      // looping on a token that will keep failing.
      (session as any).error = token.error;
      return session;
    },
  },

  // 30-minute idle session, matching the Keycloak realm's own
  // ssoSessionIdleTimeout (also set to 1800s) — the two must move together,
  // or "our session expired" and "Keycloak's SSO session expired" drift
  // apart and re-authentication silently succeeds via the still-alive SSO
  // cookie instead of prompting for credentials. This is the SERVER-SIDE
  // backstop only — the real "reset on mouse movement" behavior is enforced
  // client-side by components/IdleSessionGuard.tsx, which signs the user out
  // after 30 real minutes of no mouse/keyboard/touch activity regardless of
  // whether any request happened to hit the server in that window.
  // updateAge refreshes the cookie on activity (at most once/60s) so this
  // backstop doesn't expire mid-use either.
  session: { strategy: "jwt", maxAge: 30 * 60, updateAge: 60 },
};
