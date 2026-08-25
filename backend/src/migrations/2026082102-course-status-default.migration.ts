import { MigrationInterface, QueryRunner } from "typeorm";

export class CourseStatusDefaultDraft2026082102000 implements MigrationInterface {
  name = "CourseStatusDefaultDraft2026082102000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query("ALTER TABLE course_meta ALTER COLUMN status SET DEFAULT 'draft'");
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query("ALTER TABLE course_meta ALTER COLUMN status SET DEFAULT 'ready'");
  }
}
