// Single source of truth for "never render a raw UUID as someone's name".
// This app has no local users table (identity is 100% Keycloak's — see
// AGENTS.md) so every employee/manager name shown here is a denormalized
// snapshot field (TeamMembership.userDisplayName, Enrollment.userDisplayName,
// etc.) that can legitimately be missing. The bug this guards against: the
// Manager Team Dashboard's team search box, individual-progress table, and
// Feedback/Development Plan employee dropdown (plus "พนักงานในทีม" and
// "แผนพัฒนา", which read the same team.getDashboard() members list) all used
// to render `member.userDisplayName ?? member.userId` — and userId IS the
// raw Keycloak UUID, so a blank/未-backfilled name silently showed up as a
// UUID string instead of a human name (see team.service.ts's
// withDeptPosition, which now backfills the real cause: a blank stored
// name). Use safeDisplayName() everywhere a name is rendered instead of
// hand-rolling `?? someId`.
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuidLike(value: string | undefined | null): boolean {
  if (!value) return false;
  return UUID_PATTERN.test(value.trim());
}

// Real name if we have one; otherwise an honest "ไม่ทราบชื่อ" — never the
// raw id, even if a caller mistakenly passes one in as `name`.
export function safeDisplayName(name: string | undefined | null): string {
  const trimmed = name?.trim();
  if (trimmed && !isUuidLike(trimmed)) return trimmed;
  return "ไม่ทราบชื่อ";
}
