// app/api/auth/[...nextauth]/route.ts
//
// This is what makes "เข้าสู่ระบบผ่าน SSO องค์กร" on the login page actually work.
// NextAuth handles the OAuth2/OIDC dance with Keycloak: redirect to Keycloak's
// login page, get the code back, exchange it for tokens, and keep a session.
// See lib/auth.ts for the actual NextAuth configuration.

import NextAuth from "next-auth";
import { authOptions } from "@/lib/auth";

const handler = NextAuth(authOptions);
export { handler as GET, handler as POST };
