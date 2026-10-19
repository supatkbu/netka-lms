// app/api/auth/federated-logout/route.ts
//
// next-auth's own signOut() only clears THIS app's session cookie — it never
// touches Keycloak's own SSO session, so a user who "logs out" and then hits
// "เข้าสู่ระบบผ่าน SSO องค์กร" again gets silently re-authenticated (no
// credential prompt) as long as Keycloak's SSO cookie is still alive. This
// route reads the still-valid JWT (via getToken, straight off the request
// cookie — must run BEFORE the cookie is cleared) to get idToken, then
// redirects the browser to Keycloak's own end_session_endpoint
// (id_token_hint required so Keycloak knows which SSO session to kill),
// and clears our own session cookie in the same response.
import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { authCookiesToClear } from "@/lib/auth-cookies";

export async function GET(req: NextRequest) {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  const issuer = process.env.KEYCLOAK_ISSUER!;
  const postLogoutRedirectUri = new URL("/login", process.env.NEXTAUTH_URL!).toString();

  const logoutUrl = new URL(`${issuer}/protocol/openid-connect/logout`);
  // Keycloak requires the client identity when id_token_hint is unavailable
  // (for example after an expired or partially cleared app session). Sending
  // it every time keeps logout deterministic and preserves the redirect back
  // to the LMS login page in both cases.
  logoutUrl.searchParams.set("client_id", process.env.KEYCLOAK_CLIENT_ID!);
  if (token?.idToken) {
    logoutUrl.searchParams.set("id_token_hint", token.idToken as string);
  }
  logoutUrl.searchParams.set("post_logout_redirect_uri", postLogoutRedirectUri);

  const response = NextResponse.redirect(logoutUrl.toString());
  // Clear every next-auth cookie actually present on the request, not a
  // fixed name list — this session's JWT holds both accessToken AND
  // idToken (two full Keycloak tokens), which pushes it past the ~4KB
  // single-cookie limit, so next-auth silently CHUNKS it into
  // "next-auth.session-token.0", ".1", etc. A fixed
  // "next-auth.session-token" clear is a no-op against those chunked
  // names — the session survives "logout" entirely. (This stack runs over
  // http/localhost, so there's no "__Secure-" prefix variant to also handle.)
  // Production runs over https, where next-auth uses the "__Secure-"/"__Host-"
  // prefixed names — see lib/auth-cookies.ts.
  for (const { name, secure } of authCookiesToClear(req.cookies.getAll().map((c) => c.name))) {
    response.cookies.set(name, "", { maxAge: 0, path: "/", ...(secure ? { secure: true } : {}) });
  }
  return response;
}
