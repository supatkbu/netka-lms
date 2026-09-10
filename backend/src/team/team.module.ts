import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { TeamMembership } from "./team-membership.entity";
import { EnrollmentRequest } from "./enrollment-request.entity";
import { QuizAttempt } from "../quiz/quiz-attempt.entity";
import { TeamService } from "./team.service";
import { TeamController, EnrollmentRequestController } from "./team.controller";
import { EnrollmentsModule } from "../enrollments/enrollments.module";
import { CoursesModule } from "../courses/courses.module";
import { ContentModule } from "../content/content.module";
import { KeycloakAdminModule } from "../common/keycloak/keycloak-admin.module";
import { AuditModule } from "../audit/audit.module";
import { DepartmentModule } from "../department/department.module";
import { ProgressModule } from "../progress/progress.module";
import { TeamScoringSettingsModule } from "../team-scoring/team-scoring-settings.module";
import { PermissionsModule } from "../permissions/permissions.module";

@Module({
  imports: [
    TypeOrmModule.forFeature([TeamMembership, EnrollmentRequest, QuizAttempt]),
    EnrollmentsModule,
    CoursesModule,
    ContentModule,
    KeycloakAdminModule,
    AuditModule,
    DepartmentModule,
    ProgressModule,
    TeamScoringSettingsModule,
    // Only for the new appointManagerWithReports() atomic workflow (see
    // team.service.ts) — PermissionsModule doesn't import TeamModule back,
    // so this is a one-directional dependency, not a cycle.
    PermissionsModule,
  ],
  controllers: [TeamController, EnrollmentRequestController],
  providers: [TeamService],
  exports: [TeamService],
})
export class TeamModule {}
