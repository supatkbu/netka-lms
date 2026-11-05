import { Body, Injectable, Controller, Get, Patch, Query, Module } from "@nestjs/common";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { IsIn, IsNumber, IsOptional } from "class-validator";
import { Roles } from "../auth/roles.guard";
import { Enrollment } from "../enrollments/enrollment.entity";
import { QuizAttempt } from "../quiz/quiz-attempt.entity";
import { Certificate } from "../certificates/certificate.entity";
import { CourseMeta } from "../courses/course-meta.entity";
import { CoursesModule } from "../courses/courses.module";
import { CoursesService } from "../courses/courses.module";
import { DepartmentModule } from "../department/department.module";
import { DepartmentService } from "../department/department.service";
import { DEPARTMENTS } from "../department/user-department.entity";
import { TeamMembership } from "../team/team-membership.entity";
import { LessonProgress } from "../content/lesson-progress.entity";
import { LearningTimeDaily } from "../content/learning-time-daily.entity";
import { KeycloakAdminModule } from "../common/keycloak/keycloak-admin.module";
import { KeycloakAdminClient, KeycloakUser, displayName } from "../common/keycloak/keycloak-admin.client";
import { EXCLUDED_ANALYTICS_USER_IDS } from "../common/excluded-analytics-users";
import { attemptPassRate, firstAttemptPassRate } from "../common/exam-metrics";
import { activeLearnerIds } from "../common/active-learners";
import { ExecutiveAlertSettings } from "./alert-settings.entity";
import { TeamScoringSettingsModule } from "../team-scoring/team-scoring-settings.module";
import { TeamScoringSettingsService } from "../team-scoring/team-scoring-settings.service";
import {
  AtRiskMemberEntry,
  buildAtRiskMembers,
  computeGroupScore,
  computeMemberWorstStatuses,
} from "../common/member-health";

class UpdateAlertSettingsDto {
  @IsOptional()
  @IsNumber()
  completionRateThreshold?: number;

  @IsOptional()
  @IsNumber()
  passRateThreshold?: number;
}

class UpdateTeamScoringSettingsDto {
  @IsOptional()
  @IsIn(["pass-rate", "deduction", "hybrid"])
  groupScoreModel?: "pass-rate" | "deduction" | "hybrid";

  @IsOptional()
  @IsNumber()
  penaltyAtRisk?: number;

  @IsOptional()
  @IsNumber()
  penaltyUrgent?: number;

  @IsOptional()
  @IsNumber()
  penaltyPerWeek?: number;

  @IsOptional()
  @IsNumber()
  penaltyPerWeekCap?: number;
}

interface Alert {
  severity: "critical" | "warning";
  message: string;
}

export interface ExecutiveSummary {
  completionRate: number;
  learningHours: number;
  skillGapAvg: number;
  trainingRoi: number;
  compliance: number;
  activeLearners: { active: number; total: number };
  mandatoryCompliance: { rate: number; notPassed: number };
  assessmentPassRate: number;
  firstAttemptPassRate: number;
  overdueLearners: number;
  overdueLearnerList: {
    userId: string;
    name: string;
    department?: string;
    managerName?: string;
    // The Keycloak account no longer exists — name comes from the last
    // display name the system recorded for this userId.
    accountDeleted?: boolean;
    // The account is on EXCLUDED_ANALYTICS_USER_IDS: listed here (so no real
    // overdue record is hidden) but not counted by /executive/reports, which
    // is why that page can show one fewer person.
    excludedFromReports?: boolean;
    courses: { courseId: string; title: string; dueDate: string; daysOverdue: number }[];
  }[];
  certification: { active: number; expiring: number; expired: number };
  departmentPerformance: {
    department: string;
    employeeCount: number;
    enrollmentCount: number;
    completionRate: number;
    avgScore: number;
    learningHours: number;
    mandatoryComplianceRate: number;
    // Group Score (TEAM_GROUP_SCORING_DESIGN.md) — same shared
    // classifier/formula as TeamService's own team-level Group Score (see
    // ../common/member-health.ts), rolled up to every real employee in this
    // department instead of one manager's reports. null when nobody in the
    // department has any real mandatory (assigned) course (design doc §7 —
    // not a fake 100).
    groupScore: number | null;
    groupScoreModel: "hybrid";
    passedMemberCount: number;
    mandatoryMemberCount: number;
    atRiskMembers: AtRiskMemberEntry[];
  }[];
  employeeResults: {
    userId: string;
    name: string;
    department?: string;
    managerName?: string;
    coursesAssigned: number;
    coursesPassed: number;
    avgScore: number;
    complianceStatus: "compliant" | "overdue" | "no-mandatory";
  }[];
  managerSummary: {
    managerId: string;
    name: string;
    department?: string;
    teamSize: number;
    teamCompletionRate: number;
    teamComplianceRate: number;
    teamAvgScore: number;
    teamLearningHours: number;
    teamOverdue: number;
    // Group Score — same field set/meaning as departmentPerformance above,
    // scoped to this manager's real reports (TeamMembership) instead of a
    // whole department. Matches exactly what TeamService.getTeamDashboard
    // computes for this same manager when they view their own team.
    groupScore: number | null;
    groupScoreModel: "hybrid";
    passedMemberCount: number;
    mandatoryMemberCount: number;
    atRiskMembers: AtRiskMemberEntry[];
  }[];
  productReadiness: { tag: string; passedCount: number; completionRate: number }[];
  departmentProductMatrix: { department: string; product: string; completionRate: number | null; enrollmentCount: number }[];
  availableProducts: string[];
  monthlyCompletion: { month: string; completionRate: number | null }[];
  trends?: {
    completionRate: number;
    learningHours: number;
    activeLearners: number;
    mandatoryComplianceRate: number;
    assessmentPassRate: number;
  };
  coursePerformance: {
    courseId: string;
    code: string;
    title: string;
    learners: number;
    completionRate: number;
    passRate: number;
  }[];
  learningFunnel: { assigned: number; attempted: number; passed: number };
  alerts: Alert[];
}

const RANGE_DAYS: Record<string, number> = { "last-month": 30, "last-quarter": 90, "last-year": 365 };

function rangeCutoff(dateRange: string): Date | null {
  const d = RANGE_DAYS[dateRange];
  return d ? new Date(Date.now() - d * 24 * 60 * 60 * 1000) : null;
}

const MONTH_NAMES_TH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

function pct(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : Math.round((numerator / denominator) * 1000) / 10;
}

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Enrollment) private enrollmentRepo: Repository<Enrollment>,
    @InjectRepository(QuizAttempt) private attemptRepo: Repository<QuizAttempt>,
    @InjectRepository(Certificate) private certificateRepo: Repository<Certificate>,
    @InjectRepository(CourseMeta) private courseMetaRepo: Repository<CourseMeta>,
    @InjectRepository(ExecutiveAlertSettings) private alertSettingsRepo: Repository<ExecutiveAlertSettings>,
    @InjectRepository(TeamMembership) private teamMembershipRepo: Repository<TeamMembership>,
    @InjectRepository(LessonProgress) private lessonProgressRepo: Repository<LessonProgress>,
    @InjectRepository(LearningTimeDaily) private learningTimeRepo: Repository<LearningTimeDaily>,
    private courses: CoursesService,
    private departments: DepartmentService,
    private keycloakAdmin: KeycloakAdminClient,
    private teamScoringSettings: TeamScoringSettingsService
  ) {}

  async getAlertSettings(): Promise<ExecutiveAlertSettings> {
    const existing = await this.alertSettingsRepo.findOneBy({ id: "global" });
    if (existing) return existing;
    return this.alertSettingsRepo.save(this.alertSettingsRepo.create({ id: "global" }));
  }

  async updateAlertSettings(dto: UpdateAlertSettingsDto): Promise<ExecutiveAlertSettings> {
    const current = await this.getAlertSettings();
    await this.alertSettingsRepo.save({ ...current, ...dto });
    return this.getAlertSettings();
  }

  /**
   * Real aggregation over this app's own data (Enrollment/QuizAttempt/
   * Certificate/UserDepartment/CourseMeta) — no ETL pipeline or external
   * reporting warehouse exists (see CLAUDE.md), so this computes everything
   * in-process from the same Postgres tables the rest of the app writes to.
   * At this app's real scale (dozens/hundreds of rows, not millions) that's
   * a deliberate choice, not a shortcut.
   *
   * Deliberately NOT included here (mockup asked for these, but this app has
   * no data source for any of them): Skill Gap Heatmap (skill_gap table
   * exists but nothing populates it — see skill-gap/skill-gap.service.ts),
   * Business Impact (Win Rate/Bug count/Ticket time — no CRM/ticketing
   * integration), Talent/Succession Readiness (no role/succession model),
   * Training Budget (no finance data anywhere in this system).
   */
  async getExecutiveSummary(
    dateRange: string,
    department?: string,
    product?: string,
    category?: string
  ): Promise<ExecutiveSummary> {
    const cutoff = rangeCutoff(dateRange);
    const windowMs = RANGE_DAYS[dateRange] ? RANGE_DAYS[dateRange] * 24 * 60 * 60 * 1000 : null;
    const prevCutoff = cutoff && windowMs ? new Date(cutoff.getTime() - windowMs) : null;

    const [
      rawEnrollments,
      rawAttempts,
      rawCertificates,
      allCourses,
      rawUserDepts,
      alertSettings,
      rawTeamMemberships,
      keycloakUsers,
      keycloakManagers,
      scoringSettings,
      rawLessonProgress,
      rawLearningTime,
    ] = await Promise.all([
      this.enrollmentRepo.find(),
      this.attemptRepo.find(),
      this.certificateRepo.find(),
      this.courses.listAll(),
      this.departments.listAllUserDepartments(),
      this.getAlertSettings(),
      this.teamMembershipRepo.find(),
      this.keycloakAdmin.listAllUsers().catch(() => []),
      this.keycloakAdmin.listUsersWithRole("manager").catch(() => []),
      this.teamScoringSettings.get(),
      this.lessonProgressRepo.find(),
      this.learningTimeRepo.find(),
    ]);
    // Filtered at the source, before any aggregate below touches them, so
    // every KPI/completion-rate/roster computation in this summary is
    // guaranteed to never see an excluded account — see
    // excluded-analytics-users.ts for who and why.
    const allEnrollments = rawEnrollments.filter((e) => !EXCLUDED_ANALYTICS_USER_IDS.has(e.userId));
    const allAttempts = rawAttempts.filter((a) => !EXCLUDED_ANALYTICS_USER_IDS.has(a.userId));
    const allCertificates = rawCertificates.filter((c) => !EXCLUDED_ANALYTICS_USER_IDS.has(c.userId));
    const allUserDepts = rawUserDepts.filter((u) => !EXCLUDED_ANALYTICS_USER_IDS.has(u.userId));
    const allTeamMemberships = rawTeamMemberships.filter((m) => !EXCLUDED_ANALYTICS_USER_IDS.has(m.userId));
    const keycloakUserById = new Map<string, KeycloakUser>(keycloakUsers.map((u): [string, KeycloakUser] => [u.id, u]));
    const managerIdByEmployee = new Map(allTeamMemberships.map((m) => [m.userId, m.managerId]));

    const deptByUser = new Map(allUserDepts.map((u) => [u.userId, u.department]));
    const rawDeptByUser = new Map(rawUserDepts.map((u) => [u.userId, u.department]));
    // Previously `!department || ...` — when no department filter was
    // selected ("ทั้งหมด"), this let through EVERY enrollment/attempt/
    // certificate row unconditionally, including ones belonging to userIds
    // that were never real tracked employees (no UserDepartment row at all
    // — e.g. leftover test-script data). Requiring deptByUser.has(userId)
    // regardless of whether a specific department is selected means the
    // Executive Dashboard only ever counts data tied to a real, known
    // employee — exactly the "must correspond to real employee/manager
    // data" rule, not just a department narrowing filter.
    const inScope = (userId: string) => deptByUser.has(userId) && (!department || deptByUser.get(userId) === department);

    const courseById = new Map(allCourses.map((c) => [c.courseId, c]));
    const availableProducts = [...new Set(allCourses.map((c) => c.tag).filter((t): t is string => !!t))];
    const productCourseIds = product ? new Set(allCourses.filter((c) => c.tag === product).map((c) => c.courseId)) : null;
    const categoryCourseIds = category
      ? new Set(allCourses.filter((c) => c.category === category).map((c) => c.courseId))
      : null;
    const courseInScope = (courseId: string) =>
      (!productCourseIds || productCourseIds.has(courseId)) && (!categoryCourseIds || categoryCourseIds.has(courseId));

    // --- Group Score inputs (TEAM_GROUP_SCORING_DESIGN.md) — shared by both
    // managerSummary and departmentPerformance below, using the exact same
    // classifier/formula TeamService uses for a manager's own team (see
    // ../common/member-health.ts), so the executive and manager dashboards
    // can never silently disagree on a given team's number. Built from
    // allEnrollments/allAttempts (not the dateRange-scoped `enrollments`/
    // `attempts` below) — same "right now" convention as overdueLearners
    // just above: a team's Group Score shouldn't change just because the
    // executive narrowed the date range to "last month".
    const courseTitleById = new Map(allCourses.map((c) => [c.courseId, c.title]));
    const nameByUserId = new Map<string, string | undefined>(keycloakUsers.map((u): [string, string | undefined] => [u.id, displayName(u)]));
    const failedAttemptsByKey = new Map<string, number>();
    for (const a of allAttempts) {
      if (a.passed) continue;
      const key = `${a.userId}::${a.courseId}`;
      failedAttemptsByKey.set(key, (failedAttemptsByKey.get(key) ?? 0) + 1);
    }
    const buildGroupScoreFor = (memberIds: string[]) => {
      const memberIdSet = new Set(memberIds);
      const scopedAssigned = allEnrollments.filter(
        (e) =>
          memberIdSet.has(e.userId) &&
          e.type === "assigned" &&
          e.status !== "withdrawn" &&
          courseById.has(e.courseId) &&
          courseInScope(e.courseId)
      );
      const worstStatuses = computeMemberWorstStatuses(memberIds, scopedAssigned, courseTitleById, failedAttemptsByKey);
      const score = computeGroupScore(worstStatuses, scoringSettings);
      const atRiskMembers = buildAtRiskMembers(worstStatuses, nameByUserId, scoringSettings);
      return {
        groupScore: score?.groupScore ?? null,
        groupScoreModel: "hybrid" as const,
        passedMemberCount: score?.passedMemberCount ?? 0,
        mandatoryMemberCount: score?.mandatoryMemberCount ?? 0,
        atRiskMembers,
      };
    };

    const enrollments = allEnrollments.filter(
      (e) => inScope(e.userId) && courseInScope(e.courseId) && (!cutoff || e.createdAt >= cutoff)
    );
    const attempts = allAttempts.filter(
      (a) => inScope(a.userId) && courseInScope(a.courseId) && (!cutoff || a.attemptedAt >= cutoff)
    );
    // !c.revoked — a certificate pulled back by an admin/self-service
    // progress reset (see CertificatesService.revokeForCourseReset) no
    // longer represents a real completed certification, so it shouldn't
    // inflate the Executive Dashboard's "certificates issued" KPI. Same
    // exclusion CertificatesService.findForUser already applies to the
    // learner-facing list; this is the org-wide aggregate's equivalent.
    const certificates = allCertificates.filter(
      (c) => !c.revoked && inScope(c.userId) && courseInScope(c.courseId) && (!cutoff || c.issuedAt >= cutoff)
    );

    // Real scalar KPIs for a given (enrollment, attempt) slice — shared by
    // the current period and, when a fixed-length dateRange is active, the
    // immediately preceding period of the same length (for "+4% เทียบ
    // ไตรมาสก่อน"-style deltas). Not computed for dateRange=all — there's no
    // meaningful "previous period" for an unbounded range.
    const summarizeScalars = (enr: Enrollment[], att: QuizAttempt[]) => {
      const passed = enr.filter((e) => e.status === "passed");
      const assigned = enr.filter((e) => e.type === "assigned");
      const assignedPassed = assigned.filter((e) => e.status === "passed");
      return {
        completionRate: pct(passed.length, enr.length),
        learningHours: passed.reduce((s, e) => s + (courseById.get(e.courseId)?.hours ?? 0), 0),
        activeLearners: new Set(enr.map((e) => e.userId)).size,
        mandatoryComplianceRate: pct(assignedPassed.length, assigned.length),
        assessmentPassRate: attemptPassRate(att) ?? 0,
        firstAttemptPassRate: firstAttemptPassRate(att) ?? 0,
      };
    };

    const passedEnrollments = enrollments.filter((e) => e.status === "passed");

    // --- KPI cards ---
    const current = summarizeScalars(enrollments, attempts);
    const completionRate = current.completionRate;
    const learningHours = current.learningHours;

    let trends: ExecutiveSummary["trends"];
    if (cutoff && prevCutoff) {
      const prevEnrollments = allEnrollments.filter(
        (e) => inScope(e.userId) && courseInScope(e.courseId) && e.createdAt >= prevCutoff && e.createdAt < cutoff
      );
      const prevAttempts = allAttempts.filter(
        (a) => inScope(a.userId) && courseInScope(a.courseId) && a.attemptedAt >= prevCutoff && a.attemptedAt < cutoff
      );
      // No real rows in the previous window means no comparable prior
      // period — not "0% back then." Defaulting to 0 made every trend
      // collapse to exactly the current value whenever the org's data
      // doesn't reach back a full period yet, which reads as fabricated
      // growth. Same "no real previous period, no trend" rule as dateRange=all.
      if (prevEnrollments.length > 0 || prevAttempts.length > 0) {
        const prev = summarizeScalars(prevEnrollments, prevAttempts);
        trends = {
          completionRate: Math.round((current.completionRate - prev.completionRate) * 10) / 10,
          learningHours: current.learningHours - prev.learningHours,
          activeLearners: current.activeLearners - prev.activeLearners,
          mandatoryComplianceRate: Math.round((current.mandatoryComplianceRate - prev.mandatoryComplianceRate) * 10) / 10,
          assessmentPassRate: Math.round((current.assessmentPassRate - prev.assessmentPassRate) * 10) / 10,
        };
      }
    }

    // Last 6 calendar months, bucketed by enrollment creation month — real
    // history from the enrollments table itself (not a pre-computed
    // snapshot), independent of the dateRange filter since a 6-month trend
    // needs its own fixed window.
    const scopedAllEnrollments = allEnrollments.filter((e) => inScope(e.userId) && courseInScope(e.courseId));
    const monthlyCompletion: ExecutiveSummary["monthlyCompletion"] = [];
    const nowDate = new Date();
    for (let i = 5; i >= 0; i--) {
      const bucket = new Date(nowDate.getFullYear(), nowDate.getMonth() - i, 1);
      const bucketEnrollments = scopedAllEnrollments.filter((e) => {
        const d = new Date(e.createdAt);
        return d.getFullYear() === bucket.getFullYear() && d.getMonth() === bucket.getMonth();
      });
      const bucketPassed = bucketEnrollments.filter((e) => e.status === "passed");
      monthlyCompletion.push({
        month: MONTH_NAMES_TH[bucket.getMonth()],
        completionRate: bucketEnrollments.length > 0 ? pct(bucketPassed.length, bucketEnrollments.length) : null,
      });
    }

    const enrolledUserIds = new Set(allEnrollments.filter((e) => inScope(e.userId) && courseInScope(e.courseId)).map((e) => e.userId));
    const totalKnownUsers = department
      ? allUserDepts.filter((u) => u.department === department).length
      : allUserDepts.length;
    // "Active" = had learning activity in the selected window (exam attempt, lesson completed,
    // learning time) — the same definition as the reports (common/active-learners.ts). Having an
    // enrolment alone no longer counts. Learning time has no course, so it is left out when a
    // Program/category filter is on (the other two are scoped by course).
    const activityIds = activeLearnerIds(
      {
        attempts: allAttempts.filter((a) => inScope(a.userId) && courseInScope(a.courseId)),
        lessonCompletions: rawLessonProgress.filter((p) => !EXCLUDED_ANALYTICS_USER_IDS.has(p.userId) && inScope(p.userId) && courseInScope(p.courseId)),
        learningTime: product || category ? [] : rawLearningTime.filter((t) => !EXCLUDED_ANALYTICS_USER_IDS.has(t.userId) && inScope(t.userId)),
      },
      cutoff,
      new Date(),
    );
    const activeLearners = { active: activityIds.size, total: Math.max(totalKnownUsers, activityIds.size) };

    const assignedEnrollments = enrollments.filter((e) => e.type === "assigned");
    const assignedPassed = assignedEnrollments.filter((e) => e.status === "passed");
    // notPassed is shown as "N คนยังไม่ผ่าน" (N *people*) — count distinct
    // users, not enrollment rows, same fix as TeamService.getTeamDashboard.
    const notPassedUserIds = new Set(
      assignedEnrollments.filter((e) => e.status !== "passed").map((e) => e.userId)
    );
    const mandatoryCompliance = {
      rate: current.mandatoryComplianceRate,
      notPassed: notPassedUserIds.size,
    };

    // Headline = passed attempts / all attempts (failed retakes count); the
    // first-attempt share is reported separately. See common/exam-metrics.ts.
    const assessmentPassRate = current.assessmentPassRate;
    const firstAttemptPassRateValue = current.firstAttemptPassRate;

    const overdueEnrollments = (
      await this.enrollmentRepo
        .createQueryBuilder("e")
        .where("e.type = :type", { type: "assigned" })
        .andWhere("e.status != :status", { status: "passed" })
        .andWhere("e.dueDate < :today", { today: new Date().toISOString().slice(0, 10) })
        .getMany()
    ).filter(
      (e) =>
        courseInScope(e.courseId) &&
        // Overdue is counted in PEOPLE and never includes accounts kept out of the reports
        // (test accounts), so this card, the alert, the click-through list and the
        // reports page all agree (decision 2026-10-20). People with no department row yet
        // and since-deleted accounts are still listed. A department filter narrows to that
        // department.
        !EXCLUDED_ANALYTICS_USER_IDS.has(e.userId) &&
        (!department || rawDeptByUser.get(e.userId) === department)
    );
    // Display name for userIds Keycloak no longer knows: the newest non-empty
    // name recorded anywhere for that id (enrollment row, team membership,
    // org audit log), never the raw UUID.
    const missingNameIds = [...new Set(overdueEnrollments.map((e) => e.userId))].filter((id) => !keycloakUserById.has(id));
    const recordedNameById = new Map<string, string>();
    for (const e of overdueEnrollments) if (e.userDisplayName && !recordedNameById.has(e.userId)) recordedNameById.set(e.userId, e.userDisplayName);
    for (const m of rawTeamMemberships) if (m.userDisplayName && !recordedNameById.has(m.userId)) recordedNameById.set(m.userId, m.userDisplayName);
    const stillMissing = missingNameIds.filter((id) => !recordedNameById.has(id));
    if (stillMissing.length > 0) {
      const auditRows: { userId: string; name: string }[] = await this.enrollmentRepo.manager
        .query(
          `SELECT DISTINCT ON ("targetUserId") "targetUserId"::text AS "userId", "targetUserDisplayName" AS name
             FROM org_audit_logs
            WHERE "targetUserId"::text = ANY($1) AND COALESCE("targetUserDisplayName", '') <> ''
            ORDER BY "targetUserId", "createdAt" DESC`,
          [stillMissing]
        )
        .catch(() => []);
      for (const r of auditRows) recordedNameById.set(r.userId, r.name);
    }
    // The card reads "N คน" — count distinct people, not enrollment rows
    // (previously one person with 2 overdue courses showed as "2 คน").
    // overdueLearnerList is the exact roster behind that number, so the
    // card's click-through list can never disagree with the count.
    const todayMs = new Date(new Date().toISOString().slice(0, 10)).getTime();
    const overdueByUser = new Map<string, typeof overdueEnrollments>();
    for (const e of overdueEnrollments) {
      if (!overdueByUser.has(e.userId)) overdueByUser.set(e.userId, []);
      overdueByUser.get(e.userId)!.push(e);
    }
    const overdueLearnerList = [...overdueByUser.entries()]
      .map(([userId, rows]) => {
        const kcUser = keycloakUserById.get(userId);
        const managerId = rawTeamMemberships.find((m) => m.userId === userId)?.managerId;
        const managerKcUser = managerId ? keycloakUserById.get(managerId) : undefined;
        return {
          userId,
          name: kcUser ? displayName(kcUser) : recordedNameById.get(userId) ?? "ไม่ทราบชื่อ",
          accountDeleted: !kcUser,
          excludedFromReports: EXCLUDED_ANALYTICS_USER_IDS.has(userId),
          department: rawDeptByUser.get(userId),
          managerName: managerKcUser ? displayName(managerKcUser) : undefined,
          courses: rows
            .map((e) => ({
              courseId: e.courseId,
              title: courseById.get(e.courseId)?.title ?? `รายวิชา #${e.courseId}`,
              dueDate: String(e.dueDate).slice(0, 10),
              daysOverdue: Math.max(1, Math.round((todayMs - new Date(String(e.dueDate).slice(0, 10)).getTime()) / 86_400_000)),
            }))
            .sort((a, b) => b.daysOverdue - a.daysOverdue),
        };
      })
      .sort((a, b) => b.courses[0].daysOverdue - a.courses[0].daysOverdue || a.name.localeCompare(b.name));
    const overdueLearners = overdueLearnerList.length;

    // Certification expiry — same 3-month validity rule as the certificates page.
    const now = Date.now();
    const in30Days = now + 30 * 24 * 60 * 60 * 1000;
    const THREE_MONTHS_MS = 90 * 24 * 60 * 60 * 1000;
    let certActive = 0;
    let certExpiring = 0;
    let certExpired = 0;
    for (const c of certificates) {
      const expiresAt = new Date(c.issuedAt).getTime() + THREE_MONTHS_MS;
      if (expiresAt < now) certExpired++;
      else if (expiresAt <= in30Days) certExpiring++;
      else certActive++;
    }

    // --- Department Performance ranking ---
    const departmentPerformance = DEPARTMENTS.filter((d) => !department || d === department)
      .map((d) => {
        const deptUserIds = new Set(allUserDepts.filter((u) => u.department === d).map((u) => u.userId));
        const deptEnrollments = enrollments.filter((e) => deptUserIds.has(e.userId));
        const deptPassed = deptEnrollments.filter((e) => e.status === "passed");
        const deptAttempts = attempts.filter((a) => deptUserIds.has(a.userId));
        const avgScore = deptAttempts.length
          ? Math.round((deptAttempts.reduce((s, a) => s + a.score, 0) / deptAttempts.length) * 10) / 10
          : 0;
        const deptAssigned = deptEnrollments.filter((e) => e.type === "assigned");
        const deptAssignedPassed = deptAssigned.filter((e) => e.status === "passed");
        return {
          department: d,
          employeeCount: deptUserIds.size,
          enrollmentCount: deptEnrollments.length,
          completionRate: pct(deptPassed.length, deptEnrollments.length),
          avgScore,
          // Real attempt count behind avgScore — lets the frontend show
          // "ยังไม่มีข้อมูล" instead of a bare "0" when nobody in this
          // department has attempted a quiz yet (0 attempts and "everyone
          // scored 0" would otherwise render identically).
          attemptCount: deptAttempts.length,
          learningHours: deptPassed.reduce((s, e) => s + (courseById.get(e.courseId)?.hours ?? 0), 0),
          mandatoryComplianceRate: pct(deptAssignedPassed.length, deptAssigned.length),
          // Real assigned(mandatory)-enrollment count behind
          // mandatoryComplianceRate — same reasoning: 0% because nothing is
          // assigned yet vs 0% because assigned courses were failed are
          // very different facts, and pct() alone can't tell them apart
          // (denominator 0 also returns 0).
          assignedCount: deptAssigned.length,
          ...buildGroupScoreFor([...deptUserIds]),
        };
      })
      // Real employees in the department show even at 0 activity (an
      // executive needs to see a quiet department, not just active ones) —
      // only drops departments with literally no UserDepartment rows yet.
      .filter((d) => d.employeeCount > 0)
      .sort((a, b) => b.completionRate - a.completionRate);

    // --- Employee Results (per-employee learning/exam results) ---
    // Real per-employee rollup over the same in-scope enrollments/attempts
    // used everywhere above — names come from Keycloak (the only real user
    // directory this app has), department from UserDepartment, manager link
    // from TeamMembership. Filtered to the same `inScope`/`courseInScope`
    // gates as the rest of this summary so the department/product filters
    // apply consistently here too.
    const employeeResults = allUserDepts
      .filter((u) => inScope(u.userId))
      .map((u) => {
        const userEnrollments = enrollments.filter((e) => e.userId === u.userId);
        const userAssigned = userEnrollments.filter((e) => e.type === "assigned");
        const userAssignedPassed = userAssigned.filter((e) => e.status === "passed");
        const userAttempts = attempts.filter((a) => a.userId === u.userId);
        const avgScore = userAttempts.length
          ? Math.round((userAttempts.reduce((s, a) => s + a.score, 0) / userAttempts.length) * 10) / 10
          : 0;
        const overdueCount = userAssigned.filter(
          (e) => e.status !== "passed" && e.dueDate && new Date(e.dueDate) < new Date()
        ).length;
        const complianceStatus: "compliant" | "overdue" | "no-mandatory" =
          userAssigned.length === 0 ? "no-mandatory" : overdueCount > 0 ? "overdue" : "compliant";
        const kcUser = keycloakUserById.get(u.userId);
        const managerId = managerIdByEmployee.get(u.userId);
        const managerKcUser = managerId ? keycloakUserById.get(managerId) : undefined;
        return {
          userId: u.userId,
          name: displayName(kcUser),
          department: u.department,
          managerName: managerKcUser ? displayName(managerKcUser) : undefined,
          coursesAssigned: userAssigned.length,
          coursesPassed: userAssignedPassed.length,
          avgScore,
          complianceStatus,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    // --- Manager Summary ---
    // Real managers = users holding the Keycloak "manager" realm role (not
    // just whoever happens to have a report assigned yet) — an executive
    // needs to see every manager, including ones with an empty team so far.
    // Team membership/size comes from TeamMembership (the real reporting-line
    // table — see team-membership.entity.ts).
    const managerSummary = keycloakManagers
      .map((mgr) => {
        const teamUserIds = new Set(
          allTeamMemberships.filter((m) => m.managerId === mgr.id).map((m) => m.userId)
        );
        const teamEnrollments = enrollments.filter((e) => teamUserIds.has(e.userId));
        const teamPassed = teamEnrollments.filter((e) => e.status === "passed");
        const teamAssigned = teamEnrollments.filter((e) => e.type === "assigned");
        const teamAssignedPassed = teamAssigned.filter((e) => e.status === "passed");
        const teamAttempts = attempts.filter((a) => teamUserIds.has(a.userId));
        const teamAvgScore = teamAttempts.length
          ? Math.round((teamAttempts.reduce((s, a) => s + a.score, 0) / teamAttempts.length) * 10) / 10
          : 0;
        const teamOverdue = teamAssigned.filter(
          (e) => e.status !== "passed" && e.dueDate && new Date(e.dueDate) < new Date()
        ).length;
        // The team's department, not the manager's own — a manager's
        // personal org placement (e.g. pimjai/kittipong both being
        // "Management") has nothing to do with which department their
        // reports actually belong to, and labeling the team with the
        // manager's own department here made pimjai's all-Engineer team
        // display as "Sales" (her old personal department) and kittipong's
        // all-Sales team display with no department at all. Majority vote
        // over real reports handles the mixed-department case without
        // requiring every team to be homogeneous.
        const teamDeptCounts = new Map<string, number>();
        for (const uid of teamUserIds) {
          const d = deptByUser.get(uid);
          if (d) teamDeptCounts.set(d, (teamDeptCounts.get(d) ?? 0) + 1);
        }
        const dept = [...teamDeptCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
        return {
          managerId: mgr.id,
          name: displayName(mgr),
          department: dept,
          teamSize: teamUserIds.size,
          teamCompletionRate: pct(teamPassed.length, teamEnrollments.length),
          teamComplianceRate: pct(teamAssignedPassed.length, teamAssigned.length),
          teamAvgScore,
          teamLearningHours: teamPassed.reduce((s, e) => s + (courseById.get(e.courseId)?.hours ?? 0), 0),
          teamOverdue,
          ...buildGroupScoreFor([...teamUserIds]),
        };
      })
      .filter((m) => !department || m.department === department)
      .sort((a, b) => b.teamSize - a.teamSize);

    // --- Product Knowledge Readiness (grouped by CourseMeta.tag) ---
    const tags = [...new Set(allCourses.map((c) => c.tag).filter((t): t is string => !!t))];
    const productReadiness = tags
      .map((tag) => {
        const tagCourseIds = new Set(allCourses.filter((c) => c.tag === tag).map((c) => c.courseId));
        const tagEnrollments = enrollments.filter((e) => tagCourseIds.has(e.courseId));
        const tagPassed = tagEnrollments.filter((e) => e.status === "passed");
        // passedCount is shown as "N คนผ่าน" (N *people*), but one product
        // tag spans multiple courses so a person can contribute several
        // passed enrollment rows — count distinct users, not rows.
        const passedUserCount = new Set(tagPassed.map((e) => e.userId)).size;
        return { tag, passedCount: passedUserCount, completionRate: pct(tagPassed.length, tagEnrollments.length) };
      })
      .filter((p) => p.passedCount > 0 || p.completionRate > 0)
      .sort((a, b) => b.completionRate - a.completionRate);

    // --- Department x Product completion matrix (heatmap) ---
    // Same real enrollment/department/tag data as departmentPerformance and
    // productReadiness above, just cross-tabulated — so "which department
    // is behind on which specific product" doesn't require manually
    // toggling both filters one at a time to find out. Collapses to just
    // the filtered department/product the same way departmentPerformance
    // does above when either filter is already set. completionRate is null
    // (not 0) when a cell has zero enrollments — same "no data" vs "real
    // zero" distinction used everywhere else in this summary.
    const departmentProductMatrix = DEPARTMENTS.filter((d) => !department || d === department).flatMap((d) => {
      const deptUserIds = new Set(allUserDepts.filter((u) => u.department === d).map((u) => u.userId));
      if (deptUserIds.size === 0) return [];
      return tags
        .filter((t) => !product || t === product)
        .map((tag) => {
          const tagCourseIds = new Set(allCourses.filter((c) => c.tag === tag).map((c) => c.courseId));
          const cellEnrollments = enrollments.filter((e) => deptUserIds.has(e.userId) && tagCourseIds.has(e.courseId));
          const cellPassed = cellEnrollments.filter((e) => e.status === "passed");
          return {
            department: d,
            product: tag,
            completionRate: cellEnrollments.length > 0 ? pct(cellPassed.length, cellEnrollments.length) : null,
            enrollmentCount: cellEnrollments.length,
          };
        });
    });

    // --- Course Performance table ---
    // Withdrawn enrollments excluded here — includes real self-withdrawals
    // but also rows the system force-withdraws when their courseId no
    // longer resolves to a real course (stale-page submissions against a
    // since-deleted Moodle course). Those leave courseById.get(courseId)
    // undefined, which without this filter surfaced as garbage rows in this
    // table showing the raw courseId (e.g. "110") with title "-".
    const activeEnrollments = enrollments.filter((e) => e.status !== "withdrawn");
    const courseIdsWithActivity = new Set(activeEnrollments.map((e) => e.courseId));
    const coursePerformance = [...courseIdsWithActivity]
      .map((courseId) => {
        const course = courseById.get(courseId);
        const courseEnrollments = activeEnrollments.filter((e) => e.courseId === courseId);
        const coursePassed = courseEnrollments.filter((e) => e.status === "passed");
        const courseAttempts = attempts.filter((a) => a.courseId === courseId);
        return {
          courseId,
          code: course?.code ?? courseId,
          title: course?.title ?? "-",
          learners: new Set(courseEnrollments.map((e) => e.userId)).size,
          completionRate: pct(coursePassed.length, courseEnrollments.length),
          passRate: pct(courseAttempts.filter((a) => a.passed).length, courseAttempts.length),
        };
      })
      .sort((a, b) => b.learners - a.learners);

    // --- Learning Progress Funnel ---
    // Real 3-stage funnel: Assigned (enrollment created) -> Attempted (at
    // least one quiz attempt) -> Passed. The mockup's 5-stage version
    // ("Started"/"Completed" as separate steps, "Applied to Work") has no
    // real signal in this system — there's no lesson-progress tracking
    // independent of the quiz-pass event, and no post-training performance
    // data — so those steps aren't fabricated here.
    const attemptedUserCourse = new Set(attempts.map((a) => `${a.userId}::${a.courseId}`));
    const learningFunnel = {
      assigned: enrollments.length,
      attempted: enrollments.filter((e) => attemptedUserCourse.has(`${e.userId}::${e.courseId}`)).length,
      passed: passedEnrollments.length,
    };

    // --- Executive Alerts (computed from the real aggregates above) ---
    const alerts: Alert[] = [];
    if (overdueLearners > 0) {
      alerts.push({ severity: "critical", message: `พนักงาน ${overdueLearners} คนเรียนรายวิชาบังคับเกินกำหนด` });
    }
    if (certExpiring > 0) {
      alerts.push({ severity: "warning", message: `ใบรับรอง ${certExpiring} ใบจะหมดอายุภายใน 30 วัน` });
    }
    for (const d of departmentPerformance) {
      if (d.enrollmentCount >= 3 && d.completionRate < alertSettings.completionRateThreshold) {
        alerts.push({ severity: "warning", message: `ทีม ${d.department} มี Completion Rate ต่ำกว่าเป้าหมาย (${d.completionRate}%)` });
      }
    }
    for (const c of coursePerformance) {
      if (c.learners >= 3 && c.passRate > 0 && c.passRate < alertSettings.passRateThreshold) {
        alerts.push({ severity: "critical", message: `รายวิชา ${c.code} มีอัตราสอบไม่ผ่านสูง (ผ่าน ${c.passRate}%)` });
      }
    }

    return {
      completionRate,
      learningHours,
      skillGapAvg: 0,
      trainingRoi: 0,
      compliance: mandatoryCompliance.rate,
      activeLearners,
      mandatoryCompliance,
      assessmentPassRate,
      firstAttemptPassRate: firstAttemptPassRateValue,
      overdueLearners,
      overdueLearnerList,
      certification: { active: certActive, expiring: certExpiring, expired: certExpired },
      departmentPerformance,
      employeeResults,
      managerSummary,
      productReadiness,
      departmentProductMatrix,
      availableProducts,
      monthlyCompletion,
      trends,
      coursePerformance,
      learningFunnel,
      alerts,
    };
  }
}

// GET /dashboard/executive — matches API Spec: /api/dashboard/executive
@Controller("dashboard")
export class DashboardController {
  constructor(
    private readonly service: DashboardService,
    private readonly teamScoringSettings: TeamScoringSettingsService
  ) {}

  @Get("executive")
  @Roles("executive", "admin")
  executive(
    @Query("dateRange") dateRange: string,
    @Query("department") department?: string,
    @Query("product") product?: string,
    @Query("category") category?: string
  ) {
    return this.service.getExecutiveSummary(dateRange, department, product, category);
  }

  @Get("alert-settings")
  @Roles("executive", "admin")
  getAlertSettings() {
    return this.service.getAlertSettings();
  }

  @Patch("alert-settings")
  @Roles("executive", "admin")
  updateAlertSettings(@Body() dto: UpdateAlertSettingsDto) {
    return this.service.updateAlertSettings(dto);
  }

  // Group Score formula weights (TEAM_GROUP_SCORING_DESIGN.md §5.4/§8.2) —
  // same admin-editable, no-redeploy-needed pattern as alert-settings above,
  // in its own settings table (see ../team-scoring/team-scoring-settings.entity.ts)
  // since TeamService also reads it for a manager's own team Group Score.
  @Get("team-scoring-settings")
  @Roles("executive", "admin")
  getTeamScoringSettings() {
    return this.teamScoringSettings.get();
  }

  @Patch("team-scoring-settings")
  @Roles("executive", "admin")
  updateTeamScoringSettings(@Body() dto: UpdateTeamScoringSettingsDto) {
    return this.teamScoringSettings.update(dto);
  }
}

@Module({
  imports: [
    TypeOrmModule.forFeature([Enrollment, QuizAttempt, Certificate, CourseMeta, ExecutiveAlertSettings, TeamMembership, LessonProgress, LearningTimeDaily]),
    CoursesModule,
    DepartmentModule,
    KeycloakAdminModule,
    TeamScoringSettingsModule,
  ],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
