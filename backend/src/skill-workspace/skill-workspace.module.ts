import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { SkillEvidence } from "./skill-evidence.entity";
import { SkillHistory } from "./skill-history.entity";
import { DepartmentSkillRule } from "./department-skill-rule.entity";
import { SkillWorkspaceService } from "./skill-workspace.service";
import { SkillWorkspaceController } from "./skill-workspace.controller";
import { TeamModule } from "../team/team.module";
import { SkillEvaluationModule } from "../skill-evaluation/skill-evaluation.module";
import { DepartmentModule } from "../department/department.module";
import { QuizAttempt } from "../quiz/quiz-attempt.entity";
import { PracticalAttempt } from "../practical/practical-attempt.entity";
import { PracticalAssessment } from "../practical/practical-assessment.entity";
import { Enrollment } from "../enrollments/enrollment.entity";
import { CourseMeta } from "../courses/course-meta.entity";
import { CourseSkillWeight } from "../skill-mapping/course-skill-weight.entity";
import { SkillEvidenceSourceService } from "./skill-evidence-source.service";

@Module({
  imports: [
    TypeOrmModule.forFeature([
      SkillEvidence,
      SkillHistory,
      DepartmentSkillRule,
      // Phase 2 — อ่านอย่างเดียว สำหรับหลักฐานอนุพันธ์ (SkillEvidenceSourceService)
      QuizAttempt,
      PracticalAttempt,
      PracticalAssessment,
      Enrollment,
      CourseMeta,
      CourseSkillWeight,
    ]),
    TeamModule,
    SkillEvaluationModule,
    DepartmentModule,
  ],
  controllers: [SkillWorkspaceController],
  providers: [SkillWorkspaceService, SkillEvidenceSourceService],
})
export class SkillWorkspaceModule {}
