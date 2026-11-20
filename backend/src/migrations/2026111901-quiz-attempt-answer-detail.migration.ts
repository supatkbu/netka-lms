import { MigrationInterface, QueryRunner } from "typeorm";

// เก็บคำตอบรายข้อของแต่ละครั้งที่สอบ — see QuizAttempt.answerDetail
// เพิ่มคอลัมน์ nullable อย่างเดียว ไม่แตะข้อมูลเดิม
export class QuizAttemptAnswerDetail2026111901000 implements MigrationInterface {
  name = "QuizAttemptAnswerDetail2026111901000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "quiz_attempts" ADD COLUMN IF NOT EXISTS "answerDetail" jsonb`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "quiz_attempts" DROP COLUMN IF EXISTS "answerDetail"`);
  }
}
