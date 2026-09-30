import { MigrationInterface, QueryRunner } from "typeorm";

// Adds "IT Support" to the 3 Postgres enums backing DEPARTMENTS
// (department/departments.ts), requested 2026-09-30. Additive only —
// IF NOT EXISTS keeps it safe to rerun if the value was applied by hand.
const ENUM_TYPES = [
  "user_department_department_enum",
  "mandatory_course_rule_department_enum",
  "product_training_requirements_department_enum",
];

export class DepartmentAddItSupport2026093001000 implements MigrationInterface {
  name = "DepartmentAddItSupport2026093001000";
  transaction = false as const;

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const type of ENUM_TYPES) {
      await queryRunner.query(`ALTER TYPE "${type}" ADD VALUE IF NOT EXISTS 'IT Support'`);
    }
  }

  async down(): Promise<void> {
    // Postgres cannot drop a single enum value; removing it requires
    // recreating the types, which is out of scope for a rollback here.
  }
}
