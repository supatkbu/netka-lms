import { MigrationInterface, QueryRunner } from "typeorm";

// HR roster used by the first-login auto-claim — see StaffRoster entity.
// Creates one new table only; no existing table or row is touched.
export class StaffRoster2026112001000 implements MigrationInterface {
  name = "StaffRoster2026112001000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "staff_roster" (
        "empId" character varying NOT NULL,
        "nameEn" character varying NOT NULL,
        "nameTh" character varying,
        "nickname" character varying,
        "department" character varying,
        "section" character varying,
        "position" character varying,
        "orgUnitId" character varying,
        "supervisorEmpId" character varying,
        "supervisorNameEn" character varying,
        "supervisorConfirmed" boolean NOT NULL DEFAULT false,
        "email" character varying,
        "claimedUserId" character varying,
        "claimedAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_staff_roster_empId" PRIMARY KEY ("empId")
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "staff_roster"`);
  }
}
