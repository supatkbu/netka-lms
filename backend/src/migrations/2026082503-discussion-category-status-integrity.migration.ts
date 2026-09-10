import { MigrationInterface, QueryRunner } from "typeorm";
export class DiscussionCategoryAndStatusIntegrity1724544002000 implements MigrationInterface {
 name="DiscussionCategoryAndStatusIntegrity1724544002000";
 async up(q: QueryRunner): Promise<void> {
  await q.query(`UPDATE "discussion_topics" SET "categoryId"=canonical."categoryId"::text FROM "discussion_categories" duplicate CROSS JOIN "discussion_categories" canonical WHERE duplicate.key='KM' AND canonical.key='general_knowledge' AND "discussion_topics"."categoryId"=duplicate."categoryId"::text`);
  await q.query(`UPDATE "discussion_categories" SET "isActive"=false WHERE key='KM'`);
  await q.query(`UPDATE "discussion_topics" SET status='answered' WHERE (status='resolved' AND ("acceptedReplyId" IS NULL OR "acceptedBy" IS NULL OR "acceptedAt" IS NULL OR "rootCauseSummary" IS NULL OR btrim("rootCauseSummary")='')) OR (status='closed' AND ("closedBy" IS NULL OR "closedAt" IS NULL OR "closeReason" IS NULL OR btrim("closeReason")=''))`);
  await q.query(`CREATE UNIQUE INDEX IF NOT EXISTS "UQ_discussion_categories_key" ON "discussion_categories" (key)`);
 }
 async down(): Promise<void> { throw new Error("Irreversible data-integrity migration"); }
}