// Single source of truth for the Department taxonomy — replaced wholesale
// with the org chart's 10 top-level department boxes (Marketing, Solution,
// Sales&Business, Project Delivery, Research & Development, Professional
// Service, Accounting, Finance & Budgeting, Governance, Sustainability),
// per the org chart image supplied directly by the user. Previously 19
// values (7 original + 11 CCO/CTO/CFO/CGO-branch additions); the flatter,
// authoritative 10-department chart replaces that list entirely rather than
// extending it — values with no home in the new chart (Presales, Engineer,
// Support, Dev, Management, Executive, HR, DPO, StrategyRisk, ITSupport) are
// gone, not renamed. All 3 dependent Postgres enum columns (user_department,
// mandatory_course_rule, product_training_requirements) had their rows
// cleared first so TypeORM's synchronize can recreate the enum type cleanly
// with no incompatible leftover values to migrate.
// "IT Support" re-added 2026-09-30 at the user's request (appended last —
// Postgres enum ADD VALUE only appends; see migration 2026093001).
export const DEPARTMENTS = [
  "Marketing",
  "Solution",
  "Sales&Business",
  "Project Delivery",
  "Research & Development",
  "Professional Service",
  "Accounting",
  "Finance & Budgeting",
  "Governance",
  "Sustainability",
  "IT Support",
] as const;

export type Department = (typeof DEPARTMENTS)[number];
