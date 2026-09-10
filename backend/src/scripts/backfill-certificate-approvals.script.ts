import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule, getRepositoryToken } from "@nestjs/typeorm";
import { Repository } from "typeorm";

import { getReportingDatabaseConfig, isTypeOrmSynchronizeEnabled } from "../migrations/environment";
import { Enrollment } from "../enrollments/enrollment.entity";
import { CertificatesModule } from "../certificates/certificates.module";
import { CertificatesService } from "../certificates/certificates.service";
import { CoursesService } from "../courses/courses.module";
import { KeycloakAdminClient, displayName } from "../common/keycloak/keycloak-admin.client";

// One-off reconciliation script (2026-08-26), NOT a TypeORM migration —
// deliberately. backend/src/migrations/README.md documents that this
// repo's migrations directory is DDL-only (raw QueryRunner SQL, no Nest DI)
// and running one is a gated operator action behind the
// schema-baseline-preflight release process. This backfill instead needs to
// call the REAL CertificatesService.recordPendingApproval()/
// hasPendingOrIssued() so it goes through the exact same validation/dedupe
// code path QuizService/PracticalService use live — not a hand-rolled SQL
// INSERT that could quietly drift from that logic. A TypeORM migration file
// has no way to reach a Nest service (no repos/CoursesModule/Keycloak client
// DI available to it), so a small standalone Nest application-context
// script is the correct tool here, not the migrations folder. This file is
// meant to be run manually, once, by an operator (`npm run
// backfill:certificate-approvals`, or `node dist/scripts/
// backfill-certificate-approvals.script.js` in the built container) — it is
// idempotent (safe to re-run: recordPendingApproval/hasPendingOrIssued
// already skip anything that has a real Certificate or a pending
// CertificateApproval) and is kept in the repo afterward as an audit trail
// of this one-time reconciliation, the same way this project keeps its
// one-off migrations around permanently rather than deleting them once run.
//
// Root cause being backfilled: the admin-approval-gate feature shipped
// 2026-08-26 only creates a CertificateApproval row at the moment
// QuizService.submit()/correctAttempt() or PracticalService's
// maybeIssueCertificate actually runs. Any enrollment that reached
// status: "passed" BEFORE that deploy never had that code path re-run, so
// it has no Certificate and no CertificateApproval — a real orphan with no
// way to ever surface in the admin approval queue on its own.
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
    // Registered again here (already registered inside EnrollmentsModule,
    // which CertificatesModule pulls in transitively via CoursesModule) so
    // this standalone script module has its own resolvable Repository<Enrollment>
    // token without needing to widen EnrollmentsModule's exports for a
    // one-off script. Same underlying reporting-db connection either way.
    TypeOrmModule.forFeature([Enrollment]),
    CertificatesModule,
  ],
})
class BackfillScriptModule {}

async function main() {
  const app = await NestFactory.createApplicationContext(BackfillScriptModule, { logger: ["error", "warn", "log"] });

  try {
    const enrollmentRepo = app.get<Repository<Enrollment>>(getRepositoryToken(Enrollment));
    const certificates = app.get(CertificatesService);
    const courses = app.get(CoursesService);
    const keycloakAdmin = app.get(KeycloakAdminClient);

    const passedEnrollments = await enrollmentRepo.find({ where: { status: "passed" } });
    console.log(`[backfill] ${passedEnrollments.length} enrollment(s) with status="passed" found.`);

    // Fetched once up front (not per-row) — same batch-lookup convention
    // TeamService.withDeptPosition/listEmployees and QuizService's
    // correctAttempt already use for resolving a Keycloak display name,
    // rather than one Keycloak API call per orphaned row.
    const kcUsers = await keycloakAdmin.listAllUsers();
    const kcUserById = new Map(kcUsers.map((u) => [u.id, u]));

    let alreadyCovered = 0;
    let backfilled = 0;
    let skipped = 0;

    for (const enrollment of passedEnrollments) {
      const { userId, courseId } = enrollment;
      const alreadyPendingOrIssued = await certificates.hasPendingOrIssued(userId, courseId);
      if (alreadyPendingOrIssued) {
        alreadyCovered += 1;
        console.log(`[backfill] SKIP (already has certificate or pending approval): userId=${userId} courseId=${courseId}`);
        continue;
      }

      const course = await courses.get(courseId).catch(() => null);
      if (!course) {
        // courseTitle is NOT NULL on CertificateApproval — without a real
        // course lookup there's nothing safe to write. Flagged for manual
        // follow-up rather than inserting a placeholder title.
        skipped += 1;
        console.error(`[backfill] SKIP (course lookup failed, needs manual review): userId=${userId} courseId=${courseId}`);
        continue;
      }

      // displayName(undefined) resolves to the placeholder "-", which would
      // otherwise win over a real fallback via ||, so the Keycloak lookup is
      // only applied when a real match exists — same as TeamService's
      // `memberById.get(userId)?.userDisplayName ?? userId` fallback chain.
      const kcUser = kcUserById.get(userId);
      const resolvedDisplayName = enrollment.userDisplayName || (kcUser ? displayName(kcUser) : userId);

      const approval = await certificates.recordPendingApproval(userId, resolvedDisplayName, courseId, course.title);
      backfilled += 1;
      console.log(
        `[backfill] CREATED approvalId=${approval.approvalId} userId=${userId} userDisplayName="${resolvedDisplayName}" courseId=${courseId} courseTitle="${course.title}"`
      );
    }

    console.log(
      `[backfill] Done. total=${passedEnrollments.length} alreadyCovered=${alreadyCovered} backfilled=${backfilled} skipped=${skipped}`
    );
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
