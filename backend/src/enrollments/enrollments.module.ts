import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { EnrollmentsController } from "./enrollments.controller";
import { EnrollmentsService } from "./enrollments.service";
import { Enrollment } from "./enrollment.entity";
import { MoodleClient } from "../common/moodle/moodle.client";
import { MoodleUserProvisioningService } from "../common/moodle/moodle-user-provisioning.service";
import { MoodleUserLink } from "../common/moodle/moodle-user-link.entity";
import { CourseMeta } from "../courses/course-meta.entity";
import { DepartmentModule } from "../department/department.module";
import { KeycloakAdminModule } from "../common/keycloak/keycloak-admin.module";
import { PracticalAttempt } from "../practical/practical-attempt.entity";
import { TeamMembership } from "../team/team-membership.entity";

@Module({
  imports: [
    TypeOrmModule.forFeature([Enrollment, CourseMeta, MoodleUserLink, PracticalAttempt, TeamMembership]),
    DepartmentModule,
    KeycloakAdminModule,
  ],
  controllers: [EnrollmentsController],
  providers: [EnrollmentsService, MoodleClient, MoodleUserProvisioningService],
  exports: [EnrollmentsService],
})
export class EnrollmentsModule {}
