import { MigrationInterface, QueryRunner } from "typeorm";

// วิชาอบรมที่ไม่มีแบบทดสอบ — เพิ่ม flag แบบ opt-in ต่อวิชา ให้ enrollment
// กลายเป็น "passed" อัตโนมัติเมื่อเรียนครบทุกบท (2026-09-28, CyberSecurityAwareness).
// ทุกแถวที่มีอยู่ default เป็น false ไม่เปลี่ยนพฤติกรรมของวิชาใดที่เปิดอยู่แล้ว.
export class CourseMetaAutoCompleteOnLessons2026092801000 implements MigrationInterface {
  name = "CourseMetaAutoCompleteOnLessons2026092801000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE course_meta ADD COLUMN IF NOT EXISTS "autoCompleteOnLessons" boolean NOT NULL DEFAULT false`
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE course_meta DROP COLUMN IF EXISTS "autoCompleteOnLessons"`);
  }
}
