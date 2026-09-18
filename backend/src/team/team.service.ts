import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectDataSource, InjectRepository } from "@nestjs/typeorm";
import { DataSource, EntityManager, Repository } from "typeorm";
import { TeamMembership } from "./team-membership.entity";
import { EnrollmentRequest } from "./enrollment-request.entity";
import { Enrollment } from "../enrollments/enrollment.entity";
import { EnrollmentsService } from "../enrollments/enrollments.service";
import { QuizAttempt } from "../quiz/quiz-attempt.entity";
import { CoursesService } from "../courses/courses.module";
import { ContentService } from "../content/content.service";
import { displayName, KeycloakAdminClient } from "../common/keycloak/keycloak-admin.client";
import { AuditService } from "../audit/audit.service";
import { DepartmentService } from "../department/department.service";
import { ProgressService } from "../progress/progress.service";
import { TeamScoringSettingsService } from "../team-scoring/team-scoring-settings.service";
import { PermissionsService } from "../permissions/permissions.service";
import { AiProviderFactory } from "../ai/ai-provider.factory";
import {
  AtRiskMemberEntry,
  HEALTH_RANK,
  MemberHealth,
  buildAtRiskMembers,
  classifyHealth as classifyMemberHealth,
  computeGroupScore,
  computeMemberWorstStatuses,
  isOverdue as isMemberOverdue,
  penaltyForMember,
} from "../common/member-health";

interface Alert {
  severity: "critical" | "warning";
  message: string;
}

// Re-exported for any code that still imports MemberHealth from here — the
// real definition now lives in ../common/member-health.ts (see its header
// comment for why: this classifier is shared with DashboardService's Group
// Score and must not drift into a second implementation).
export type { MemberHealth };

export interface TeamDashboardSummary {
  teamSize: number;
  members: { userId: string; userDisplayName?: string; position?: string }[];
  completionRate: number;
  activeLearners: number;
  overdueCount: number;
  mandatoryCompliance: { rate: number; notPassed: number };
  avgScore: number;
  learningHours: number;
  availableProducts: { code: string; title: string }[];
  monthlyCompletion: { month: string; completionRate: number | null }[];
  trends?: {
    completionRate: number;
    learningHours: number;
    activeLearners: number;
    mandatoryComplianceRate: number;
    avgScore: number;
  };
  skillCoverage: { skillTag: string; coveragePct: number; membersCovered: number }[];
  productReadiness: { tag: string; passedCount: number; completionRate: number }[];
  learningFunnel: { assigned: number; attempted: number; passed: number };
  healthSummary: Record<MemberHealth, number>;
  // Group Score (TEAM_GROUP_SCORING_DESIGN.md) — same formula/settings the
  // executive sees for this manager's team in managerSummary[], so the two
  // dashboards can never disagree on this team's number. null when nobody on
  // the team has any real mandatory (assigned) course at all (see design
  // doc §7 edge case — not a fake 100).
  groupScore: number | null;
  groupScoreModel: "hybrid";
  passedMemberCount: number; // formula A numerator — "X" of "X/Y คนผ่านครบ"
  mandatoryMemberCount: number; // formula A denominator — "Y" of "X/Y คนผ่านครบ"
  // Bounded (top 10) — names visible here because this whole endpoint is
  // already scoped to the calling manager's own team (see
  // TeamController.assertIsThisManager). Do NOT surface this on any
  // employee/profile-facing endpoint.
  atRiskMembers: AtRiskMemberEntry[];
  individualProgress: {
    enrollmentId: string;
    userId: string;
    userDisplayName?: string;
    position?: string;
    courseId: string;
    courseCode: string;
    courseTitle: string;
    progressPercent: number;
    weightedOverallProgress: number;
    latestScore?: number;
    passScore?: number;
    dueDate?: string;
    type: "self" | "assigned";
    status: "overdue" | "in-progress" | "passed";
    health: MemberHealth;
    // "เกินกำหนด/สอบตกครั้งนี้ทำให้ทีมเสียไป N คะแนน" — same per-member
    // penalty formula as Group Score, applied to THIS row's own
    // health/dueDate. Only set for at-risk/urgent rows (design doc §5.3
    // point 3); undefined for normal/watch rows, which cost the team
    // nothing.
    pointsLost?: number;
    totalAttempts: number;
    attemptsPassed: number;
    attemptsFailed: number;
    resetCount: number;
    updatedAt: Date;
  }[];
  alerts: Alert[];
  pendingRequests: {
    requestId: string;
    userId: string;
    userDisplayName?: string;
    courseId: string;
    courseCode: string;
    courseTitle: string;
    reason?: string;
    requestedAt: Date;
  }[];
}

const MONTH_NAMES_TH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const RANGE_DAYS: Record<string, number> = { "last-month": 30, "last-quarter": 90, "last-year": 365 };

function pct(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : Math.round((numerator / denominator) * 1000) / 10;
}

function rangeCutoff(dateRange: string): Date | null {
  const d = RANGE_DAYS[dateRange];
  return d ? new Date(Date.now() - d * 24 * 60 * 60 * 1000) : null;
}

@Injectable()
export class TeamService {
  constructor(
    @InjectRepository(TeamMembership) private membershipRepo: Repository<TeamMembership>,
    @InjectRepository(EnrollmentRequest) private requestRepo: Repository<EnrollmentRequest>,
    @InjectRepository(QuizAttempt) private attemptRepo: Repository<QuizAttempt>,
    private enrollments: EnrollmentsService,
    private courses: CoursesService,
    private content: ContentService,
    private keycloakAdmin: KeycloakAdminClient,
    private audit: AuditService,
    private departments: DepartmentService,
    private progress: ProgressService,
    private teamScoringSettings: TeamScoringSettingsService,
    private permissions: PermissionsService,
    @InjectDataSource() private dataSource: DataSource
  ) {}

  // --- Team membership (org-chart stand-in, see team-membership.entity.ts) ---

  // Same rationale as DepartmentService.assertRealUser — a typo'd userId/
  // managerId/mentorId here previously saved silently and only surfaced
  // later as an unresolvable "-" name with no indication of what went wrong.
  private async assertRealUsers(ids: string[]): Promise<void> {
    const users = await this.keycloakAdmin.listAllUsers();
    const missing = ids.filter((id) => !users.some((u) => u.id === id));
    if (missing.length > 0) {
      throw new BadRequestException(`ไม่พบผู้ใช้นี้ใน Keycloak: ${missing.join(", ")} — กรุณาตรวจสอบ Keycloak user id ให้ถูกต้อง`);
    }
  }

  // `manager` (an active TypeORM transaction's EntityManager) is optional and
  // only ever passed by appointManagerWithReports() below, so it can reuse
  // this exact create/save logic for several employees at once inside a
  // single all-or-nothing DB transaction instead of duplicating it. Every
  // existing caller (the admin "หัวหน้างาน/Mentor" form via TeamController)
  // omits it and keeps writing straight through the module-level repo,
  // unaffected.
  async setMembership(
    userId: string,
    managerId: string,
    position?: string,
    userDisplayName?: string,
    managerDisplayName?: string,
    mentorId?: string,
    mentorDisplayName?: string,
    changedBy?: string,
    changedByDisplayName?: string,
    manager?: EntityManager
  ): Promise<TeamMembership> {
    const repo = manager ? manager.getRepository(TeamMembership) : this.membershipRepo;
    await this.assertRealUsers([userId, managerId, ...(mentorId ? [mentorId] : [])]);
    const existing = await repo.findOneBy({ userId });
    const saved = await repo.save(
      repo.create({
        userId,
        managerId,
        position,
        userDisplayName,
        managerDisplayName,
        mentorId,
        mentorDisplayName,
      })
    );
    if (changedBy) {
      await Promise.all([
        this.audit.record({
          targetUserId: userId,
          targetUserDisplayName: userDisplayName,
          field: "managerId",
          oldValue: existing?.managerId,
          newValue: managerId,
          changedBy,
          changedByDisplayName,
        }),
        this.audit.record({
          targetUserId: userId,
          targetUserDisplayName: userDisplayName,
          field: "mentorId",
          oldValue: existing?.mentorId,
          newValue: mentorId,
          changedBy,
          changedByDisplayName,
        }),
        this.audit.record({
          targetUserId: userId,
          targetUserDisplayName: userDisplayName,
          field: "position",
          oldValue: existing?.position,
          newValue: position,
          changedBy,
          changedByDisplayName,
        }),
      ]);
    }
    return saved;
  }

  // Atomic "แต่งตั้งเป็นหัวหน้างาน" workflow — fixes the real data-model gap
  // where "is this person a manager" actually depended on TWO disconnected
  // things (a Keycloak realm-role change via PermissionsService.
  // setUserRoleTier, and having >=1 TeamMembership row pointing managerId at
  // them, which is the only thing listManagers() above — and therefore
  // every "pick a manager" dropdown in the app — actually reads). An admin
  // could previously set the role tier alone, or type a job-title label into
  // UserDepartment.position, and the person would never appear as a manager
  // anywhere. This composes both steps into one call instead of 3 separate
  // form boxes an admin could forget to fill in together.
  //
  // Ordering matters: the Keycloak role-tier change runs FIRST and outside
  // any Postgres transaction (a real external side-effect that can't be
  // rolled back by one) — if it fails, nothing else has been touched, so
  // there's no half-applied state yet. Every report's TeamMembership row is
  // then written in a single all-or-nothing DB transaction (reusing
  // setMembership's own create/save/audit logic via its `manager` param,
  // see above) — either every selected report gets pointed at the new
  // manager, or none do. If that second step fails after the first already
  // succeeded, the resulting half-applied state (role set, reports not
  // assigned — the exact bug this feature exists to prevent) is surfaced
  // explicitly in the thrown error rather than silently swallowed, so the
  // caller knows exactly which half went through and can retry just the
  // report assignment via the existing manual "หัวหน้างาน (Manager ID)" form.
  async appointManagerWithReports(
    managerId: string,
    managerDisplayName: string | undefined,
    reportUserIds: string[],
    changedBy: string,
    changedByDisplayName?: string
  ): Promise<{ managerId: string; managerDisplayName?: string; reports: TeamMembership[] }> {
    if (!reportUserIds || reportUserIds.length === 0) {
      throw new BadRequestException(
        'ต้องเลือกลูกทีมอย่างน้อย 1 คน — แต่งตั้งเป็นหัวหน้างานโดยไม่มีลูกทีมจะทำให้คนนี้ไม่ปรากฏในรายชื่อ "หัวหน้างาน" ที่ใดในระบบเลย'
      );
    }
    const uniqueReportIds = Array.from(new Set(reportUserIds));
    if (uniqueReportIds.includes(managerId)) {
      throw new BadRequestException("ไม่สามารถกำหนดให้ผู้ใช้เป็นลูกทีมของตัวเองได้");
    }
    await this.assertRealUsers([managerId, ...uniqueReportIds]);

    try {
      await this.permissions.setUserRoleTier(managerId, "manager", changedBy, changedByDisplayName, managerDisplayName);
    } catch (err) {
      throw new BadRequestException(
        `ตั้งบทบาท "หัวหน้างาน" ใน Keycloak ไม่สำเร็จ: ${err instanceof Error ? err.message : String(err)} — ยังไม่มีการเปลี่ยนแปลงใดๆ กับลูกทีม กรุณาลองใหม่`
      );
    }

    try {
      const reports = await this.dataSource.transaction(async (manager) => {
        const saved: TeamMembership[] = [];
        for (const reportUserId of uniqueReportIds) {
          const repo = manager.getRepository(TeamMembership);
          const existing = await repo.findOneBy({ userId: reportUserId });
          const row = await this.setMembership(
            reportUserId,
            managerId,
            existing?.position,
            existing?.userDisplayName,
            managerDisplayName,
            existing?.mentorId,
            existing?.mentorDisplayName,
            changedBy,
            changedByDisplayName,
            manager
          );
          saved.push(row);
        }
        return saved;
      });
      return { managerId, managerDisplayName, reports };
    } catch (err) {
      // The Keycloak role change above already went through and can't be
      // undone here — say so explicitly rather than reporting a generic
      // failure that would leave the caller unsure whether the role change
      // also failed.
      throw new BadRequestException(
        `ตั้งบทบาท "หัวหน้างาน" ใน Keycloak สำเร็จแล้ว แต่กำหนดลูกทีมไม่สำเร็จ: ${err instanceof Error ? err.message : String(err)} — กรุณากำหนดลูกทีมผ่านฟอร์ม "หัวหน้างาน (Manager ID)" ด้านล่างเพื่อให้ครบตามที่ตั้งใจ`
      );
    }
  }

  getMembership(userId: string): Promise<TeamMembership | null> {
    return this.membershipRepo.findOneBy({ userId });
  }

  listAllMemberships(): Promise<TeamMembership[]> {
    return this.membershipRepo.find();
  }

  async listTeam(managerId: string): Promise<TeamMembership[]> {
    const rows = await this.membershipRepo.findBy({ managerId });
    return this.withDeptPosition(rows);
  }

  // Position can be set via either "กำหนดแผนกพนักงาน" (UserDepartment) or
  // "กำหนดหัวหน้างาน" (TeamMembership) — this bulk-read path previously only
  // ever returned TeamMembership.position, so an admin editing position
  // through the department/position form (the one actually labeled
  // "ตำแหน่ง") left every manager-facing list (team dashboard, IDP/feedback
  // team views) stuck showing the old value until the "หัวหน้างาน/Mentor"
  // form was also re-saved. UserDepartment wins when both are set — it's
  // the dedicated position field; TeamMembership.position is a secondary
  // input tucked into the manager-assignment form. Matches the same
  // priority ProfileService.getSummary uses for an employee's own profile.
  //
  // Also backfills userDisplayName from Keycloak when the stored value is
  // blank. TeamMembership.userDisplayName is a denormalized snapshot the
  // admin types in (or auto-fills from the picker) once via
  // SupervisorAssignmentPanel's "กำหนดหัวหน้างาน" form when they set this
  // membership row — it is never re-synced with Keycloak afterward. A row
  // created by typing a raw user id directly ("พิมพ์ user id เอง") without
  // also filling the name field left userDisplayName permanently empty,
  // and every manager-facing page that reads this field (Team Dashboard
  // search box/roster/individual-progress rows, "พนักงานในทีม",
  // "แผนพัฒนา" employee picker — all sourced from this same listTeam()
  // call) fell back to rendering the raw UUID instead. Same live-lookup
  // source listEmployees() already uses for the same reason; only fetched
  // when at least one row in this batch actually needs it.
  private async withDeptPosition(rows: TeamMembership[]): Promise<TeamMembership[]> {
    if (rows.length === 0) return rows;
    const needsNameLookup = rows.some((r) => !r.userDisplayName);
    const [depts, keycloakUsers] = await Promise.all([
      this.departments.listAllUserDepartments(),
      needsNameLookup ? this.keycloakAdmin.listAllUsers() : Promise.resolve([]),
    ]);
    const deptByUser = new Map(depts.map((d) => [d.userId, d]));
    const nameByUser = new Map(keycloakUsers.map((u) => [u.id, displayName(u)]));
    return rows.map((r) => ({
      ...r,
      position: deptByUser.get(r.userId)?.position || r.position,
      userDisplayName: r.userDisplayName || nameByUser.get(r.userId) || r.userDisplayName,
    }));
  }

  // Every real manager who actually has at least one report — powers the
  // admin "view as หัวหน้างาน" preview: admin has no real team of their own,
  // so without this the manager zone always showed a genuinely empty state
  // (correct data, just nothing to look at) instead of a real team to
  // inspect. Real managers browsing their own zone never call this.
  async listManagers(): Promise<{ managerId: string; managerDisplayName?: string; teamSize: number }[]> {
    const all = await this.membershipRepo.find();
    const byManager = new Map<string, { managerId: string; managerDisplayName?: string; teamSize: number }>();
    for (const m of all) {
      const cur = byManager.get(m.managerId) ?? { managerId: m.managerId, managerDisplayName: m.managerDisplayName, teamSize: 0 };
      cur.teamSize += 1;
      byManager.set(m.managerId, cur);
    }
    const managers = Array.from(byManager.values());
    // Same Keycloak fallback as withDeptPosition()/listTeam() above — a
    // TeamMembership row saved via SupervisorAssignmentPanel's "พิมพ์ user id
    // เอง" field can leave managerDisplayName blank too (see
    // NETKA_IMPROVEMENTS.md §9.2), so this list — powering the admin "view
    // as หัวหน้างาน" manager picker — could otherwise show a manager's raw
    // UUID instead of their real name the same way listTeam() used to for
    // employees.
    const needsNameLookup = managers.some((m) => !m.managerDisplayName);
    if (needsNameLookup) {
      const keycloakUsers = await this.keycloakAdmin.listAllUsers();
      const nameByUser = new Map(keycloakUsers.map((u) => [u.id, displayName(u)]));
      for (const m of managers) {
        m.managerDisplayName = m.managerDisplayName || nameByUser.get(m.managerId) || m.managerDisplayName;
      }
    }
    return managers.sort((a, b) => b.teamSize - a.teamSize);
  }

  // Previously sourced from membershipRepo.find() — every admin employee
  // picker that calls this (DepartmentAssignmentPanel, SupervisorAssignmentPanel,
  // EmployeeGoalPanel/IdpPanel/FeedbackPanel, reset-progress, discussion
  // moderation, useEffectiveUserId) only ever showed people who ALREADY had
  // a TeamMembership row — a real chicken-and-egg bug for the one panel
  // whose whole job is assigning someone's FIRST manager, and meant any
  // newly created employee account was invisible everywhere admin-facing until
  // something else gave it a manager first. Now sourced from every real
  // Keycloak user holding the real employee realm role, enriched with whichever position is on file (same
  // UserDepartment-wins-over-TeamMembership priority as withDeptPosition).
  async listEmployees(): Promise<{ userId: string; userDisplayName?: string; position?: string }[]> {
    const [users, memberships, depts] = await Promise.all([
      this.keycloakAdmin.listUsersWithRole("employee"),
      this.membershipRepo.find(),
      this.departments.listAllUserDepartments(),
    ]);
    const membershipByUser = new Map(memberships.map((m) => [m.userId, m]));
    const deptByUser = new Map(depts.map((d) => [d.userId, d]));
    return users.map((u) => ({
      userId: u.id,
      userDisplayName: displayName(u),
      position: deptByUser.get(u.id)?.position || membershipByUser.get(u.id)?.position,
    }));
  }

  // --- Enrollment requests (real approve/reject workflow) ---

  async createRequest(userId: string, courseId: string, reason?: string, userDisplayName?: string): Promise<EnrollmentRequest> {
    const membership = await this.getMembership(userId);
    if (!membership) {
      throw new BadRequestException("ไม่มีหัวหน้างานที่กำหนดไว้สำหรับบัญชีนี้ กรุณาติดต่อ Admin เพื่อกำหนดโครงสร้างทีมก่อน");
    }
    // Same server-side prerequisite gate as direct self-enroll (see
    // EnrollmentsService.create) — the frontend already hides this request
    // form while locked, but that's a UI convenience, not the real gate.
    const prereq = await this.enrollments.checkPrerequisite(userId, courseId);
    if (!prereq.satisfied) {
      throw new BadRequestException(prereq.message);
    }
    return this.requestRepo.save(
      this.requestRepo.create({
        userId,
        userDisplayName: userDisplayName ?? membership.userDisplayName,
        courseId,
        managerId: membership.managerId,
        reason,
        status: "pending",
      })
    );
  }

  listRequestsForUser(userId: string): Promise<EnrollmentRequest[]> {
    return this.requestRepo.find({ where: { userId }, order: { requestedAt: "DESC" } });
  }

  listRequestsForManager(managerId: string, status?: string): Promise<EnrollmentRequest[]> {
    return this.requestRepo.find({
      where: status ? { managerId, status: status as EnrollmentRequest["status"] } : { managerId },
      order: { requestedAt: "DESC" },
    });
  }

  // Admin-only, org-wide queue — not scoped to any one manager's team, since
  // approval authority moved entirely to admin (see EnrollmentRequestController).
  listAllRequests(status?: string): Promise<EnrollmentRequest[]> {
    return this.requestRepo.find({
      where: status ? { status: status as EnrollmentRequest["status"] } : {},
      order: { requestedAt: "DESC" },
    });
  }

  async approveRequest(requestId: string): Promise<EnrollmentRequest> {
    const req = await this.requestRepo.findOneBy({ requestId });
    if (!req) throw new NotFoundException("Request not found");
    if (req.status !== "pending") throw new BadRequestException("คำขอนี้ถูกดำเนินการไปแล้ว");

    await this.enrollments.create({
      userId: req.userId,
      userDisplayName: req.userDisplayName,
      courseId: req.courseId,
      type: "self",
    });
    await this.requestRepo.update(requestId, { status: "approved", decidedAt: new Date() });
    return this.requestRepo.findOneByOrFail({ requestId });
  }

  async rejectRequest(requestId: string, reason: string): Promise<EnrollmentRequest> {
    const req = await this.requestRepo.findOneBy({ requestId });
    if (!req) throw new NotFoundException("Request not found");
    if (req.status !== "pending") throw new BadRequestException("คำขอนี้ถูกดำเนินการไปแล้ว");
    await this.requestRepo.update(requestId, { status: "rejected", rejectReason: reason, decidedAt: new Date() });
    return this.requestRepo.findOneByOrFail({ requestId });
  }

  /**
   * Real aggregation over this manager's real team (TeamMembership), their
   * real enrollments/quiz attempts, and real course metadata — same "compute
   * from the actual tables at query time" approach as
   * dashboard/dashboard.module.ts's Executive Dashboard, scoped down to one
   * manager's reports instead of the whole org.
   *
   * Deliberately NOT included (no real data source for any of them): a
   * per-skill numeric proficiency score (skillCoverage below is a real but
   * coarser "% of team who passed a course tagged with this skill", not a
   * fabricated 0-100 rating), Business Impact / Talent Readiness / 1-on-1
   * Coaching / Development Plans / AI Recommendations (none of these have
   * any backing entity anywhere in this system).
   */
  async getTeamDashboard(
    managerId: string,
    dateRange: string,
    product?: string,
    status?: string
  ): Promise<TeamDashboardSummary> {
    const members = await this.listTeam(managerId);
    const memberIds = members.map((m) => m.userId);
    const memberById = new Map(members.map((m) => [m.userId, m]));

    const [allEnrollments, allAttempts, allCourses, pendingRequestRows, allResetLogs] = await Promise.all([
      this.enrollments.findAllForUsers(memberIds),
      this.attemptRepo.find(),
      this.courses.listAll(),
      this.listRequestsForManager(managerId, "pending"),
      this.content.getResetLogsForUsers(memberIds),
    ]);

    const courseById = new Map(allCourses.map((c) => [c.courseId, c]));
    // Per-course filter — value is the real course code (e.g. "NDPP101",
    // stable and unique) but the label shown in the dropdown is the real
    // full title (e.g. "NDPP 101: Product and Data Privacy Foundation"),
    // per the manager's own request. (Previously grouped by the broader
    // product `tag`, which also used to leak each course's summary
    // sentence instead of a clean code; see courses.module.ts's
    // create()/mapMoodleCourse fix.)
    const seenCodes = new Set<string>();
    const availableProducts: { code: string; title: string }[] = [];
    for (const c of allCourses) {
      if (!c.code || seenCodes.has(c.code)) continue;
      seenCodes.add(c.code);
      availableProducts.push({ code: c.code, title: c.title });
    }
    const productCourseIds = product ? new Set(allCourses.filter((c) => c.code === product).map((c) => c.courseId)) : null;
    const courseInScope = (courseId: string) => !productCourseIds || productCourseIds.has(courseId);

    const cutoff = rangeCutoff(dateRange);
    const today = new Date().toISOString().slice(0, 10);

    const isOverdue = (e: Enrollment) => isMemberOverdue(e, today);
    const rowStatus = (e: Enrollment): "overdue" | "in-progress" | "passed" =>
      e.status === "passed" ? "passed" : isOverdue(e) ? "overdue" : "in-progress";

    // Excludes withdrawn (a manager tracking active progress doesn't need a
    // row for something the member cancelled) and courses that don't
    // resolve at all (courseById has nothing for them) — an orphaned
    // enrollment whose courseId was deleted/renamed out from under it (see
    // the courseId "42" incident: a stale mandatory-course-rule pointing at
    // a long-gone course) previously fell through to `course?.code ?? e
    // .courseId` below and showed the bare Moodle id as if it were a real
    // course code, on top of `rowStatus` having no "withdrawn" case at all
    // so it displayed as "กำลังเรียน" (in-progress) instead.
    const enrollmentsForTrend = allEnrollments.filter(
      (e) =>
        memberIds.includes(e.userId) &&
        e.status !== "withdrawn" &&
        courseById.has(e.courseId) &&
        courseInScope(e.courseId) &&
        (!cutoff || e.createdAt >= cutoff)
    );
    let enrollments = enrollmentsForTrend;
    if (status) enrollments = enrollments.filter((e) => rowStatus(e) === status);

    const attempts = allAttempts.filter(
      (a) => memberIds.includes(a.userId) && courseInScope(a.courseId) && (!cutoff || a.attemptedAt >= cutoff)
    );

    // Real "+X% เทียบช่วงก่อน" deltas — same current-vs-immediately-preceding-
    // period-of-equal-length approach as dashboard/dashboard.module.ts's
    // Executive Dashboard. Undefined for dateRange=all (no previous period
    // to compare against). Deliberately based on enrollmentsForTrend (not
    // the status-filtered `enrollments`) — a KPI trend should reflect the
    // whole period, not whichever status the table happens to be filtered to.
    const summarizeScalars = (enr: Enrollment[], att: QuizAttempt[]) => {
      const passed = enr.filter((e) => e.status === "passed");
      const assigned = enr.filter((e) => e.type === "assigned");
      const assignedPassedCount = assigned.filter((e) => e.status === "passed").length;
      return {
        completionRate: pct(passed.length, enr.length),
        learningHours: passed.reduce((s, e) => s + (courseById.get(e.courseId)?.hours ?? 0), 0),
        activeLearners: new Set(enr.map((e) => e.userId)).size,
        mandatoryComplianceRate: pct(assignedPassedCount, assigned.length),
        avgScore: att.length ? Math.round((att.reduce((s, a) => s + a.score, 0) / att.length) * 10) / 10 : 0,
      };
    };
    const windowMs = RANGE_DAYS[dateRange] ? RANGE_DAYS[dateRange] * 24 * 60 * 60 * 1000 : null;
    let trends: TeamDashboardSummary["trends"];
    if (cutoff && windowMs) {
      const prevCutoff = new Date(cutoff.getTime() - windowMs);
      const prevEnrollments = allEnrollments.filter(
        (e) => memberIds.includes(e.userId) && courseInScope(e.courseId) && e.createdAt >= prevCutoff && e.createdAt < cutoff
      );
      const prevAttempts = allAttempts.filter(
        (a) => memberIds.includes(a.userId) && courseInScope(a.courseId) && a.attemptedAt >= prevCutoff && a.attemptedAt < cutoff
      );
      // A previous period with zero real rows isn't "0% completion" to
      // compare against — it's no comparable data at all (e.g. this team's
      // data doesn't go back that far yet). Without this guard, prev always
      // summarized to all-zero, making every trend equal the current value
      // exactly ("+68.4% เทียบช่วงก่อน" the moment there's simply nothing
      // older to diff against) — indistinguishable from a real quarter of
      // growth. Same convention as the dateRange=all case just below: no
      // real previous period, no trend shown.
      if (prevEnrollments.length > 0 || prevAttempts.length > 0) {
        const current = summarizeScalars(enrollmentsForTrend, attempts);
        const prev = summarizeScalars(prevEnrollments, prevAttempts);
        trends = {
          completionRate: Math.round((current.completionRate - prev.completionRate) * 10) / 10,
          learningHours: current.learningHours - prev.learningHours,
          activeLearners: current.activeLearners - prev.activeLearners,
          mandatoryComplianceRate: Math.round((current.mandatoryComplianceRate - prev.mandatoryComplianceRate) * 10) / 10,
          avgScore: Math.round((current.avgScore - prev.avgScore) * 10) / 10,
        };
      }
    }

    const passedEnrollments = enrollments.filter((e) => e.status === "passed");
    const assignedEnrollments = enrollments.filter((e) => e.type === "assigned");
    const assignedPassed = assignedEnrollments.filter((e) => e.status === "passed");
    // Overdue is a "right now" state, not bound to the dateRange filter (an
    // enrollment doesn't stop being overdue because you're looking at "last
    // month") — but it should still respect the product filter so it stays
    // consistent with what's actually shown in individualProgress below.
    const overdueEnrollments = allEnrollments.filter(
      (e) => memberIds.includes(e.userId) && e.status !== "withdrawn" && courseById.has(e.courseId) && courseInScope(e.courseId) && isOverdue(e)
    );

    const completionRate = pct(passedEnrollments.length, enrollments.length);
    const activeLearners = new Set(enrollments.map((e) => e.userId)).size;
    const learningHours = passedEnrollments.reduce((sum, e) => sum + (courseById.get(e.courseId)?.hours ?? 0), 0);
    const avgScore = attempts.length ? Math.round((attempts.reduce((s, a) => s + a.score, 0) / attempts.length) * 10) / 10 : 0;

    // Monthly trend — same real bucketing approach as Executive Dashboard.
    const scopedAllEnrollments = allEnrollments.filter((e) => memberIds.includes(e.userId) && courseInScope(e.courseId));
    const monthlyCompletion: TeamDashboardSummary["monthlyCompletion"] = [];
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

    // Skill coverage — real, but coarse: % of team who have PASSED at least
    // one course tagged with this skill. Not a per-skill proficiency score
    // (no assessment data exists at that granularity).
    const allSkillTags = [...new Set(allCourses.flatMap((c) => c.skillTags ?? []))];
    const skillCoverage = allSkillTags
      .map((skillTag) => {
        const taggedCourseIds = new Set(allCourses.filter((c) => c.skillTags?.includes(skillTag)).map((c) => c.courseId));
        const coveredMembers = new Set(
          allEnrollments.filter((e) => e.status === "passed" && taggedCourseIds.has(e.courseId)).map((e) => e.userId)
        );
        return {
          skillTag,
          membersCovered: coveredMembers.size,
          coveragePct: pct(coveredMembers.size, memberIds.length),
        };
      })
      .filter((s) => memberIds.length > 0)
      .sort((a, b) => a.coveragePct - b.coveragePct);

    // Product readiness — same pattern as Executive Dashboard, scoped to team.
    const tags = [...new Set(allCourses.map((c) => c.tag).filter((t): t is string => !!t))];
    const productReadiness = tags
      .map((tag) => {
        const tagCourseIds = new Set(allCourses.filter((c) => c.tag === tag).map((c) => c.courseId));
        const tagEnrollments = enrollments.filter((e) => tagCourseIds.has(e.courseId));
        const tagPassed = tagEnrollments.filter((e) => e.status === "passed");
        // passedCount is shown to the user as "N คนผ่าน" (N *people*), but a
        // product tag spans multiple courses (e.g. NDPP101/102/103 all tag
        // "NDPP") so one person can contribute several passed *enrollment*
        // rows — count distinct users, not rows, to match the label.
        const passedUserCount = new Set(tagPassed.map((e) => e.userId)).size;
        return { tag, passedCount: passedUserCount, completionRate: pct(tagPassed.length, tagEnrollments.length) };
      })
      .filter((p) => p.passedCount > 0 || p.completionRate > 0)
      .sort((a, b) => b.completionRate - a.completionRate);

    // Learning funnel — same honest 3-stage version as Executive Dashboard.
    const attemptedUserCourse = new Set(attempts.map((a) => `${a.userId}::${a.courseId}`));
    const learningFunnel = {
      assigned: enrollments.length,
      attempted: enrollments.filter((e) => attemptedUserCourse.has(`${e.userId}::${e.courseId}`)).length,
      passed: passedEnrollments.length,
    };

    // Per-member health — real, rule-based classification (same "v1
    // rule-based, not ML" convention as skill-gap/skill-gap.service.ts),
    // answering "ใครกำลังมีปัญหา" directly instead of hiding it in a table.
    const failedAttemptsByKey = new Map<string, number>();
    for (const a of allAttempts) {
      if (!memberIds.includes(a.userId) || a.passed) continue;
      const key = `${a.userId}::${a.courseId}`;
      failedAttemptsByKey.set(key, (failedAttemptsByKey.get(key) ?? 0) + 1);
    }

    // Real, all-time (not dateRange-scoped) attempt/reset counts per member+
    // course — "how many times has this person tried, and how many times
    // did the 3-strikes rule reset their chapters" is history that shouldn't
    // disappear because the manager narrowed the table to "last month".
    const totalAttemptsByKey = new Map<string, number>();
    const passedAttemptsByKey = new Map<string, number>();
    for (const a of allAttempts) {
      if (!memberIds.includes(a.userId)) continue;
      const key = `${a.userId}::${a.courseId}`;
      totalAttemptsByKey.set(key, (totalAttemptsByKey.get(key) ?? 0) + 1);
      if (a.passed) passedAttemptsByKey.set(key, (passedAttemptsByKey.get(key) ?? 0) + 1);
    }
    const resetCountByKey = new Map<string, number>();
    for (const r of allResetLogs) {
      const key = `${r.userId}::${r.courseId}`;
      resetCountByKey.set(key, (resetCountByKey.get(key) ?? 0) + 1);
    }
    const classifyHealth = (e: Enrollment): MemberHealth =>
      classifyMemberHealth(e, failedAttemptsByKey.get(`${e.userId}::${e.courseId}`) ?? 0, today);

    // Group Score (TEAM_GROUP_SCORING_DESIGN.md) — real, mandatory-course-
    // only scoring for THIS manager's team, using the exact same shared
    // classifier/formula as DashboardService's executive-level Group Score
    // (see ../common/member-health.ts). Deliberately from allEnrollments
    // (not the dateRange/status-scoped `enrollments` above) — same "right
    // now" convention as healthSummary/overdueEnrollments below: a team's
    // Group Score shouldn't change just because someone narrowed the table
    // to "last month".
    const scoringSettings = await this.teamScoringSettings.get();
    const scopedAssignedForScoring = allEnrollments.filter(
      (e) =>
        memberIds.includes(e.userId) &&
        e.type === "assigned" &&
        e.status !== "withdrawn" &&
        courseById.has(e.courseId) &&
        courseInScope(e.courseId)
    );
    const courseTitleById = new Map(allCourses.map((c) => [c.courseId, c.title]));
    const memberWorstStatuses = computeMemberWorstStatuses(memberIds, scopedAssignedForScoring, courseTitleById, failedAttemptsByKey, today);
    const groupScoreResult = computeGroupScore(memberWorstStatuses, scoringSettings);
    const nameByMemberId = new Map(members.map((m) => [m.userId, m.userDisplayName]));
    const atRiskMembers = buildAtRiskMembers(memberWorstStatuses, nameByMemberId, scoringSettings);

    const individualProgress = (
      await Promise.all(
        enrollments.map(async (e) => {
          const member = memberById.get(e.userId);
          const course = courseById.get(e.courseId);
          const memberAttempts = attempts.filter((a) => a.userId === e.userId && a.courseId === e.courseId);
          const latest = memberAttempts.sort((a, b) => b.attemptedAt.getTime() - a.attemptedAt.getTime())[0];
          // Workflow 27 ("Course Progress") — Overall Progress ถ่วงน้ำหนัก
          // (Lesson/Assessment/Lab/Manager Assessment) โชว์คู่กับ
          // progressPercent เดิม ไม่ได้แทนที่ (ดู ProgressService.computeOverallProgress).
          const weighted = await this.progress.computeOverallProgress(e.userId, e.courseId);
          const health = classifyHealth(e);
          // "เกินกำหนด/สอบตกครั้งนี้ทำให้ทีมเสียไป N คะแนน" (design doc §5.3
          // point 3) — this ROW's own health/dueDate, not the member's
          // team-wide worst status, since a manager reading this specific
          // row wants to know what THIS course is costing, not their whole
          // team total.
          let pointsLost: number | undefined;
          if (e.type === "assigned" && (health === "at-risk" || health === "urgent")) {
            let weeksOverdue = 0;
            if (health === "urgent" && e.dueDate) {
              const daysOverdue = Math.floor((new Date(today).getTime() - new Date(e.dueDate).getTime()) / (24 * 60 * 60 * 1000));
              weeksOverdue = Math.floor(daysOverdue / 7);
            }
            pointsLost = penaltyForMember(health, weeksOverdue, scoringSettings);
          }
          return {
            enrollmentId: e.enrollmentId,
            userId: e.userId,
            userDisplayName: e.userDisplayName ?? member?.userDisplayName,
            position: member?.position,
            courseId: e.courseId,
            courseCode: course?.code ?? e.courseId,
            courseTitle: course?.title ?? "-",
            progressPercent: e.progressPercent ?? (e.status === "passed" ? 100 : 0),
            weightedOverallProgress: weighted.overallPercent,
            latestScore: latest?.score,
            passScore: course?.passScore,
            dueDate: e.dueDate,
            type: e.type,
            status: rowStatus(e),
            health,
            pointsLost,
            totalAttempts: totalAttemptsByKey.get(`${e.userId}::${e.courseId}`) ?? 0,
            attemptsPassed: passedAttemptsByKey.get(`${e.userId}::${e.courseId}`) ?? 0,
            attemptsFailed: failedAttemptsByKey.get(`${e.userId}::${e.courseId}`) ?? 0,
            resetCount: resetCountByKey.get(`${e.userId}::${e.courseId}`) ?? 0,
            updatedAt: e.updatedAt,
          };
        })
      )
    // Both urgent AND at-risk rise to the top (design doc §5.3 point 2 —
    // previously only urgent did); urgent still ranks above at-risk since
    // it's the more severe status.
    ).sort((a, b) => {
      const rank = (h: MemberHealth) => (h === "urgent" ? 2 : h === "at-risk" ? 1 : 0);
      return rank(b.health) - rank(a.health);
    });

    const healthSummary: Record<MemberHealth, number> = { normal: 0, watch: 0, "at-risk": 0, urgent: 0 };
    // One classification per member (their worst enrollment), not per row —
    // matches the mockup's "สถานะ" being a per-person summary. Computed from
    // each member's FULL enrollment history (courseInScope only, not
    // cutoff/status-filtered) — "is this person struggling right now"
    // shouldn't disappear just because the dateRange/status filter narrowed
    // the table below to a different slice.
    const worstHealthByMember = new Map<string, MemberHealth>();
    const healthSourceEnrollments = allEnrollments.filter((e) => memberIds.includes(e.userId) && courseInScope(e.courseId));
    for (const e of healthSourceEnrollments) {
      const health = classifyHealth(e);
      const current = worstHealthByMember.get(e.userId);
      if (!current || HEALTH_RANK[health] > HEALTH_RANK[current]) worstHealthByMember.set(e.userId, health);
    }
    for (const userId of memberIds) {
      healthSummary[worstHealthByMember.get(userId) ?? "normal"]++;
    }

    const alerts: Alert[] = [];
    if (overdueEnrollments.length > 0) {
      alerts.push({ severity: "critical", message: `ลูกทีม ${new Set(overdueEnrollments.map((e) => e.userId)).size} คนเรียนรายวิชาบังคับเกินกำหนด` });
    }
    if (assignedEnrollments.length > 0 && pct(assignedPassed.length, assignedEnrollments.length) < 70) {
      alerts.push({ severity: "warning", message: `รายวิชาบังคับผ่านเพียง ${pct(assignedPassed.length, assignedEnrollments.length)}% ของที่มอบหมาย` });
    }
    for (const [key, count] of failedAttemptsByKey) {
      if (count >= 3) {
        const [userId, courseId] = key.split("::");
        const name = memberById.get(userId)?.userDisplayName ?? userId;
        const code = courseById.get(courseId)?.code ?? courseId;
        alerts.push({ severity: "critical", message: `${name} สอบ ${code} ไม่ผ่านมาแล้ว ${count} ครั้ง` });
      }
    }
    if (pendingRequestRows.length > 0) {
      alerts.push({ severity: "warning", message: `มีคำขอลงทะเบียนรออนุมัติ ${pendingRequestRows.length} รายการ` });
    }

    // notPassed is shown as "เหลือ N คนยังไม่ผ่าน" (N *people*), but one
    // person can have several assigned-but-unpassed enrollment rows — count
    // distinct users, not rows, so it can never exceed the team's headcount.
    const notPassedUserIds = new Set(
      assignedEnrollments.filter((e) => e.status !== "passed").map((e) => e.userId)
    );
    const mandatoryCompliance = {
      rate: pct(assignedPassed.length, assignedEnrollments.length),
      notPassed: notPassedUserIds.size,
    };

    return {
      teamSize: members.length,
      members: members.map((m) => ({ userId: m.userId, userDisplayName: m.userDisplayName, position: m.position })),
      completionRate,
      activeLearners,
      overdueCount: overdueEnrollments.length,
      mandatoryCompliance,
      avgScore,
      learningHours,
      availableProducts,
      monthlyCompletion,
      trends,
      skillCoverage,
      productReadiness,
      learningFunnel,
      healthSummary,
      groupScore: groupScoreResult?.groupScore ?? null,
      groupScoreModel: "hybrid",
      passedMemberCount: groupScoreResult?.passedMemberCount ?? 0,
      mandatoryMemberCount: groupScoreResult?.mandatoryMemberCount ?? 0,
      atRiskMembers,
      individualProgress,
      alerts,
      pendingRequests: pendingRequestRows.map((r) => ({
        requestId: r.requestId,
        userId: r.userId,
        userDisplayName: r.userDisplayName,
        courseId: r.courseId,
        courseCode: courseById.get(r.courseId)?.code ?? r.courseId,
        courseTitle: courseById.get(r.courseId)?.title ?? "-",
        reason: r.reason,
        requestedAt: r.requestedAt,
      })),
    };
  }

  /**
   * Natural-language Q&A for a manager about their OWN team, grounded ONLY
   * in real data — same discipline as the removed student-facing
   * ai-assistant.service.ts (backend/_removed/ai-assistant): the LLM never
   * queries the DB itself, it only ever sees a JSON snapshot this method
   * assembles server-side from getTeamDashboard() (the exact same
   * aggregation /manager's dashboard already computes for this managerId),
   * and the system prompt explicitly forbids guessing or naming anyone not
   * in that snapshot.
   *
   * Cross-manager data leak is NOT this method's job to prevent — it always
   * scopes strictly to whatever `managerId` it's called with, the same as
   * every other TeamService method. The actual boundary ("manager A can't
   * ask about manager B's team via a crafted managerId") is enforced one
   * layer up, by TeamController.askAboutTeam reusing the same
   * assertIsThisManager guard as GET /team/dashboard — never trust a
   * client-supplied managerId without it.
   */
  async askAboutTeam(managerId: string, question: string): Promise<{ answer: string }> {
    const q = (question ?? "").trim();
    if (!q) {
      throw new BadRequestException("กรุณาพิมพ์คำถามก่อนส่ง");
    }

    // "all" (no dateRange/product/status filter) — the assistant should see
    // the manager's whole real team, not whatever slice the dashboard's
    // filter dropdowns happen to be set to when they opened the ask box.
    const summary = await this.getTeamDashboard(managerId, "all");

    if (summary.teamSize === 0) {
      return { answer: "ยังไม่มีสมาชิกในทีมของคุณในระบบ กรุณาติดต่อ Admin เพื่อกำหนดโครงสร้างทีมก่อน จึงจะถามคำถามเกี่ยวกับทีมได้" };
    }

    // Real JSON snapshot — every field here is copied straight from the
    // same TeamDashboardSummary the /manager page itself renders, just
    // reshaped with Thai keys so the model doesn't have to guess what an
    // English camelCase field means. Deliberately does NOT include a
    // per-member numeric skill-gap score — that data (SkillGapService,
    // verificationStatus) isn't computed by getTeamDashboard, so it's left
    // out rather than fabricated; the system prompt below tells the model
    // to say so plainly if asked for something this snapshot doesn't have.
    const groundingData = {
      สรุปภาพรวมทีม: {
        จำนวนสมาชิกทั้งหมด: summary.teamSize,
        กำลังเรียนอยู่: summary.activeLearners,
        อัตราเรียนจบเปอร์เซ็นต์: summary.completionRate,
        เกินกำหนดจำนวนคน: summary.overdueCount,
        ปฏิบัติตามรายวิชาบังคับ: summary.mandatoryCompliance,
        คะแนนเฉลี่ยแบบทดสอบ: summary.avgScore,
        ชั่วโมงการเรียนสะสม: summary.learningHours,
        GroupScoreของทีม: summary.groupScore,
      },
      รายชื่อสมาชิกในทีม: summary.members.map((m) => ({ ชื่อ: m.userDisplayName ?? m.userId, ตำแหน่ง: m.position ?? null })),
      สรุปสุขภาพทีม_จำนวนคนต่อระดับ: summary.healthSummary,
      สมาชิกที่มีความเสี่ยงสูงสุด: summary.atRiskMembers,
      การแจ้งเตือนปัจจุบันของทีม: summary.alerts.map((a) => a.message),
      คำขอลงทะเบียนที่รออนุมัติ: summary.pendingRequests.map((r) => ({
        ชื่อ: r.userDisplayName ?? r.userId,
        วิชา: r.courseTitle,
        ขอเมื่อ: r.requestedAt,
      })),
      ความครอบคลุมทักษะของทีม_เปอร์เซ็นต์คนที่ผ่านวิชาแท็กทักษะนี้: summary.skillCoverage,
      ความพร้อมของProduct: summary.productReadiness,
      แนวโน้มการเรียนรายเดือน_6เดือนล่าสุด: summary.monthlyCompletion,
      // Capped — a very large team could otherwise blow the prompt's token
      // budget; 300 rows comfortably covers any real team size in this org.
      ความคืบหน้ารายบุคคลต่อรายวิชา: summary.individualProgress.slice(0, 300).map((r) => ({
        ชื่อ: r.userDisplayName ?? r.userId,
        วิชา: `${r.courseCode} — ${r.courseTitle}`,
        สถานะ: r.status,
        ความคืบหน้าเปอร์เซ็นต์: r.progressPercent,
        คะแนนล่าสุด: r.latestScore ?? null,
        กำหนดส่ง: r.dueDate ?? null,
        สุขภาพ: r.health,
        จำนวนครั้งที่สอบทั้งหมด: r.totalAttempts,
      })),
    };

    const systemPrompt =
      "คุณคือผู้ช่วยตอบคำถามสำหรับหัวหน้างาน (manager) หนึ่งคนในระบบ Netka Academy LMS " +
      'ให้ตอบคำถามเกี่ยวกับ "ทีมของหัวหน้างานคนนี้" โดยอ้างอิงจาก "ข้อมูลทีมจริง" ที่แนบมาด้านล่างเท่านั้น ' +
      "ห้ามเดา ห้ามสร้างชื่อคน ตัวเลข หรือข้อมูลใดๆ ขึ้นเองที่ไม่ปรากฏในข้อมูลที่ให้มา " +
      "ถ้าคำถามต้องการข้อมูลที่ไม่มีอยู่ในข้อมูลที่ให้มา (เช่น รายละเอียดที่ไม่ได้ถูกบันทึกไว้) " +
      "ให้ตอบตรงๆ ว่าไม่มีข้อมูลนี้ในระบบ ณ ตอนนี้ อย่าคาดเดาคำตอบ " +
      "ห้ามอ้างถึงพนักงาน ทีม หรือหัวหน้างานคนอื่นที่ไม่ปรากฏในข้อมูลนี้โดยเด็ดขาด " +
      "ตอบเป็นภาษาไทย กระชับ ตรงประเด็น ไม่เกินประมาณ 5-6 บรรทัด ระบุชื่อจริงจากข้อมูลเมื่อถูกถามถึงบุคคล";

    const provider = AiProviderFactory.create();
    try {
      const answer = await provider.chat({
        system: systemPrompt,
        messages: [
          {
            role: "user",
            content: `ข้อมูลทีมจริง ณ ปัจจุบัน (JSON):\n${JSON.stringify(groundingData)}\n\nคำถามจากหัวหน้างาน: ${q}`,
          },
        ],
        maxTokens: 600,
      });
      return { answer: answer.trim() || "ขออภัย ไม่สามารถสร้างคำตอบได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง" };
    } catch (err) {
      // Fails gracefully with a clear Thai reason (e.g. missing API key —
      // see AiProviderFactory's ensureApiKey) rather than a generic 500, so
      // the frontend's ask-box error state can show something actionable
      // instead of breaking the rest of the dashboard.
      throw new BadRequestException(
        `ผู้ช่วยตอบคำถาม AI ใช้งานไม่ได้ในขณะนี้: ${err instanceof Error ? err.message : String(err)} — กรุณาติดต่อ Admin เพื่อตรวจสอบการตั้งค่า AI provider`
      );
    }
  }
}
