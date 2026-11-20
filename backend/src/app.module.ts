import { MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { TypeOrmModule } from "@nestjs/typeorm";

import { RequestIdMiddleware } from "./common/logging/request-id.middleware";

import { CoursesModule } from "./courses/courses.module";
import { EnrollmentsModule } from "./enrollments/enrollments.module";
import { SkillGapModule } from "./skill-gap/skill-gap.module";
import { DashboardModule } from "./dashboard/dashboard.module";
import { LearningReportModule } from "./learning-report/learning-report.module";
import { AdminAnalyticsModule } from "./admin-analytics/admin-analytics.module";
import { AdminOverviewModule } from "./admin-overview/admin-overview.module";
import { HealthModule } from "./health.module";
import { CertificatesModule } from "./certificates/certificates.module";
import { QuizModule } from "./quiz/quiz.module";
import { DepartmentModule } from "./department/department.module";
import { ContentModule } from "./content/content.module";
import { CompetencyModule } from "./competency/competency.module";
import { TeamModule } from "./team/team.module";
import { ProfileModule } from "./profile/profile.module";
import { NotificationsModule } from "./notifications/notifications.module";
import { RoleTierModule } from "./org-structure/role-tier.module";
import { PermissionsModule } from "./permissions/permissions.module";
import { DiscussionModule } from "./discussion/discussion.module";
import { AuditModule } from "./audit/audit.module";
import { LibraryModule } from "./library/library.module";
import { PracticalModule } from "./practical/practical.module";
import { OrgUnitModule } from "./org-structure/org-unit.module";
import { RatingsModule } from "./ratings/ratings.module";
import { BulkImportModule } from "./org-structure/bulk-import.module";
import { StaffRosterModule } from "./org-structure/staff-roster.module";
import { AnnouncementsModule } from "./announcements/announcements.module";
import { SystemSettingsModule } from "./system-settings/system-settings.module";
import { ProgramsModule } from "./programs/programs.module";
import { LearningTracksModule } from "./programs/learning-tracks.module";
import { QuestionBankModule } from "./question-bank/question-bank.module";
import { SkillEvaluationModule } from "./skill-evaluation/skill-evaluation.module";
import { SkillMappingModule } from "./skill-mapping/skill-mapping.module";
import { ProgressModule } from "./progress/progress.module";
import { ContentReviewModule } from "./content-review/content-review.module";
import { CourseRevisionModule } from "./course-revision/course-revision.module";

import { KnowledgeCheckModule } from "./knowledge-check/knowledge-check.module";
import { TeamScoringSettingsModule } from "./team-scoring/team-scoring-settings.module";
import { TrainingSessionsModule } from "./training-sessions/training-sessions.module";
import { SkillWorkspaceModule } from "./skill-workspace/skill-workspace.module";
import { PdpaModule } from "./pdpa/pdpa.module";
import { PresenceModule } from "./presence/presence.module";
import {
  getReportingDatabaseConfig,
  isTypeOrmSynchronizeEnabled,
} from "./migrations/environment";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),

    // Reporting/analytics DB — PostgreSQL, per System Architecture doc.
    // Moodle's own MariaDB is accessed read-only via the Moodle Web Service API,
    // not through TypeORM directly, to avoid coupling to Moodle's internal schema.
    TypeOrmModule.forRootAsync({
      // ConfigModule.forRoot loads a local .env before this factory executes.
      // Production values still come from the container environment.
      useFactory: () => ({
        type: "postgres" as const,
        ...getReportingDatabaseConfig(),
        autoLoadEntities: true,
        // Off by default everywhere. TYPEORM_SYNCHRONIZE=true is accepted only
        // outside production; environment.ts makes it impossible in production.
        synchronize: isTypeOrmSynchronizeEnabled(),
        migrationsRun: false,
      }),
    }),

    CoursesModule,
    EnrollmentsModule,
    SkillGapModule,
    DashboardModule,
    LearningReportModule,
    AdminAnalyticsModule,
    AdminOverviewModule,
    HealthModule,
    CertificatesModule,
    QuizModule,
    DepartmentModule,
    ContentModule,
    CompetencyModule,
    TeamModule,
    ProfileModule,
    NotificationsModule,
    RoleTierModule,
    PermissionsModule,
    DiscussionModule,
    AuditModule,
    LibraryModule,
    PracticalModule,
    OrgUnitModule,
    RatingsModule,
    BulkImportModule,
    StaffRosterModule,
    AnnouncementsModule,
    SystemSettingsModule,
    ProgramsModule,
    LearningTracksModule,
    QuestionBankModule,
    SkillEvaluationModule,
    SkillMappingModule,
    ProgressModule,
    ContentReviewModule,
    CourseRevisionModule,

    KnowledgeCheckModule,
    TeamScoringSettingsModule,
    TrainingSessionsModule,
    SkillWorkspaceModule,
    PdpaModule,
    PresenceModule,
  ],
})
export class AppModule implements NestModule {
  // Assigns the per-request correlation id (see RequestIdMiddleware) before
  // anything else runs, so it's available on every request the
  // AllExceptionsFilter (registered globally in main.ts) might later catch.
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes("*");
  }
}
