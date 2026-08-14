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

  // 0-100, higher = better. Weighted blend of every real signal available
  // for this skill (course completion ratio, quiz skillBreakdown, graded
  // practical/lab score, latest manager evaluation) — see
  // SkillGapService.recomputeForUser. Only sources that actually have data
  // for this user/skill are averaged in, so a skill with no quiz questions
  // tagged yet isn't unfairly dragged toward 0.
  @Column({ type: "float", default: 0 })
  proficiencyScore: number;

  // 0-100 — from SkillTargetLevel for this user's (position, skill), or the
  // documented default when admin hasn't set one yet. See
  // skill-target-level.entity.ts.
  @Column({ type: "float", default: 0 })
  targetLevel: number;
}
