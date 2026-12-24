import { MigrationInterface, QueryRunner } from "typeorm";

// เวลาต่อข้อ (วินาที) สำหรับข้อสอบระดับเข้มงวด — คอลัมน์ใหม่ที่ว่างได้ ไม่แตะข้อมูลเดิม
export class QuizSecondsPerQuestion2026112401000 implements MigrationInterface {
  name = "QuizSecondsPerQuestion2026112401000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "quizzes" ADD COLUMN IF NOT EXISTS "secondsPerQuestion" integer`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "quizzes" DROP COLUMN IF EXISTS "secondsPerQuestion"`);
  }
}
