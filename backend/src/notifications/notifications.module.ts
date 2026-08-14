import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Notification } from "./notification.entity";
import { NotificationPreference } from "./notification-preference.entity";
import { NotificationsService } from "./notifications.service";
import { NotificationsController } from "./notifications.controller";
import { EnrollmentsModule } from "../enrollments/enrollments.module";
import { DepartmentModule } from "../department/department.module";
import { TeamModule } from "../team/team.module";
import { CoursesModule } from "../courses/courses.module";

@Module({
  imports: [
    TypeOrmModule.forFeature([Notification, NotificationPreference]),
    EnrollmentsModule,
    DepartmentModule,
    TeamModule,
    CoursesModule,
  ],
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
