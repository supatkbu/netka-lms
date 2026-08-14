import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { ManagerCourseEvaluation } from "./manager-course-evaluation.entity";
import { ProgressService } from "./progress.service";
import { ProgressController } from "./progress.controller";
import { ContentModule } from "../content/content.module";
import { CourseMeta } from "../courses/course-meta.entity";
// Entity-only imports (not TeamModule/QuizModule/SkillEvaluationModule/
// PracticalModule) — same convention ContentModule/PracticalModule already
// use elsewhere: TeamModule needs ProgressService for the Team Dashboard, so
// importing TeamModule back here would be circular (see progress.service.ts's
// comment); Quiz/QuizAttempt only need read access for the Assessment
// component, not the rest of QuizModule; ManagerSkillEvaluation only needs
// a save() for Workflow 28's "ให้คะแนน Skill" step (see
// ProgressService.createCourseEvaluation) — SkillEvaluationModule itself
// imports TeamModule too, so importing it here would be the same cycle;
// PracticalAssessment/PracticalAttempt only need read access for the Lab
// component — PracticalModule now imports NotificationsModule (Workflow 29),
// which imports TeamModule, which imports ProgressModule, so importing
// PracticalModule here closed that into a real cycle (confirmed at runtime).
import { TeamMembership } from "../team/team-membership.entity";
import { Quiz } from "../quiz/quiz.entity";
import { QuizAttempt } from "../quiz/quiz-attempt.entity";
import { ManagerSkillEvaluation } from "../skill-evaluation/manager-skill-evaluation.entity";
import { PracticalAssessment } from "../practical/practical-assessment.entity";
import { PracticalAttempt } from "../practical/practical-attempt.entity";

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ManagerCourseEvaluation,
      CourseMeta,
      Quiz,
      QuizAttempt,
      TeamMembership,
      ManagerSkillEvaluation,
      PracticalAssessment,
      PracticalAttempt,
    ]),
    ContentModule,
  ],
  controllers: [ProgressController],
  providers: [ProgressService],
  exports: [ProgressService],
})
export class ProgressModule {}
