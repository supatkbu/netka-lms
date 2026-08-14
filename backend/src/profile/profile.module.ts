import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { UserGoal } from "./user-goal.entity";
import { DevelopmentPlanItem } from "./development-plan-item.entity";
import { FeedbackNote } from "./feedback.entity";
import { CareerGoal } from "./career-goal.entity";
import { ExternalLearningRecord } from "./external-learning-record.entity";
import { QuizAttempt } from "../quiz/quiz-attempt.entity";
import { PracticalAttempt } from "../practical/practical-attempt.entity";
import { PracticalAssessment } from "../practical/practical-assessment.entity";
import { ProfileService } from "./profile.service";
import { ProfileController } from "./profile.controller";
import { EnrollmentsModule } from "../enrollments/enrollments.module";
import { CoursesModule } from "../courses/courses.module";
import { TeamModule } from "../team/team.module";
import { CertificatesModule } from "../certificates/certificates.module";
import { ContentModule } from "../content/content.module";
import { DepartmentModule } from "../department/department.module";
import { MinioStorageClient } from "../common/storage/minio.client";

@Module({
  imports: [
    TypeOrmModule.forFeature([
      UserGoal,
      QuizAttempt,
      PracticalAttempt,
      PracticalAssessment,
      DevelopmentPlanItem,
      FeedbackNote,
      CareerGoal,
      ExternalLearningRecord,
    ]),
    EnrollmentsModule,
    CoursesModule,
    TeamModule,
    CertificatesModule,
    ContentModule,
    DepartmentModule,
  ],
  controllers: [ProfileController],
  providers: [ProfileService, MinioStorageClient],
})
export class ProfileModule {}
