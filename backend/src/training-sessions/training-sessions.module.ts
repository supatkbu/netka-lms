import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { TrainingSession } from "./training-session.entity";
import { TrainingSessionBooking } from "./training-session-booking.entity";
import { TrainingSessionsService } from "./training-sessions.service";
import { TrainingSessionsController } from "./training-sessions.controller";
import { NotificationsModule } from "../notifications/notifications.module";
import { KeycloakAdminModule } from "../common/keycloak/keycloak-admin.module";
// Real module import (not entity-only) — TrainingSessionsService.markAttendance
// needs to call ContentService.updateLessonProgress directly (§5.4 push side,
// see that method's comment) so a Lesson actually gets marked complete the
// moment an admin marks "attended", instead of relying on a learner-side
// client event that doesn't exist for this completionRule. Checked for
// circularity first (see content.module.ts's own comment on why the OPPOSITE
// direction — ContentModule importing TrainingSessionsModule — is circular):
// ContentModule's other imports (EnrollmentsModule, CertificatesModule,
// CoursesModule) don't import TrainingSessionsModule, NotificationsModule, or
// TeamModule back (confirmed via repo-wide grep for "TrainingSessionsModule"
// — only app.module.ts imports it), so this one-directional edge
// (TrainingSessionsModule -> ContentModule) doesn't close any loop.
import { ContentModule } from "../content/content.module";

@Module({
  imports: [TypeOrmModule.forFeature([TrainingSession, TrainingSessionBooking]), NotificationsModule, KeycloakAdminModule, ContentModule],
  controllers: [TrainingSessionsController],
  providers: [TrainingSessionsService],
  exports: [TrainingSessionsService],
})
export class TrainingSessionsModule {}
