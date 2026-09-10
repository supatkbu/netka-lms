import { MigrationInterface, QueryRunner } from "typeorm";

/** Restores the nullable assignee label required by DevelopmentPlanItem. */
export class DevelopmentPlanResponsibleDisplayName1724544001000 implements MigrationInterface {
  name = "DevelopmentPlanResponsibleDisplayName1724544001000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "development_plan_items" ADD COLUMN IF NOT EXISTS "responsibleDisplayName" character varying');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "development_plan_items" DROP COLUMN IF EXISTS "responsibleDisplayName"');
  }
}