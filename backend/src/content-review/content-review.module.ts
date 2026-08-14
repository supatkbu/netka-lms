import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { ContentReview } from "./content-review.entity";
import { ContentReviewService } from "./content-review.service";
import { ContentReviewController } from "./content-review.controller";
import { CoursesModule } from "../courses/courses.module";
import { NotificationsModule } from "../notifications/notifications.module";

@Module({
  imports: [TypeOrmModule.forFeature([ContentReview]), CoursesModule, NotificationsModule],
  controllers: [ContentReviewController],
  providers: [ContentReviewService],
  exports: [ContentReviewService],
})
export class ContentReviewModule {}
