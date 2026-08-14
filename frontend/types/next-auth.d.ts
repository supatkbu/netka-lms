import "next-auth";

// Matches what lib/auth.ts's session callback actually attaches (accessToken
// + roles + userId are custom, not part of next-auth's built-in Session type).
declare module "next-auth" {
  interface Session {
    accessToken?: string;
    idToken?: string;
    roles?: string[];
    userId?: string;
  }
}
