import type { Department } from "../department/departments";

// Pure helpers for the staff roster auto-claim (see staff-roster.service.ts).
// Kept free of Nest/TypeORM so the matching rules can be unit-tested directly.

// English titles need a following space; Thai titles are written directly
// against the first name ("นายสุคณินท์"), so they are matched as a prefix.
const TITLE_RE = /^(?:(?:mr|mrs|ms|miss)\.?\s+|(?:นางสาว|น\.ส\.|นาง|นาย)\s*)/i;

export function stripTitle(name: string): string {
  return name.trim().replace(TITLE_RE, "");
}

// Letters only (Latin + Thai), lower-cased: "Taeng-on" and "taengon" compare
// equal, titles and punctuation never decide a match.
export function normalizePersonName(name?: string | null): string {
  return stripTitle(name ?? "")
    .toLowerCase()
    .replace(/[^a-z฀-๿]/g, "");
}

export type RosterMatch<T> =
  | { kind: "exact"; entry: T }
  | { kind: "ambiguous"; entries: T[] }
  | { kind: "none" };

// Exact normalized full-name match only. Keycloak (Microsoft SSO) may deliver
// first/last in either order for some accounts, so both orders are tried.
// A spelling that merely looks similar is NOT a match — see findNearMatches.
export function matchRoster<T extends { nameEn: string; nameTh?: string | null }>(
  roster: T[],
  firstName?: string | null,
  lastName?: string | null
): RosterMatch<T> {
  const first = normalizePersonName(firstName);
  const last = normalizePersonName(lastName);
  if (!first || !last) return { kind: "none" };
  const keys = new Set([first + last, last + first]);
  // Accounts can carry a Thai or an English name; the roster holds both, and
  // the Thai title (นาย/นาง/นางสาว) is stripped by normalizePersonName.
  const hits = roster.filter(
    (r) => keys.has(normalizePersonName(r.nameEn)) || (!!r.nameTh && keys.has(normalizePersonName(r.nameTh)))
  );
  if (hits.length === 1) return { kind: "exact", entry: hits[0] };
  if (hits.length > 1) return { kind: "ambiguous", entries: hits };
  return { kind: "none" };
}

function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

// For admin review only (never auto-applied): same full name within 2 edits,
// e.g. "Thongpanung" vs "Thongphanung".
export function findNearMatches<T extends { nameEn: string }>(
  roster: T[],
  firstName?: string | null,
  lastName?: string | null
): T[] {
  const target = normalizePersonName(firstName) + normalizePersonName(lastName);
  if (!target) return [];
  return roster.filter((r) => {
    const key = normalizePersonName(r.nameEn);
    return key !== target && Math.abs(key.length - target.length) <= 2 && editDistance(key, target) <= 2;
  });
}

// Roster "ฝ่าย (Department)" -> the app's Department enum (department/departments.ts).
// "-" (CEO, IT Support) and anything unknown map to undefined: those people are
// left for an admin instead of being guessed into a department.
const DEPARTMENT_MAP: Record<string, Department> = {
  "marketing": "Marketing",
  "solution": "Solution",
  "sales & business development": "Sales&Business",
  "sales&business": "Sales&Business",
  "project delivery": "Project Delivery",
  "research & development": "Research & Development",
  "professional service": "Professional Service",
  "professional services": "Professional Service",
  "accounting": "Accounting",
  "finance": "Finance & Budgeting",
  "finance & budgeting": "Finance & Budgeting",
  "governance": "Governance",
  "sustainability": "Sustainability",
};

export function resolveDepartment(department?: string | null): Department | undefined {
  return DEPARTMENT_MAP[(department ?? "").trim().toLowerCase()];
}

// Roster section -> org_units.orgUnitId (team level). Falls back to the
// department-level unit when the section is "-" or has no team of its own.
const SECTION_UNIT: Record<string, string> = {
  "project delivery": "project-delivery-team",
  "project manager": "project-delivery-team",
  "aiops, esg & grc": "aiops-esg-grc",
  "itsm & data privacy": "itsm-data-privacy",
  "software quality": "software-quality",
  "ux/ui": "uxui",
  "support": "support-team",
  "opstech, aitech": "opstech-aitech",
  "regtech, esgtech": "regtech-esgtech",
  "business analyst": "business-analyst",
  "creative": "creative",
  "product marketing": "product-marketing",
  "acquisition": "acquisition",
  "corporate service": "corporate-service",
  "talent acquisition": "talent-acquisition",
  "human resource management": "hrm",
  "learning & development": "learning-development",
  "dpo": "dpo",
  "compliance": "compliance",
  "it support": "it-support",
};

const DEPARTMENT_UNIT: Record<string, string> = {
  "marketing": "marketing",
  "solution": "solution",
  "sales & business development": "sales-bd",
  "project delivery": "project-delivery",
  "research & development": "rnd",
  "professional service": "professional-service",
  "professional services": "professional-service",
  "accounting": "accounting",
  "finance": "finance-budgeting",
  "governance": "governance",
  "sustainability": "sustainability",
};

export function resolveOrgUnitId(department?: string | null, section?: string | null): string | undefined {
  const sec = SECTION_UNIT[(section ?? "").trim().toLowerCase()];
  if (sec) return sec;
  return DEPARTMENT_UNIT[(department ?? "").trim().toLowerCase()];
}
