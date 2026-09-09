import { MigrationInterface, QueryRunner } from "typeorm";

// Confirmed engineering decision (2026-08-26): certificate issuance is now
// admin-approval-gated instead of automatic the instant a learner passes.
// See backend/src/certificates/certificate-approval.entity.ts's header
// comment for why this is a new, separate table rather than a status column
// bolted onto the existing "certificates" table.
export class CertificateApprovals2026082602000 implements MigrationInterface {
  name = "CertificateApprovals2026082602000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."certificate_approvals_status_enum" AS ENUM ('pending', 'approved', 'revoked')`
    );
    await queryRunner.query(`
      CREATE TABLE "certificate_approvals" (
        "approvalId" uuid DEFAULT public.uuid_generate_v4() NOT NULL,
        "userId" character varying NOT NULL,
        "userDisplayName" character varying NOT NULL,
        "courseId" character varying NOT NULL,
        "courseTitle" character varying NOT NULL,
        "eligibleAt" timestamp without time zone DEFAULT now() NOT NULL,
        "status" "public"."certificate_approvals_status_enum" DEFAULT 'pending' NOT NULL,
        "approvedBy" character varying,
        "approvedAt" timestamp without time zone,
        "certificateId" character varying,
        CONSTRAINT "PK_certificate_approvals_approvalId" PRIMARY KEY ("approvalId")
      )
    `);
    // Backs both CertificatesService.hasPendingOrIssued's lookup and
    // listPendingApprovalsForUser's admin-profile query — both filter on
    // exactly (userId, courseId, status) or (userId, status).
    await queryRunner.query(
      `CREATE INDEX "IDX_certificate_approvals_user_course_status" ON "certificate_approvals" ("userId", "courseId", "status")`
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_certificate_approvals_user_course_status"`);
    await queryRunner.query(`DROP TABLE "certificate_approvals"`);
    await queryRunner.query(`DROP TYPE "public"."certificate_approvals_status_enum"`);
  }
}
