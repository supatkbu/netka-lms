import { Controller, Get, Injectable, Module } from "@nestjs/common";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { In, Repository } from "typeorm";
import { Roles } from "../auth/roles.guard";
import { Enrollment } from "../enrollments/enrollment.entity";
import { EnrollmentRequest } from "../team/enrollment-request.entity";
import { TeamMembership } from "../team/team-membership.entity";
import { PracticalAttempt } from "../practical/practical-attempt.entity";
import { Program } from "../programs/program.entity";
import { LearningTrack } from "../programs/learning-track.entity";
import { DiscussionTopic } from "../discussion/discussion-topic.entity";
import { DataSubjectRequest } from "../pdpa/data-subject-request.entity";
import { CoursesModule, CoursesService } from "../courses/courses.module";
import { KeycloakAdminModule } from "../common/keycloak/keycloak-admin.module";
import { KeycloakAdminClient, displayName } from "../common/keycloak/keycloak-admin.client";
import { EXCLUDED_ANALYTICS_USER_IDS } from "../common/excluded-analytics-users";
import {
  AdminOverview, OverviewUser, countOverduePeople, countTopicsOverSla, findDuplicateUsers, findEmployeesWithoutManager,
  findProgramsWithoutCourses, findTracksWithMissingCodes, findUnflaggedTestAccounts, findUsersWithoutCourses, pipelineCounts,
} from "./admin-overview.logic";

// Read-only. Backs the v2 admin home ("งานของแอดมินวันนี้"): the work queue, the
// data-health checks and the course production pipeline, all computed here so
// the page never re-derives them in the browser. It changes no data.
@Injectable()
export class AdminOverviewService {
  constructor(
    @InjectRepository(Enrollment) private enrollmentRepo: Repository<Enrollment>,
    @InjectRepository(EnrollmentRequest) private requestRepo: Repository<EnrollmentRequest>,
    @InjectRepository(TeamMembership) private membershipRepo: Repository<TeamMembership>,
    @InjectRepository(PracticalAttempt) private practicalRepo: Repository<PracticalAttempt>,
    @InjectRepository(Program) private programRepo: Repository<Program>,
    @InjectRepository(LearningTrack) private trackRepo: Repository<LearningTrack>,
    @InjectRepository(DiscussionTopic) private topicRepo: Repository<DiscussionTopic>,
    @InjectRepository(DataSubjectRequest) private pdpaRepo: Repository<DataSubjectRequest>,
    private courses: CoursesService,
    private keycloak: KeycloakAdminClient,
  ) {}

  async getOverview(now = new Date()): Promise<AdminOverview> {
    const [courses, kcUsers, admins, executives, enrollments, memberships, programs, tracks, topics, pendingRequests, practicalToReview, pendingPdpa] =
      await Promise.all([
        this.courses.listAll(),
        this.keycloak.listAllUsers(),
        this.keycloak.listUsersWithRole("admin").catch(() => []),
        this.keycloak.listUsersWithRole("executive").catch(() => []),
        this.enrollmentRepo.find({ select: { userId: true, type: true, status: true, dueDate: true } }),
        this.membershipRepo.find({ select: { userId: true } }),
        this.programRepo.find(),
        this.trackRepo.find(),
        this.topicRepo.find({ select: { status: true, replyCount: true, createdAt: true } }),
        this.requestRepo.count({ where: { status: "pending" } }),
        this.practicalRepo.count({ where: { status: "submitted" } }),
        this.pdpaRepo.count({ where: { status: In(["pending", "in_progress"]) } }),
      ]);

    const enabled: OverviewUser[] = kcUsers
      .filter((u) => u.enabled !== false)
      .map((u) => ({ id: u.id, username: u.username, email: u.email, name: displayName(u) ?? u.username }));
    // Learners = enabled accounts that are not admin/executive-only and not kept out of reports.
    const nonLearner = new Set([...admins, ...executives].map((u) => u.id));
    const employees = enabled.filter((u) => !nonLearner.has(u.id) && !EXCLUDED_ANALYTICS_USER_IDS.has(u.id));

    const enrolled = new Set(enrollments.filter((e) => e.status !== "withdrawn").map((e) => e.userId));
    const today = now.toISOString().slice(0, 10);

    return {
      generatedAt: now.toISOString(),
      queue: {
        overduePeople: countOverduePeople(enrollments, EXCLUDED_ANALYTICS_USER_IDS, today),
        topicsOverSla: countTopicsOverSla(topics, now),
        usersWithoutCourses: findUsersWithoutCourses(employees, enrolled).length,
        draftCourses: courses.filter((c: any) => c.status === "draft").length,
        pendingEnrollmentRequests: pendingRequests,
        practicalToReview,
        pendingPdpaRequests: pendingPdpa,
      },
      health: {
        duplicateUsers: findDuplicateUsers(enabled),
        unflaggedTestAccounts: findUnflaggedTestAccounts(enabled, EXCLUDED_ANALYTICS_USER_IDS),
        programsWithoutCourses: findProgramsWithoutCourses(programs, courses as any[]),
        tracksWithMissingCodes: findTracksWithMissingCodes(tracks, courses.map((c: any) => c.code).filter(Boolean)),
        employeesWithoutManager: findEmployeesWithoutManager(employees, new Set(memberships.map((m) => m.userId))).map((e) => ({ userId: e.id, name: e.name })),
      },
      pipeline: pipelineCounts(courses as any[]),
    };
  }
}

@Controller("admin/overview")
export class AdminOverviewController {
  constructor(private readonly service: AdminOverviewService) {}

  @Get()
  @Roles("admin")
  get() {
    return this.service.getOverview();
  }
}

@Module({
  imports: [
    TypeOrmModule.forFeature([Enrollment, EnrollmentRequest, TeamMembership, PracticalAttempt, Program, LearningTrack, DiscussionTopic, DataSubjectRequest]),
    CoursesModule,
    KeycloakAdminModule,
  ],
  controllers: [AdminOverviewController],
  providers: [AdminOverviewService],
})
export class AdminOverviewModule {}
