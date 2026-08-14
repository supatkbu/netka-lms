import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { DiscussionCategory } from "./discussion-category.entity";
import { DiscussionTopic } from "./discussion-topic.entity";
import { DiscussionReply } from "./discussion-reply.entity";
import { DiscussionReplyVote } from "./discussion-reply-vote.entity";
import { DiscussionAttachment } from "./discussion-attachment.entity";
import { DiscussionFollow } from "./discussion-follow.entity";
import { DiscussionSavedReply } from "./discussion-saved-reply.entity";
import { DiscussionReport } from "./discussion-report.entity";
import { DiscussionModerationLog } from "./discussion-moderation-log.entity";
import { DiscussionEditHistory } from "./discussion-edit-history.entity";
import { DiscussionUserSuspension } from "./discussion-user-suspension.entity";

import { DiscussionCategoryService } from "./discussion-category.service";
import { DiscussionTopicService } from "./discussion-topic.service";
import { DiscussionReplyService } from "./discussion-reply.service";
import { DiscussionAttachmentService } from "./discussion-attachment.service";
import { DiscussionFollowService } from "./discussion-follow.service";
import { DiscussionModerationService } from "./discussion-moderation.service";

import { DiscussionCategoryController } from "./discussion-category.controller";
import { DiscussionTopicController } from "./discussion-topic.controller";
import { DiscussionReplyController } from "./discussion-reply.controller";
import { DiscussionAttachmentController } from "./discussion-attachment.controller";
import { DiscussionFollowController } from "./discussion-follow.controller";
import { DiscussionModerationController } from "./discussion-moderation.controller";

import { MinioStorageClient } from "../common/storage/minio.client";
import { TeamModule } from "../team/team.module";
import { DepartmentModule } from "../department/department.module";
import { EnrollmentsModule } from "../enrollments/enrollments.module";
import { CoursesModule } from "../courses/courses.module";
import { PermissionsModule } from "../permissions/permissions.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { TopicVectorService } from "../vector/topic-vector.service";

@Module({
  imports: [
    TypeOrmModule.forFeature([
      DiscussionCategory,
      DiscussionTopic,
      DiscussionReply,
      DiscussionReplyVote,
      DiscussionAttachment,
      DiscussionFollow,
      DiscussionSavedReply,
      DiscussionReport,
      DiscussionModerationLog,
      DiscussionEditHistory,
      DiscussionUserSuspension,
    ]),
    TeamModule,
    DepartmentModule,
    EnrollmentsModule,
    CoursesModule,
    PermissionsModule,
    NotificationsModule,
  ],
  controllers: [
    DiscussionCategoryController,
    DiscussionTopicController,
    DiscussionReplyController,
    DiscussionAttachmentController,
    DiscussionFollowController,
    DiscussionModerationController,
  ],
  providers: [
    DiscussionCategoryService,
    DiscussionTopicService,
    DiscussionReplyService,
    DiscussionAttachmentService,
    DiscussionFollowService,
    DiscussionModerationService,
    TopicVectorService,
    MinioStorageClient,
  ],
})
export class DiscussionModule {}
