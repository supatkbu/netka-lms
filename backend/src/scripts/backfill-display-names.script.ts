import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule, getRepositoryToken } from "@nestjs/typeorm";
import { Repository } from "typeorm";

import { getReportingDatabaseConfig, isTypeOrmSynchronizeEnabled } from "../migrations/environment";
import { TeamMembership } from "../team/team-membership.entity";
import { Enrollment } from "../enrollments/enrollment.entity";
import { KeycloakAdminModule } from "../common/keycloak/keycloak-admin.module";
import { KeycloakAdminClient, displayName } from "../common/keycloak/keycloak-admin.client";

// One-off reconciliation script (2026-08-28), NOT a TypeORM migration — same
// reasoning/convention as backfill-certificate-approvals.script.ts: this
// needs the real KeycloakAdminClient (DI), which a migrations/ QueryRunner
// file has no way to reach.
//
// Root cause being backfilled: TeamService.withDeptPosition() (2026-08-25)
// already enriches userDisplayName/managerDisplayName from Keycloak at
// *read* time for the app's own API responses, but that fix was deliberately
// read-time-only, not a data migration — team_membership/enrollments rows
// with a blank display name stay blank in the DB forever. Every consumer
// that reads these tables directly instead of through TeamService's
// enrichment inherits the gap. lms-line-notifier/config.yaml's streams do
// exactly that (`COALESCE(tm."userDisplayName", qa."userId")`), which is why
// LINE messages were arriving with a raw UUID instead of an employee name —
// reported live 2026-08-28. Backfilling the columns fixes it for every
// consumer at once (this notifier, and any future one), not just the app's
// own API.
//
// Idempotent: only ever touches rows where the target column is NULL/blank,
// so re-running it is a no-op for anything already resolved. Kept in the
// repo afterward as an audit trail, same convention as the certificate
// approvals backfill.
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      useFactory: () => ({
        type: "postgres" as const,
        ...getReportingDatabaseConfig(),
        autoLoadEntities: true,
        synchronize: isTypeOrmSynchronizeEnabled(),
        migrationsRun: false,
      }),
    }),
    TypeOrmModule.forFeature([TeamMembership, Enrollment]),
    KeycloakAdminModule,
  ],
})
class BackfillScriptModule {}

async function main() {
  const app = await NestFactory.createApplicationContext(BackfillScriptModule, { logger: ["error", "warn", "log"] });

  try {
    const teamRepo = app.get<Repository<TeamMembership>>(getRepositoryToken(TeamMembership));
    const enrollmentRepo = app.get<Repository<Enrollment>>(getRepositoryToken(Enrollment));
    const keycloakAdmin = app.get(KeycloakAdminClient);

    const kcUsers = await keycloakAdmin.listAllUsers();
    const kcUserById = new Map(kcUsers.map((u) => [u.id, u]));
    console.log(`[backfill] ${kcUsers.length} Keycloak user(s) loaded.`);

    // ---- team_membership: userId, managerId, mentorId can each resolve ---
    const memberships = await teamRepo.find();
    let teamUpdated = 0;
    for (const m of memberships) {
      let changed = false;
      if (!m.userDisplayName) {
        const kc = kcUserById.get(m.userId);
        if (kc) {
          m.userDisplayName = displayName(kc);
          changed = true;
        }
      }
      if (!m.managerDisplayName && m.managerId) {
        const kc = kcUserById.get(m.managerId);
        if (kc) {
          m.managerDisplayName = displayName(kc);
          changed = true;
        }
      }
      if (!m.mentorDisplayName && m.mentorId) {
        const kc = kcUserById.get(m.mentorId);
        if (kc) {
          m.mentorDisplayName = displayName(kc);
          changed = true;
        }
      }
      if (changed) {
        await teamRepo.save(m);
        teamUpdated += 1;
      }
    }
    console.log(`[backfill] team_membership: ${teamUpdated}/${memberships.length} row(s) updated.`);

    // ---- enrollments: userId, assignedBy can each resolve ----------------
    const enrollments = await enrollmentRepo.find();
    let enrollUpdated = 0;
    for (const e of enrollments) {
      let changed = false;
      if (!e.userDisplayName) {
        const kc = kcUserById.get(e.userId);
        if (kc) {
          e.userDisplayName = displayName(kc);
          changed = true;
        }
      }
      if (!e.assignedByDisplayName && e.assignedBy) {
        const kc = kcUserById.get(e.assignedBy);
        if (kc) {
          e.assignedByDisplayName = displayName(kc);
          changed = true;
        }
      }
      if (changed) {
        await enrollmentRepo.save(e);
        enrollUpdated += 1;
      }
    }
    console.log(`[backfill] enrollments: ${enrollUpdated}/${enrollments.length} row(s) updated.`);

    const stillBlank = memberships.filter((m) => !m.userDisplayName).length;
    if (stillBlank > 0) {
      console.log(
        `[backfill] NOTE: ${stillBlank} team_membership row(s) still have no userDisplayName — userId doesn't match any current Keycloak user (deleted/offboarded account?). These still fall back to raw userId anywhere that reads this column directly.`
      );
    }
  } finally {
    await app.close();
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("[backfill] Fatal error:", err);
    process.exit(1);
  });
