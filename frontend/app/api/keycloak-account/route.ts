import { NextResponse } from "next/server";

// Runtime (not build-time) Keycloak Account Console URL. NEXT_PUBLIC_* values
// are baked into the bundle at build time and ended up as localhost:8081 in
// production; KEYCLOAK_ISSUER is read at runtime and is the same issuer the
// login flow already uses successfully.
export const dynamic = "force-dynamic";

export function GET() {
  const issuer = (process.env.KEYCLOAK_ISSUER || process.env.NEXT_PUBLIC_KEYCLOAK_ISSUER || "").replace(/\/+$/, "");
  return NextResponse.json({ accountConsoleUrl: issuer ? `${issuer}/account` : null });
}
