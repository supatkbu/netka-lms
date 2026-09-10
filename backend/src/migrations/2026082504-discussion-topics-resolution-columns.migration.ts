import { MigrationInterface, QueryRunner } from "typeorm";

// Backfills columns that the live production discussion_topics table already
// has (confirmed via \d discussion_topics on the real reporting-db) but that
// no prior migration file actually creates -- they must have entered the
// live schema through some other route before TYPEORM_SYNCHRONIZE was locked
// to false. Discovered 2026-08-26 running the full migration set against a
// genuinely fresh database (multi-host migration): the very next migration,
// DiscussionCategoryAndStatusIntegrity1724544002000, reads/writes these
// columns and fails outright with "column does not exist" without this one
// running first. Sorts just before that migration's own out-of-convention
// timestamp (1724544002000) rather than using this project's normal
// YYYYMMDDNNN000 scheme, matching its two siblings
// (DevelopmentPlanDescription/ResponsibleDisplayName) which already share
// that same non-standard numbering -- keeping this migration numerically
// adjacent to the one it must precede, without renumbering any migration
// already recorded as applied on the live system.
export class DiscussionTopicsResolutionColumns1724544001900 implements MigrationInterface {
  name = "DiscussionTopicsResolutionColumns1724544001900";

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "discussion_topics" ADD COLUMN IF NOT EXISTS "acceptedReplyId" character varying`);
    await q.query(`ALTER TABLE "discussion_topics" ADD COLUMN IF NOT EXISTS "acceptedBy" character varying`);
    await q.query(`ALTER TABLE "discussion_topics" ADD COLUMN IF NOT EXISTS "acceptedByDisplayName" character varying`);
    await q.query(`ALTER TABLE "discussion_topics" ADD COLUMN IF NOT EXISTS "acceptedAt" timestamp without time zone`);
    await q.query(`ALTER TABLE "discussion_topics" ADD COLUMN IF NOT EXISTS "rootCauseSummary" text`);
    await q.query(`ALTER TABLE "discussion_topics" ADD COLUMN IF NOT EXISTS "closedBy" character varying`);
    await q.query(`ALTER TABLE "discussion_topics" ADD COLUMN IF NOT EXISTS "closedAt" timestamp without time zone`);
    await q.query(`ALTER TABLE "discussion_topics" ADD COLUMN IF NOT EXISTS "closeReason" text`);
  }

  async down(): Promise<void> {
    throw new Error("Not reversible: dropping these columns would discard live discussion resolution data.");
  }
}
