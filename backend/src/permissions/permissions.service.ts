import { Injectable, Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { UserPermissionOverride } from "./user-permission-override.entity";
import { RoleTier, RoleTierDefinition } from "../org-structure/role-tier.entity";
import { KeycloakAdminClient, displayName } from "../common/keycloak/keycloak-admin.client";
import { AuditService } from "../audit/audit.service";
import { PresenceService } from "../presence/presence.service";

const TIERS: RoleTier[] = ["employee", "manager", "executive", "admin"];

export interface EffectivePermissions {
  userId: string;
  roleTier: RoleTier;
  basePermissions: string[];
  overrides: { permissionKey: string; granted: boolean; setByAdminDisplayName?: string; createdAt: Date }[];
  effectivePermissions: string[];
}

@Injectable()
export class PermissionsService {
  constructor(
    @InjectRepository(UserPermissionOverride) private repo: Repository<UserPermissionOverride>,
    @InjectRepository(RoleTierDefinition) private roleTierRepo: Repository<RoleTierDefinition>,
    private keycloakAdmin: KeycloakAdminClient,
    private audit: AuditService,
    private presence: PresenceService
  ) {}

  // Admin picker — every real Keycloak user tagged with their real realm
  // role, so the picker reflects who can actually be granted/revoked
  // something (not a locally-invented user list). `online` comes from the
  // Postgres heartbeat table (see presence module), not Keycloak, since
  // Keycloak has no concept of "currently has the app open".
  //
  // One row per person. A Keycloak account can carry more than one tier role
  // (e.g. admin + employee); listing per role showed such a person twice, which
  // read as a duplicate account. `roleTier` is the highest tier held (TIERS is
  // ordered low -> high) and `roles` keeps every tier so nothing is hidden.
  async listUsersWithRoles(): Promise<
    { userId: string; userDisplayName: string; roleTier: RoleTier; roles: RoleTier[]; enabled: boolean; online: boolean }[]
  > {
    const [perTier, onlineUserIds] = await Promise.all([
      Promise.all(TIERS.map((tier) => this.keycloakAdmin.listUsersWithRole(tier))),
      this.presence.listOnlineUserIds(),
    ]);
    const byUser = new Map<string, { userId: string; userDisplayName: string; roleTier: RoleTier; roles: RoleTier[]; enabled: boolean; online: boolean }>();
    perTier.forEach((users, i) => {
      for (const u of users) {
        const existing = byUser.get(u.id);
        if (existing) {
          existing.roles.push(TIERS[i]);
          existing.roleTier = TIERS[i];
          continue;
        }
        // Keycloak keeps role-mappings intact for a disabled user (this is
        // deliberate here, not a fallback) — a deactivated employee must
        // still show up in this list so an admin can find and reactivate
        // them; `enabled` just flags which ones can currently log in.
        byUser.set(u.id, {
          userId: u.id,
          userDisplayName: displayName(u),
          roleTier: TIERS[i],
          roles: [TIERS[i]],
          enabled: u.enabled ?? true,
          online: onlineUserIds.has(u.id),
        });
      }
    });
    return [...byUser.values()];
  }

  async getEffectivePermissions(userId: string, roleTier: RoleTier): Promise<EffectivePermissions> {
    const [tierDef, overrideRows] = await Promise.all([
      this.roleTierRepo.findOneBy({ roleTier }),
      this.repo.find({ where: { userId } }),
    ]);
    const basePermissions = tierDef?.permissions ?? [];
    const overrideMap = new Map(overrideRows.map((o) => [o.permissionKey, o]));

    const effective = new Set(basePermissions);
    for (const o of overrideRows) {
      if (o.granted) effective.add(o.permissionKey);
      else effective.delete(o.permissionKey);
    }

    return {
      userId,
      roleTier,
      basePermissions,
      overrides: overrideRows.map((o) => ({
        permissionKey: o.permissionKey,
        granted: o.granted,
        setByAdminDisplayName: o.setByAdminDisplayName,
        createdAt: o.createdAt,
      })),
      effectivePermissions: Array.from(effective),
    };
  }

  async setOverride(
    userId: string,
    userDisplayName: string | undefined,
    permissionKey: string,
    granted: boolean,
    setByAdminId: string,
    setByAdminDisplayName: string | undefined
  ): Promise<void> {
    const existing = await this.repo.findOneBy({ userId, permissionKey });
    if (existing) {
      await this.repo.update(existing.id, { granted, setByAdminId, setByAdminDisplayName });
    } else {
      await this.repo.save(this.repo.create({ userId, userDisplayName, permissionKey, granted, setByAdminId, setByAdminDisplayName }));
    }
  }

  async removeOverride(userId: string, permissionKey: string): Promise<void> {
    await this.repo.delete({ userId, permissionKey });
  }

  // The one role tier this user actually holds in Keycloak (real
  // role-mappings, not a locally-invented field) — undefined if somehow
  // none of the 4 tiers are assigned.
  async getUserRoleTier(userId: string): Promise<RoleTier | undefined> {
    const roles = await this.keycloakAdmin.getUserRealmRoles(userId);
    return TIERS.find((t) => roles.includes(t));
  }

  // The role tier this user held before the very first admin change, taken
  // from the oldest "role" row of the org audit trail (its oldValue). Drives the
  // "restore original role" button. undefined = never changed, or the first
  // change had no previous tier recorded.
  async getOriginalRoleTier(userId: string): Promise<RoleTier | undefined> {
    const rows = await this.audit.listForUser(userId);
    const roleRows = rows.filter((r) => r.field === "role");
    const oldest = roleRows[roleRows.length - 1];
    const value = oldest?.oldValue;
    return TIERS.find((t) => t === value);
  }

  // Reassigns which of the 4 role tiers this user holds — a real Keycloak
  // role-mapping change (see KeycloakAdminClient.setUserRealmRole), not a
  // cosmetic label. Every use of this is a genuine access-level change, so
  // it's always audit-logged, same as department/position/manager edits.
  async setUserRoleTier(
    userId: string,
    newRoleTier: RoleTier,
    changedBy: string,
    changedByDisplayName?: string,
    targetUserDisplayName?: string
  ): Promise<void> {
    const oldRoleTier = await this.getUserRoleTier(userId);
    await this.keycloakAdmin.setUserRealmRole(userId, newRoleTier, TIERS);
    await this.audit.record({
      targetUserId: userId,
      targetUserDisplayName,
      field: "role",
      oldValue: oldRoleTier,
      newValue: newRoleTier,
      changedBy,
      changedByDisplayName,
    });
  }

  // Admin password reset. Who/whom is logged (never the password) because the
  // org audit table's `field` is a DB enum and has no "password" value.
  async resetUserPassword(userId: string, resetBy: string): Promise<{ temporaryPassword: string }> {
    const result = await this.keycloakAdmin.resetPassword(userId);
    new Logger(PermissionsService.name).warn(`password reset: target=${userId} by=${resetBy}`);
    return result;
  }

  // Real enforcement check — called by PermissionGuard on any route
  // decorated with @Permission(key). No Keycloak round-trip on the hot
  // path: roleTier comes from the JWT's own roles claim (see the guard),
  // only the override lookup hits the DB.
  async hasPermission(userId: string, roleTier: RoleTier | undefined, permissionKey: string): Promise<boolean> {
    const override = await this.repo.findOneBy({ userId, permissionKey });
    if (override) return override.granted;
    if (!roleTier) return false;
    const tierDef = await this.roleTierRepo.findOneBy({ roleTier });
    return tierDef?.permissions.includes(permissionKey) ?? false;
  }
}
