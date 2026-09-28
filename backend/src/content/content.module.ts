import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Chapter } from "./chapter.entity";
import { Lesson } from "./lesson.entity";
import { ContentFile } from "./content-file.entity";
import { ContentAcknowledgment } from "./content-acknowledgment.entity";
import { ContentFileVersion } from "./content-file-version.entity";
import { ChapterProgress } from "./chapter-progress.entity";
import { LessonProgress } from "./lesson-progress.entity";
import { LearningResetLog } from "./learning-reset-log.entity";
import { VideoWatchProgress } from "./video-watch-progress.entity";
import { DocumentReadProgress } from "./document-read-progress.entity";
import { LearningTimeDaily } from "./learning-time-daily.entity";
import { ContentService } from "./content.service";
import { ContentController } from "./content.controller";
import { MinioStorageClient } from "../common/storage/minio.client";
// Entity-only import (not TeamModule — see content.controller.ts's comment
// on why that would be circular).
import { TeamMembership } from "../team/team-membership.entity";
// Entity-only imports too (not QuizModule) — ContentService only needs to
// read Quiz/QuizAttempt rows to check the completionRule:"quiz_score" gate
// (see checkQuizScoreSatisfied), not the rest of QuizModule.
import { Quiz } from "../quiz/quiz.entity";
import { QuizAttempt } from "../quiz/quiz-attempt.entity";
// Entity-only import (not a new module dependency) — ContentService only reads
// CourseMeta.autoCompleteOnLessons to decide whether a course with no Quiz
// should complete when its last Chapter is marked done.
import { CourseMeta } from "../courses/course-meta.entity";
// EnrollmentsModule only imports DepartmentModule (checked to rule out a
// circular dependency before adding this) — needed so resetChapterProgress
// can put the enrollment itself back to "in-progress" alongside wiping
// ChapterProgress (see content.controller.ts).
import { EnrollmentsModule } from "../enrollments/enrollments.module";
// Entity-only imports too (not TrainingSessionsModule) — same reasoning as
// Quiz/QuizAttempt above, and NOT optional here the way it was for those:
// TrainingSessionsModule imports NotificationsModule, which imports
// TeamModule, which already imports ContentModule (see the TeamMembership
// comment above) — importing TrainingSessionsModule here would close that
// loop into a real circular dependency (confirmed at runtime: Nest's
// "UndefinedModuleException ... Scope [AppModule -> SkillGapModule ->
// TeamModule -> ContentModule -> TrainingSessionsModule]" the first time
// this was tried as a full module import). Reading TrainingSession/
// TrainingSessionBooking rows directly avoids that entirely.
import { TrainingSession } from "../training-sessions/training-session.entity";
import { TrainingSessionBooking } from "../training-sessions/training-session-booking.entity";
// Real module import (not entity-only) — resetChapterProgressAndLog needs
// to call CertificatesService.revokeForCourseReset, not just read the
// certificates table. Checked for circularity first: CertificatesModule ->
// CoursesModule -> EnrollmentsModule/DepartmentModule/KeycloakAdminModule,
// none of which import ContentModule back (CoursesModule's own comment
// explicitly avoids that — see courses.module.ts), so this doesn't close a
// loop the way importing TrainingSessionsModule would have (see that
// comment below).
import { CertificatesModule } from "../certificates/certificates.module";
import { CoursesModule } from "../courses/courses.module";

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Chapter,
      Lesson,
      ContentFile,
      ContentAcknowledgment,
      ContentFileVersion,
      ChapterProgress,
      LessonProgress,
      LearningResetLog,
      VideoWatchProgress,
      DocumentReadProgress,
      LearningTimeDaily,
      TeamMembership,
      Quiz,
      QuizAttempt,
      CourseMeta,
      TrainingSession,
      TrainingSessionBooking,
    ]),
    EnrollmentsModule,
    CertificatesModule,
    CoursesModule,
  ],
  controllers: [ContentController],
  providers: [ContentService, MinioStorageClient],
  exports: [ContentService],
})
export class ContentModule {}
