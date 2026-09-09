import { MigrationInterface, QueryRunner } from "typeorm";

// Real-time "online" status for the admin user directory
// (frontend/app/(app)/admin/users/page.tsx), via a Postgres heartbeat table
// instead of Redis/WebSocket — see backend/src/presence/user-presence.entity.ts
// for why this table has no history (one row per user, always overwritten).
export class UserPresence2026090101000 implements MigrationInterface {
  name = "UserPresence2026090101000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "user_presence" (
        "userId" character varying NOT NULL,
        "lastSeenAt" TIMESTAMP WITH TIME ZONE NOT NULL,
        CONSTRAINT "PK_user_presence_userId" PRIMARY KEY ("userId")
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "user_presence"`);
  }
}
