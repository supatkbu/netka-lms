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

const AUDIT_ACTOR = "system:staff-roster";
const AUDIT_ACTOR_NAME = "ระบบ (รายชื่อพนักงาน)";

// Fills department / org unit / position / supervisor for a person the first
// time they show up with a Keycloak account and no user_department row — the
// same "pending" definition BulkImportService.listPendingSsoUsers uses.
// Deliberately conservative: exact full-name match only, never changes
// roles, never overwrites anything an admin already set.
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

  async autoClaimIfPending(userId: string): Promise<AutoClaimResult> {
    const alreadySet = !!(await this.userDeptRepo.findOneBy({ userId }));

    const user = await this.keycloak.getUser(userId);
    if (!user) return { status: "no-user" };

    const roster = await this.rosterRepo.find();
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

  private async upsertMembership(person: StaffRoster, supervisor: StaffRoster): Promise<void> {
    if (!person.claimedUserId || !supervisor.claimedUserId) return;
    if (person.empId === supervisor.empId) return;
    // One manager per person; an existing row was set by an admin — keep it.
    if (await this.teamRepo.findOneBy({ userId: person.claimedUserId })) return;
    await this.teamRepo.save(
      this.teamRepo.create({
        userId: person.claimedUserId,
        userDisplayName: person.nameEn,
        managerId: supervisor.claimedUserId,
        managerDisplayName: supervisor.nameEn,
        position: person.position || undefined,
      })
    );
  }

  private async linkSupervisor(entry: StaffRoster, roster: StaffRoster[]): Promise<void> {
    if (!entry.supervisorConfirmed || !entry.supervisorEmpId) return;
    const supervisor = roster.find((r) => r.empId === entry.supervisorEmpId);
    if (supervisor) await this.upsertMembership(entry, supervisor);
  }

  // The supervisor may log in after their team did: link everyone already
  // claimed who reports to this person.
  private async linkSubordinates(entry: StaffRoster, roster: StaffRoster[]): Promise<void> {
    for (const person of roster) {
      if (person.supervisorEmpId === entry.empId && person.supervisorConfirmed && person.claimedUserId) {
        await this.upsertMembership(person, entry);
      }
    }
  }
}
