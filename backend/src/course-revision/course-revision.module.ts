import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { CourseRevision } from "./course-revision.entity";
import { CourseRevisionService } from "./course-revision.service";
import { CourseRevisionController } from "./course-revision.controller";
import { CoursesModule } from "../courses/courses.module";
import { ContentReviewModule } from "../content-review/content-review.module";
import { NotificationsModule } from "../notifications/notifications.module";
// Entity-only (see course-revision.service.ts's comment) — this module is a
// leaf (nothing else imports CourseRevisionModule), so there's no actual
// circular-dependency risk here even importing EnrollmentsModule directly;
// entity-only is just the lighter-weight choice, consistent with the rest
// of this session.
import { Enrollment } from "../enrollments/enrollment.entity";

@Module({
  imports: [TypeOrmModule.forFeature([CourseRevision, Enrollment]), CoursesModule, ContentReviewModule, NotificationsModule],
  controllers: [CourseRevisionController],
  providers: [CourseRevisionService],
  exports: [CourseRevisionService],
})
export class CourseRevisionModule {}
