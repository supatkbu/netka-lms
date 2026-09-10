import { MigrationInterface, QueryRunner } from "typeorm";

export class UserDeletionRequests2026082801000 implements MigrationInterface {
  name = "UserDeletionRequests2026082801000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."user_deletion_requests_status_enum" AS ENUM ('pending', 'processing', 'completed', 'cancelled')`
    );
    await queryRunner.query(`
      CREATE TABLE "user_deletion_requests" (
        "userId" character varying NOT NULL,
        "targetUserDisplayName" character varying,
        "status" "public"."user_deletion_requests_status_enum" DEFAULT 'pending' NOT NULL,
        "wasEnabled" boolean DEFAULT true NOT NULL,
        "requestedBy" character varying NOT NULL,
        "requestedByDisplayName" character varying,
        "requestedAt" TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
        "scheduledFor" TIMESTAMP WITH TIME ZONE NOT NULL,
        "processingStartedAt" TIMESTAMP WITH TIME ZONE,
        "completedAt" TIMESTAMP WITH TIME ZONE,
        "cancelledAt" TIMESTAMP WITH TIME ZONE,
        "attemptCount" integer DEFAULT 0 NOT NULL,
        "lastError" text,
        CONSTRAINT "PK_user_deletion_requests_userId" PRIMARY KEY ("userId")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_user_deletion_requests_status_scheduled" ON "user_deletion_requests" ("status", "scheduledFor")`
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_user_deletion_requests_status_scheduled"`);
    await queryRunner.query(`DROP TABLE "user_deletion_requests"`);
    await queryRunner.query(`DROP TYPE "public"."user_deletion_requests_status_enum"`);
  }
}
