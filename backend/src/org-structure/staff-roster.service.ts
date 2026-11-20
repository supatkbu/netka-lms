import { Injectable, Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { KeycloakAdminClient } from "../common/keycloak/keycloak-admin.client";
import { DepartmentService } from "../department/department.service";
import { UserDepartment } from "../department/user-department.entity";
import { TeamMembership } from "../team/team-membership.entity";
import { OrgUnit } from "./org-unit.entity";
import { UserOrgUnit } from "./org-structure.entities";
import { StaffRoster } from "./staff-roster.entity";
import { findNearMatches, matchRoster, resolveDepartment } from "./staff-roster.logic";

export type AutoClaimResult =
  | { status: "claimed"; empId: string }
  | { status: "already-set" }
  | { status: "no-match"; nearMatches: string[] }
  | { status: "ambiguous" }
  | { status: "needs-admin"; empId: string; reason: string }
  | { status: "conflict"; empId: string }
  | { status: "no-user" };

export interface RecentLoginRow {
  userId: string;
  name: string;
  email: string | null;
  firstLoginAt: string;
  role: string | null;
  department: string | null;
  supervisor: string | null;
  rosterEmpId: string | null;
  issues: string[];
}

// Role tiers are exclusive (see KeycloakAdminClient.setUserRealmRole); admin is
// a tier too, so someone already holding any of these keeps what they have.
const TIER_ROLES = ["employee", "manager", "executive", "admin"];

const AUDIT_ACTOR = "system:staff-roster";
const AUDIT_ACTOR_NAME = "ระบบ (รายชื่อพนักงาน)";

// Fills department / org unit / position / supervisor for a person the first
// time they show up with a Keycloak account and no user_department row — the
// same "pending" definition BulkImportService.listPendingSsoUsers uses.
// Deliberately conservative: exact full-name match only, never changes
// never overwrites anything an admin already set. The one role change it makes
// is giving a person with no role tier at all the base `employee` tier (or
// `manager` for a confirmed supervisor in the roster), so everyone who logs in
// shows up in the user lists. executive and admin are never granted here.
@Injectable()
export class StaffRosterService {
  private readonly logger = new Logger(StaffRosterService.name);

  constructor(
    @InjectRepository(StaffRoster) private rosterRepo: Repository<StaffRoster>,
    @InjectRepository(UserDepartment) private userDeptRepo: Repository<UserDepartment>,
    @InjectRepository(UserOrgUnit) private userOrgUnitRepo: Repository<UserOrgUnit>,
    @InjectRepository(OrgUnit) private orgUnitRepo: Repository<OrgUnit>,
    @InjectRepository(TeamMembership) private teamRepo: Repository<TeamMembership>,
    private keycloak: KeycloakAdminClient,
    private departments: DepartmentService
  ) {}

  // Every learner list (view-as picker, user/org admin page) is built from
  // Keycloak users holding a tier role. A person who signed in through SSO has
  // only the built-in default-roles-* mapping, so they were invisible even
  // after this service filled in their department. Give them `employee` — or
  // `manager` when the roster lists them as a confirmed supervisor of someone.
  // Never changes a person who already holds manager/executive/admin, and never
  // grants executive or admin.
  private async ensureBaseTierRole(userId: string, entry: StaffRoster | undefined, roster: StaffRoster[]): Promise<void> {
    const roles = await this.keycloak.getUserRealmRoles(userId);
    if (roles.some((r) => r === "manager" || r === "executive" || r === "admin")) return;
    const isSupervisor =
      !!entry && roster.some((r) => r.supervisorConfirmed && r.supervisorEmpId === entry.empId);
    const target = isSupervisor ? "manager" : "employee";
    if (roles.includes(target)) return;
    await this.keycloak.setUserRealmRole(userId, target, TIER_ROLES);
    this.logger.log(`assigned ${target} role to ${userId}`);
  }

  async autoClaimIfPending(userId: string): Promise<AutoClaimResult> {
    const alreadySet = !!(await this.userDeptRepo.findOneBy({ userId }));

    const user = await this.keycloak.getUser(userId);
    if (!user) return { status: "no-user" };

    const roster = await this.rosterRepo.find();
    const rosterMatch = matchRoster(roster, user.firstName, user.lastName);
    const rosterEntry =
      rosterMatch.kind === "exact" && (!rosterMatch.entry.claimedUserId || rosterMatch.entry.claimedUserId === userId)
        ? rosterMatch.entry
        : undefined;
    await this.ensureBaseTierRole(userId, rosterEntry, roster);

    // Someone an admin already set up keeps their department, org unit and
    // position untouched. We only learn who they are (email + account id) and
    // link supervisors, so their team can still be connected to them.
    if (alreadySet) {
      const known = matchRoster(roster, user.firstName, user.lastName);
      if (known.kind === "exact" && (!known.entry.claimedUserId || known.entry.claimedUserId === userId)) {
        known.entry.email = user.email ?? known.entry.email;
        known.entry.claimedUserId = userId;
        known.entry.claimedAt = known.entry.claimedAt ?? new Date();
        await this.rosterRepo.save(known.entry);
        await this.linkSupervisor(known.entry, roster);
        await this.linkSubordinates(known.entry, roster);
      }
      return { status: "already-set" };
    }

    const match = matchRoster(roster, user.firstName, user.lastName);
    if (match.kind === "ambiguous") return { status: "ambiguous" };
    if (match.kind === "none") {
      return { status: "no-match", nearMatches: findNearMatches(roster, user.firstName, user.lastName).map((r) => r.empId) };
    }

    const entry = match.entry;
    if (entry.claimedUserId && entry.claimedUserId !== userId) return { status: "conflict", empId: entry.empId };

    // Remember who this person is even when we cannot finish the claim, so the
    // roster shows the email and supervisors can still be linked later.
    entry.email = user.email ?? entry.email;
    entry.claimedUserId = userId;
    entry.claimedAt = new Date();
    await this.rosterRepo.save(entry);

    const department = resolveDepartment(entry.department);
    if (!department) {
      return { status: "needs-admin", empId: entry.empId, reason: `ฝ่าย "${entry.department ?? ""}" ไม่ตรงกับฝ่ายในระบบ` };
    }

    await this.departments.setUserDepartment(userId, department, entry.position || undefined, AUDIT_ACTOR, AUDIT_ACTOR_NAME);

    if (entry.orgUnitId && (await this.orgUnitRepo.findOneBy({ orgUnitId: entry.orgUnitId }))) {
      const existing = await this.userOrgUnitRepo.findOneBy({ userId });
      if (!existing) {
        await this.userOrgUnitRepo.save(
          this.userOrgUnitRepo.create({ userId, orgUnitId: entry.orgUnitId, position: entry.position || undefined })
        );
      }
    }

    await this.linkSupervisor(entry, roster);
    await this.linkSubordinates(entry, roster);
    this.logger.log(`staff-roster claimed ${entry.empId} -> ${userId}`);
    return { status: "claimed", empId: entry.empId };
  }

  // A supervisor who has an account but never went through the roster claim
  // (everyone who signed in before this feature existed) has no claimedUserId,
  // which used to mean their team could never be linked. Find the account by
  // exact name instead, and remember it on the roster row.
  private async resolveSupervisorUserId(supervisor: StaffRoster, roster: StaffRoster[]): Promise<string | undefined> {
    if (supervisor.claimedUserId) return supervisor.claimedUserId;
    const users = await this.keycloak.listAllUsers();
    for (const u of users) {
      const m = matchRoster(roster, u.firstName, u.lastName);
      if (m.kind === "exact" && m.entry.empId === supervisor.empId) {
        supervisor.claimedUserId = u.id;
        supervisor.email = supervisor.email ?? u.email ?? undefined;
        supervisor.claimedAt = supervisor.claimedAt ?? new Date();
        await this.rosterRepo.save(supervisor);
        return u.id;
      }
    }
    return undefined;
  }

  // Admin view of who signed in for the first time lately. A Keycloak account is
  // created at a person's first SSO login, so createdTimestamp is the first-login
  // time. Each row says what is still missing so the admin knows who to act on.
  async recentFirstLogins(days = 14): Promise<RecentLoginRow[]> {
    const since = Date.now() - Math.max(1, Math.min(days, 365)) * 24 * 60 * 60 * 1000;
    const users = (await this.keycloak.listAllUsers())
      .filter((u) => (u.createdTimestamp ?? 0) >= since && u.username !== "admin")
      .sort((a, b) => (b.createdTimestamp ?? 0) - (a.createdTimestamp ?? 0));
    const roster = await this.rosterRepo.find();
    const rows: RecentLoginRow[] = [];
    for (const u of users) {
      const [roles, dept, membership] = await Promise.all([
        this.keycloak.getUserRealmRoles(u.id),
        this.userDeptRepo.findOneBy({ userId: u.id }),
        this.teamRepo.findOneBy({ userId: u.id }),
      ]);
      const entry = roster.find((r) => r.claimedUserId === u.id);
      const issues: string[] = [];
      if (!entry) issues.push("ไม่พบชื่อในไฟล์รายชื่อพนักงาน");
      if (!dept) issues.push("ยังไม่มีแผนก");
      if (!membership) issues.push("ยังไม่มีหัวหน้า");
      rows.push({
        userId: u.id,
        name: `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || u.username,
        email: u.email ?? null,
        firstLoginAt: new Date(u.createdTimestamp ?? 0).toISOString(),
        role: ["admin", "executive", "manager", "employee"].find((r) => roles.includes(r)) ?? null,
        department: dept?.department ?? null,
        supervisor: membership?.managerDisplayName ?? null,
        rosterEmpId: entry?.empId ?? null,
        issues,
      });
    }
    return rows;
  }

  private async upsertMembership(person: StaffRoster, supervisor: StaffRoster, roster: StaffRoster[]): Promise<void> {
    if (!person.claimedUserId) return;
    if (person.empId === supervisor.empId) return;
    // One manager per person; an existing row was set by an admin — keep it.
    if (await this.teamRepo.findOneBy({ userId: person.claimedUserId })) return;
    const managerId = await this.resolveSupervisorUserId(supervisor, roster);
    if (!managerId) return;
    await this.teamRepo.save(
      this.teamRepo.create({
        userId: person.claimedUserId,
        userDisplayName: person.nameEn,
        managerId,
        managerDisplayName: supervisor.nameEn,
        position: person.position || undefined,
      })
    );
  }

  private async linkSupervisor(entry: StaffRoster, roster: StaffRoster[]): Promise<void> {
    if (!entry.supervisorConfirmed || !entry.supervisorEmpId) return;
    const supervisor = roster.find((r) => r.empId === entry.supervisorEmpId);
    if (supervisor) await this.upsertMembership(entry, supervisor, roster);
  }

  // The supervisor may log in after their team did: link everyone already
  // claimed who reports to this person.
  private async linkSubordinates(entry: StaffRoster, roster: StaffRoster[]): Promise<void> {
    for (const person of roster) {
      if (person.supervisorEmpId === entry.empId && person.supervisorConfirmed && person.claimedUserId) {
        await this.upsertMembership(person, entry, roster);
      }
    }
  }
}
