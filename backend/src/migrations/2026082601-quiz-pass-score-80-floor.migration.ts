import { MigrationInterface, QueryRunner } from "typeorm";

// Confirmed engineering decision (2026-08-26): raise the minimum quiz
// passing threshold from 70% to 80%, applied to every quiz including ones
// authored before this change. This only touches the *threshold config*
// stored on each Quiz row (passScore) — it intentionally does NOT touch
// already-recorded QuizAttempt rows or already-issued Certificate rows.
// Re-grading history retroactively would misrepresent what a learner
// actually passed under at the time they took it.
export class QuizPassScore80Floor2026082601000 implements MigrationInterface {
  name = "QuizPassScore80Floor2026082601000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "quizzes" ALTER COLUMN "passScore" SET DEFAULT 80`);
    await queryRunner.query(`UPDATE "quizzes" SET "passScore" = 80 WHERE "passScore" < 80`);
  }

  async down(): Promise<void> {
    // Irreversible data change: this migration overwrote every below-80
    // passScore value with 80 and did not capture the original per-quiz
    // values anywhere, so there is nothing correct to restore them to (a
    // blind "set everything back to 70" would wrongly lower quizzes that
    // were legitimately configured anywhere from 70-79 before this ran).
    // Reverting the column default alone without the data would leave the
    // schema in a misleading half-reverted state, so this is refused
    // outright — same pattern as
    // 2026082503-discussion-category-status-integrity.migration.ts's down().
    throw new Error("Irreversible data-integrity migration");
  }
}
