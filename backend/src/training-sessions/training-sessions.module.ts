import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { TrainingSession } from "./training-session.entity";
import { TrainingSessionBooking } from "./training-session-booking.entity";
import { TrainingSessionsService } from "./training-sessions.service";
import { TrainingSessionsController } from "./training-sessions.controller";
import { NotificationsModule } from "../notifications/notifications.module";

@Module({
  imports: [TypeOrmModule.forFeature([TrainingSession, TrainingSessionBooking]), NotificationsModule],
  controllers: [TrainingSessionsController],
  providers: [TrainingSessionsService],
  // Exported so ContentModule can inject TrainingSessionsService directly
  // for the completionRule:"session_attendance" gate (see
  // ContentService.updateLessonProgress) — safe, non-circular: this module
  // has no dependency back on ContentModule at all.
  exports: [TrainingSessionsService],
})
export class TrainingSessionsModule {}
