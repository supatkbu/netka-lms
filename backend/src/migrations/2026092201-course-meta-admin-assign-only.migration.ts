import { MigrationInterface, QueryRunner } from "typeorm";

// "ต้องได้รับมอบหมายจาก admin เท่านั้น ไม่สามารถลงเรียนเองได้" — real
// requirement for the PMP program (2026-09-22). Adds a per-course opt-in
// flag; every existing row defaults to false (no change to current
// self-enroll behavior for NDPP or anything else already live).
export class CourseMetaAdminAssignOnly2026092201000 implements MigrationInterface {
  name = "CourseMetaAdminAssignOnly2026092201000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE course_meta ADD COLUMN "adminAssignOnly" boolean NOT NULL DEFAULT false`
    );
    await queryRunner.query(`UPDATE course_meta SET "adminAssignOnly" = true WHERE tag = 'PMP'`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE course_meta DROP COLUMN "adminAssignOnly"`);
  }
}
