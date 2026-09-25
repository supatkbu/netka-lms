import { MigrationInterface, QueryRunner } from "typeorm";

// Real blocker (2026-09-25): courseId 115 ("NDPP2000 Workshop") has 18
// staged Facilitator Guide ContentFiles containing debrief/model-answer
// material explicitly marked "ไม่ใช่คำตอบสำเร็จรูปให้แจกผู้เรียน" (not meant
// to be handed to learners). Before this migration, `content_files` had no
// access-control axis besides the global `published` boolean, so publishing
// them would have exposed that material to every enrolled learner.
//
// Purely additive: adds one new nullable-in-practice-but-NOT-NULL column
// with a DEFAULT, exactly the same shape as
// 2026092201-course-meta-admin-assign-only.migration.ts's adminAssignOnly
// column. No existing column is altered or dropped, and every row that
// exists today gets 'learner' — bit-for-bit the same effective visibility
// every ContentFile has always had. Only content an admin (or, going
// forward, lms-lesson-importer for a Facilitator Guide import) explicitly
// sets to 'facilitator_only' is affected — see ContentFile.visibility's own
// comment in content-file.entity.ts for who gets to see that value and why.
export class ContentFileVisibility2026092501000 implements MigrationInterface {
  name = "ContentFileVisibility2026092501000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."content_files_visibility_enum" AS ENUM ('learner', 'facilitator_only')`
    );
    await queryRunner.query(
      `ALTER TABLE "content_files" ADD COLUMN "visibility" "public"."content_files_visibility_enum" NOT NULL DEFAULT 'learner'`
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "content_files" DROP COLUMN "visibility"`);
    await queryRunner.query(`DROP TYPE "public"."content_files_visibility_enum"`);
  }
}
