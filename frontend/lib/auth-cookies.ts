// Which cookies the federated-logout route must delete.
//
// next-auth names its cookies differently by scheme: over http (localhost)
// "next-auth.session-token", over https (production, NEXTAUTH_URL=https://…)
// "__Secure-next-auth.session-token" and "__Host-next-auth.csrf-token". The
// session JWT is large and is split into ".0", ".1"… chunks. Deleting only the
// plain "next-auth." names left the production session cookie in place, so
// after "logout" the user was still signed in. A __Secure-/__Host- cookie can
// only be overwritten by a Set-Cookie that is itself Secure, hence `secure`.

export type CookieToClear = { name: string; secure: boolean };

export function authCookiesToClear(names: string[]): CookieToClear[] {
  const result: CookieToClear[] = [];
  for (const name of names) {
    if (name.startsWith("next-auth.")) result.push({ name, secure: false });
    else if (name.startsWith("__Secure-next-auth.") || name.startsWith("__Host-next-auth.")) result.push({ name, secure: true });
  }
  return result;
}
