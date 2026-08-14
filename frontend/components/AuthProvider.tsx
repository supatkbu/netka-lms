"use client";

import { SessionProvider } from "next-auth/react";

// Wraps the app so useSession() works in any client component.
// NextAuth needs this context provider at the root.
export function AuthProvider({ children }: { children: React.ReactNode }) {
  return <SessionProvider>{children}</SessionProvider>;
}
