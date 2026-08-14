import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

export type CompetencyStatus = "active" | "archived";

// Workflow 20 (Skill Mapping) step 1: Competency Framework top-level grouping,
// now admin-creatable — replaces the old hardcoded 8-value CompetencyCategory
// enum that used to live directly on CompetencySkill.category. The original
// 8 values are seeded here (see CompetencyService.onModuleInit) so nothing
// existing breaks; new competencies can be added freely from here on.
@Entity("competencies")
export class Competency {
  @PrimaryGeneratedColumn("uuid")
  competencyId: string;

  @Column({ unique: true })
  name: string;

  @Column({ nullable: true })
  description?: string;

  @Column({ type: "enum", enum: ["active", "archived"], default: "active" })
  status: CompetencyStatus;

  @CreateDateColumn()
  createdAt: Date;
}
