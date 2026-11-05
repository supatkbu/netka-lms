import { MigrationInterface, QueryRunner } from "typeorm";

// ผู้ดูแลเลือกชุดข้อสอบ (A/B/C) ให้ผู้เรียนรายคน — see backend/src/quiz/quiz-set-assignment.entity.ts
// ตารางใหม่ล้วน ไม่แตะข้อมูลเดิม
export class QuizSetAssignments2026100901000 implements MigrationInterface {
  name = "QuizSetAssignments2026100901000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "quiz_set_assignments" (
        "assignmentId" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "userId" character varying NOT NULL,
        "courseId" character varying NOT NULL,
        "setIndex" integer NOT NULL,
        "assignedBy" character varying,
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_quiz_set_assignments_user_course" UNIQUE ("userId", "courseId"),
        CONSTRAINT "PK_quiz_set_assignments_id" PRIMARY KEY ("assignmentId")
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "quiz_set_assignments"`);
  }
}
