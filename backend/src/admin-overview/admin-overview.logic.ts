import { countProgramCourses } from "../programs/program-course-counts";
import { isSlaSettled } from "../discussion/topic-status";

// Pure checks behind GET /admin/overview (redesign spec §6). Everything here is
// read-only and takes plain data, so it is unit-tested without a database.

export interface OverviewUser {
  id: string;
  username?: string;
  name: string;
  email?: string;
}

const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

export interface DuplicateUserGroup {
  name: string;
  count: number;
  userIds: string[];
}

/** Same display name on more than one account. */
export function findDuplicateUsers(users: OverviewUser[]): DuplicateUserGroup[] {
  const groups = new Map<string, OverviewUser[]>();
  for (const u of users) {
    const key = norm(u.name);
    if (!key) continue;
    groups.set(key, [...(groups.get(key) ?? []), u]);
  }
  return [...groups.values()]
    .filter((g) => g.length > 1)
    .map((g) => ({ name: g[0].name, count: g.length, userIds: g.map((u) => u.id) }));
}

const TEST_PATTERN = /test|smoke|dummy/i;

/** Accounts that look like test/smoke accounts but are not in the analytics exclusion list yet. */
export function findUnflaggedTestAccounts(users: OverviewUser[], excludedIds: ReadonlySet<string>): { userId: string; name: string }[] {
  return users
    .filter((u) => !excludedIds.has(u.id) && TEST_PATTERN.test(`${u.name} ${u.username ?? ""} ${u.email ?? ""}`))
    .map((u) => ({ userId: u.id, name: u.name }));
}

/** Programs whose id matches no course tag (case-insensitive, same rule as the program page). */
export function findProgramsWithoutCourses(
  programs: { programId: string; name: string }[],
  courses: { tag?: string | null; status?: string | null }[],
): { programId: string; name: string }[] {
  const counts = countProgramCourses(programs.map((p) => p.programId), courses);
  return programs.filter((p) => (counts.get(p.programId)?.total ?? 0) === 0).map((p) => ({ programId: p.programId, name: p.name }));
}

const COURSE_CODE = /\b[A-Za-z]{2,}\d{2,4}\b/g;

/** Tracks whose name/objectives cite a course code that no course has. */
export function findTracksWithMissingCodes(
  tracks: { trackId: string; name: string; objectives?: string | null }[],
  courseCodes: Iterable<string>,
): { trackId: string; name: string; missingCodes: string[] }[] {
  const known = new Set([...courseCodes].map((c) => c.toUpperCase()));
  const out: { trackId: string; name: string; missingCodes: string[] }[] = [];
  for (const t of tracks) {
    const cited = new Set((`${t.name} ${t.objectives ?? ""}`.match(COURSE_CODE) ?? []).map((c) => c.toUpperCase()));
    const missing = [...cited].filter((c) => !known.has(c));
    if (missing.length > 0) out.push({ trackId: t.trackId, name: t.name, missingCodes: missing });
  }
  return out;
}

export function findEmployeesWithoutManager(employees: OverviewUser[], memberIds: ReadonlySet<string>): OverviewUser[] {
  return employees.filter((e) => !memberIds.has(e.id));
}

export function findUsersWithoutCourses(employees: OverviewUser[], enrolledUserIds: ReadonlySet<string>): OverviewUser[] {
  return employees.filter((e) => !enrolledUserIds.has(e.id));
}

/** People (not enrolments) with a mandatory course past its due date. Same rule as the executive dashboard. */
export function countOverduePeople(
  enrollments: { userId: string; type: string; status: string; dueDate?: string | Date | null }[],
  excludedIds: ReadonlySet<string>,
  today: string,
): number {
  const people = new Set<string>();
  for (const e of enrollments) {
    if (e.type !== "assigned" || e.status === "passed" || e.status === "withdrawn" || !e.dueDate) continue;
    const due = typeof e.dueDate === "string" ? e.dueDate.slice(0, 10) : e.dueDate.toISOString().slice(0, 10);
    if (due < today && !excludedIds.has(e.userId)) people.add(e.userId);
  }
  return people.size;
}

// Same threshold as the team discussion insights (discussion-moderation.service.ts).
export const SLA_HOURS = 16;

export function countTopicsOverSla(
  topics: { status: string; replyCount: number; createdAt: Date | string }[],
  now: Date,
): number {
  return topics.filter((t) => {
    if (t.status === "draft") return false;
    const hours = (now.getTime() - new Date(t.createdAt).getTime()) / 3_600_000;
    return !isSlaSettled(t) && hours > SLA_HOURS;
  }).length;
}

export const PIPELINE_STATUSES = ["draft", "review", "needs_revision", "ready", "published"] as const;
export type PipelineStatus = (typeof PIPELINE_STATUSES)[number];

export function pipelineCounts(courses: { status?: string | null }[]): Record<PipelineStatus, number> {
  const out = Object.fromEntries(PIPELINE_STATUSES.map((s) => [s, 0])) as Record<PipelineStatus, number>;
  for (const c of courses) if (c.status && c.status in out) out[c.status as PipelineStatus] += 1;
  return out;
}

export interface AdminOverview {
  generatedAt: string;
  queue: {
    overduePeople: number;
    topicsOverSla: number;
    usersWithoutCourses: number;
    draftCourses: number;
    pendingEnrollmentRequests: number;
    practicalToReview: number;
    pendingPdpaRequests: number;
  };
  health: {
    duplicateUsers: DuplicateUserGroup[];
    unflaggedTestAccounts: { userId: string; name: string }[];
    programsWithoutCourses: { programId: string; name: string }[];
    tracksWithMissingCodes: { trackId: string; name: string; missingCodes: string[] }[];
    employeesWithoutManager: { userId: string; name: string }[];
  };
  pipeline: Record<PipelineStatus, number>;
}
