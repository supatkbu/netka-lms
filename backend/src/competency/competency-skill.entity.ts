import { Column, Entity, PrimaryGeneratedColumn } from "typeorm";

// Original fixed 8-value category set — Competency (competency.entity.ts) is
// now the real, admin-manageable table; this only survives as the seed list
// CompetencyService.onModuleInit uses to pre-populate those original 8 rows.
export type CompetencyCategory =
  | "Product Knowledge"
  | "Technical Skill"
  | "Project & Delivery"
  | "Sales & Presales"
  | "Communication"
  | "Customer & Support"
  | "Management & Leadership"
  | "Learning & KM";

@Entity("competency_skills")
export class CompetencySkill {
  @PrimaryGeneratedColumn("uuid")
  skillId: string;

  // FK-by-convention → competencies.competencyId (same string-key join
  // convention as courseId/productId elsewhere in this app). Migrated off
  // the old hardcoded 8-value `category` enum column (Workflow 20) so admins
  // can create competencies beyond the original 8.
  @Column()
  competencyId: string;

  @Column()
  name: string;
}
