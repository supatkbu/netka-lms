export type Role = "admin" | "executive" | "manager" | "employee";

const PRIORITY: Role[] = ["admin", "executive", "manager", "employee"];

// A user may hold multiple Keycloak realm roles; the nav/view shown is the
// highest-priority one they have. Falls back to "employee" if none are
// assigned yet (e.g. before the Keycloak realm/client are fully set up).
export function getPrimaryRole(roles?: string[]): Role {
  const held = new Set(roles ?? []);
  return PRIORITY.find((r) => held.has(r)) ?? "employee";
}
