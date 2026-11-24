import { MigrationInterface, QueryRunner } from "typeorm";

// ระดับการป้องกันแบบทดสอบ (off/light/full) + ตารางเก็บเหตุการณ์ระหว่างสอบ
// เพิ่มคอลัมน์ที่มีค่าเริ่มต้น และตารางใหม่เท่านั้น ไม่แตะข้อมูลเดิม
export class QuizProtection2026112301000 implements MigrationInterface {
  name = "QuizProtection2026112301000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "quizzes" ADD COLUMN IF NOT EXISTS "protectionLevel" character varying(10) NOT NULL DEFAULT 'light'`);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "quiz_attempt_events" (
        "eventId" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "userId" character varying NOT NULL,
        "courseId" character varying NOT NULL,
        "draftId" character varying,
        "type" character varying(40) NOT NULL,
        "questionNo" integer,
        "counted" boolean NOT NULL DEFAULT true,
        "detail" character varying(200),
        "occurredAt" TIMESTAMP WITH TIME ZONE NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_quiz_attempt_events" PRIMARY KEY ("eventId")
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_quiz_attempt_events_course_user_time" ON "quiz_attempt_events" ("courseId", "userId", "occurredAt")`
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "quiz_attempt_events"`);
    await queryRunner.query(`ALTER TABLE "quizzes" DROP COLUMN IF EXISTS "protectionLevel"`);
  }
}
