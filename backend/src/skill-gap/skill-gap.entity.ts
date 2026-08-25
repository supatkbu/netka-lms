import { Column, Entity, PrimaryGeneratedColumn } from "typeorm";

// Mirrors SKILL_GAP + COMPETENCY_FRAMEWORK (joined view) from the ER Diagram
@Entity("skill_gaps")
export class SkillGapEntity {
  @PrimaryGeneratedColumn("uuid")
  skillGapId: string;

  @Column()
  userId: string;

  @Column()
  competencyId: string;

  @Column()
  competencyName: string;

  // Real grouping key — resolved from CompetencySkill.category when
  // competencyName matches an entry in that admin-authored catalog (see
  // SkillGapService.resolveCategory); falls back to a distinct real label
  // for names that don't (e.g. the diagnostic pretest's own S1-S6 domain
  // tags, authored separately and never added to the general catalog).
  // Lets every view (employee/manager/executive) group the same flat list
  // of tags consistently instead of re-deriving grouping logic per page.
  @Column({ nullable: true })
  category?: string;

  // 0-100, higher = bigger gap. Computed, not user-entered. gap = max(0,
  // targetLevel - proficiencyScore) — see SkillGapService.recomputeForUser.
  @Column({ type: "float" })
  gapScore: number;

  // 0-100, higher = better. Currently derived only from explicitly
  // configured CourseSkillWeight mappings; unapproved cross-source blending
  // is disabled in SkillGapService.recomputeForUser.
  @Column({ type: "float", default: 0 })
  proficiencyScore: number;

  // 0-100 from an explicit SkillTargetLevel for this user position/skill.
  // No fallback target is used when configuration is missing.
  @Column({ type: "float", default: 0 })
  targetLevel: number;
}
