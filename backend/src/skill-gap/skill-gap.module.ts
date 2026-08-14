import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { SkillGapController } from "./skill-gap.controller";
import { SkillGapService } from "./skill-gap.service";
import { SkillGapEntity } from "./skill-gap.entity";
import { SkillTargetLevel } from "./skill-target-level.entity";
import { SkillTargetLevelService } from "./skill-target-level.service";
import { SkillTargetLevelController } from "./skill-target-level.controller";
import { CourseMeta } from "../courses/course-meta.entity";
import { CompetencySkill } from "../competency/competency-skill.entity";
import { Competency } from "../competency/competency.entity";
import { QuizAttempt } from "../quiz/quiz-attempt.entity";
import { PracticalAttempt } from "../practical/practical-attempt.entity";
import { PracticalAssessment } from "../practical/practical-assessment.entity";
import { EnrollmentsModule } from "../enrollments/enrollments.module";
import { DepartmentModule } from "../department/department.module";
import { TeamModule } from "../team/team.module";
import { SkillEvaluationModule } from "../skill-evaluation/skill-evaluation.module";
import { SkillMappingModule } from "../skill-mapping/skill-mapping.module";

@Module({
  imports: [
    TypeOrmModule.forFeature([
      SkillGapEntity,
      SkillTargetLevel,
      CourseMeta,
      CompetencySkill,
      Competency,
      QuizAttempt,
      PracticalAttempt,
      PracticalAssessment,
    ]),
    EnrollmentsModule,
    DepartmentModule,
    TeamModule,
    SkillEvaluationModule,
    SkillMappingModule,
  ],
  controllers: [SkillGapController, SkillTargetLevelController],
  providers: [SkillGapService, SkillTargetLevelService],
})
export class SkillGapModule {}
