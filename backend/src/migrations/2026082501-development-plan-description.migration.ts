import { MigrationInterface, QueryRunner } from "typeorm";

/** Restores the nullable field already required by DevelopmentPlanItem. */
export class DevelopmentPlanDescription1724544000000 implements MigrationInterface {
  name = "DevelopmentPlanDescription1724544000000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "development_plan_items" ADD COLUMN IF NOT EXISTS "description" text');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "development_plan_items" DROP COLUMN IF EXISTS "description"');
  }
}