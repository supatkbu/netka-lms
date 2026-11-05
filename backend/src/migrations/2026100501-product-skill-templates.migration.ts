import { MigrationInterface, QueryRunner } from "typeorm";

// ชุดทักษะประจำผลิตภัณฑ์ — see backend/src/skill-mapping/product-skill-template.entity.ts
// ตารางใหม่ล้วน ไม่แตะข้อมูลเดิม
export class ProductSkillTemplates2026100501000 implements MigrationInterface {
  name = "ProductSkillTemplates2026100501000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "product_skill_templates" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "product" character varying NOT NULL,
        "skillName" character varying NOT NULL,
        "weight" integer NOT NULL,
        "updatedBy" character varying,
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_product_skill_templates_product_skill" UNIQUE ("product", "skillName"),
        CONSTRAINT "PK_product_skill_templates_id" PRIMARY KEY ("id")
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "product_skill_templates"`);
  }
}
