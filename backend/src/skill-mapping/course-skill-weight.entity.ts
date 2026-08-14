import { Column, Entity, PrimaryGeneratedColumn, Unique } from "typeorm";

// Workflow 20 (Skill Mapping) steps 4-5: how much a Course counts toward a
// Skill (0-100, meant to sum to 100 across every course weighted for the same
// skillName — validated in SkillMappingService, not a DB constraint, same
// convention as PracticalAssessment.rubric's maxPoints total). Keyed by
// skillName (not competency_skills.skillId) to match the join key every other
// live skill signal already uses — CourseMeta.skillTags, PracticalAssessment.
// skillTags, QuizQuestion.skill, ManagerSkillEvaluation.skillName (Workflow
// 21) — so SkillGapService.recomputeForUser can weight its course-completion
// component the same way it already weights quiz/practical/manager signals,
// without introducing a second, incompatible join key.
@Entity("course_skill_weights")
@Unique(["courseId", "skillName"])
export class CourseSkillWeight {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column()
  courseId: string;

  @Column()
  skillName: string;

  @Column({ type: "int" })
  weight: number;
}
