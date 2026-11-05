// Accounts intentionally excluded from every learning-analytics rollup
// (executive dashboard, manager dashboard) by explicit user request
// (2026-09-18) — not deleted, not role-changed, just kept out of every
// KPI/completion-rate/roster computation these summaries produce. Applied
// by filtering the source arrays at the top of each summary method
// (dashboard.module.ts's getExecutiveSummary, team.service.ts's
// getTeamDashboard/listTeam) so no individual aggregate can forget it.
//
// Add a comment for every entry explaining who it is and why — never grow
// this silently, and never add a real employee here without the user
// explicitly confirming they understand it hides real data from oversight
// (see the 2026-09-18 conversation this was added in: one entry here,
// สุพัฒน์ แตงอ่อน, was independently verified as a real employee before
// being added — the user confirmed the exclusion anyway with that known).
export const EXCLUDED_ANALYTICS_USER_IDS = new Set<string>([
  "28cde71b-c2d6-417a-a91f-014b1b6b695d", // "admin Test" — Keycloak QA/test account, not a real employee
  "14ca8ec8-ec4a-4f72-8af2-8691794368c2", // สุพัฒน์ แตงอ่อน — real employee, excluded from analytics displays by explicit user request
  "66f8bf9a-4c6b-4978-a6fe-a1fb86ac5a21", // "SSO SmokeTest" (sso-smoke-test@netka.internal) — SSO smoke-test admin account, not a real employee; user asked to remove it from reports on 2026-10-19
]);
