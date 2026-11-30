import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Quiz } from "./quiz.entity";
import { QuizAttempt } from "./quiz-attempt.entity";
import { QuizAttemptDraft } from "./quiz-attempt-draft.entity";
import { QuizAttemptEvent } from "./quiz-attempt-event.entity";
import { QuizSetAssignment } from "./quiz-set-assignment.entity";
import { QuizService } from "./quiz.service";
import { QuizController, QuizAttemptsController } from "./quiz.controller";
import { EnrollmentsModule } from "../enrollments/enrollments.module";
import { CertificatesModule } from "../certificates/certificates.module";
import { ContentModule } from "../content/content.module";
import { CoursesModule } from "../courses/courses.module";
import { KeycloakAdminModule } from "../common/keycloak/keycloak-admin.module";
import { PracticalModule } from "../practical/practical.module";
import { NotificationsModule } from "../notifications/notifications.module";
// Entity-only (not ProgressModule) — see quiz.service.ts's comment on
// ManagerCourseEvaluation for why (ProgressModule already imports
// PracticalModule, which this module also imports, so the reverse import
// would be circular).
import { ManagerCourseEvaluation } from "../progress/manager-course-evaluation.entity";
import { DepartmentModule } from "../department/department.module";

@Module({
  imports: [
    TypeOrmModule.forFeature([Quiz, QuizAttempt, QuizAttemptDraft, QuizSetAssignment, QuizAttemptEvent, ManagerCourseEvaluation]),
    EnrollmentsModule,
    CertificatesModule,
    ContentModule,
    CoursesModule,
    KeycloakAdminModule,
    PracticalModule,
    NotificationsModule,
    DepartmentModule,
  ],
  controllers: [QuizController, QuizAttemptsController],
  providers: [QuizService],
})
export class QuizModule {}
