import { MigrationInterface, QueryRunner } from "typeorm";

export class LearningTimeDaily2026082401000 implements MigrationInterface {
  name = "LearningTimeDaily2026082401000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "learning_time_daily" (
        "userId" character varying NOT NULL,
        "learningDate" date NOT NULL,
        "seconds" double precision NOT NULL DEFAULT 0,
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_learning_time_daily" PRIMARY KEY ("userId", "learningDate")
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_learning_time_daily_user_date" ON "learning_time_daily" ("userId", "learningDate")`);
    // Safe historical backfill: a progress row first created this week can
    // only contain time accumulated this week. Older rows are intentionally
    // not guessed into the current week because their per-session history
    // did not exist before this migration.
    await queryRunner.query(`
      INSERT INTO "learning_time_daily" ("userId", "learningDate", "seconds", "updatedAt")
      SELECT source."userId", source."learningDate", SUM(source.seconds), now()
      FROM (
        SELECT "userId", ("startedAt" AT TIME ZONE 'Asia/Bangkok')::date AS "learningDate", "watchedSeconds" AS seconds
        FROM "video_watch_progress"
        WHERE ("startedAt" AT TIME ZONE 'Asia/Bangkok')::date >= date_trunc('week', now() AT TIME ZONE 'Asia/Bangkok')::date
        UNION ALL
        SELECT "userId", ("firstOpenedAt" AT TIME ZONE 'Asia/Bangkok')::date AS "learningDate", "readSeconds" AS seconds
        FROM "document_read_progress"
        WHERE ("firstOpenedAt" AT TIME ZONE 'Asia/Bangkok')::date >= date_trunc('week', now() AT TIME ZONE 'Asia/Bangkok')::date
      ) source
      GROUP BY source."userId", source."learningDate"
      ON CONFLICT ("userId", "learningDate") DO UPDATE
        SET "seconds" = EXCLUDED."seconds", "updatedAt" = now()
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_learning_time_daily_user_date"`);
    await queryRunner.query(`DROP TABLE "learning_time_daily"`);
  }
}
