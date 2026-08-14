import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { Enrollment } from "./enrollment.entity";
import { CreateEnrollmentDto } from "./dto/create-enrollment.dto";
import { MoodleClient } from "../common/moodle/moodle.client";
import { MoodleUserProvisioningService } from "../common/moodle/moodle-user-provisioning.service";
import { CourseMeta } from "../courses/course-meta.entity";
import { DepartmentService } from "../department/department.service";

// Sentinel assignedBy value for enrollments auto-created by department
// policy (see syncMandatoryEnrollments below) — distinguishes them from a
// real manager's user id so the frontend can label them differently.
export const DEPARTMENT_POLICY_ASSIGNER = "department-policy";

@Injectable()
export class EnrollmentsService {
  private readonly logger = new Logger(EnrollmentsService.name);

  constructor(
    @InjectRepository(Enrollment) private repo: Repository<Enrollment>,
    @InjectRepository(CourseMeta) private courseMetaRepo: Repository<CourseMeta>,
    private moodle: MoodleClient,
    private moodleUsers: MoodleUserProvisioningService,
    private departments: DepartmentService
  ) {}

  /**
   * Resolves this Keycloak user to its Moodle-internal integer user id
   * (provisioning a Moodle shadow account on first use — see
   * MoodleUserProvisioningService) before enrolling. Our own `enrollments`
   * table is still the real source of truth for this app's business logic
   * (status, progress, assignment tracking), so a Moodle-side failure is
   * logged and swallowed rather than blocking the enrollment record itself.
   */
  private async tryEnrolInMoodle(userId: string, courseId: string): Promise<void> {
    try {
      const moodleUserId = await this.moodleUsers.getOrCreateMoodleUserId(userId);
      await this.moodle.enrolUser(moodleUserId, courseId);
    } catch (err: any) {
      this.logger.warn(`Moodle enrolUser(${userId}, ${courseId}) failed, continuing anyway: ${err.message}`);
    }
  }

  /**
   * Prerequisite gate — RE-ENABLED per current policy (student must reach
   * `status: "passed"`, i.e. 100% complete, on `CourseMeta.prerequisiteCourseId`
   * before this course is enrollable). Was briefly disabled as an always-true
   * stub at a prior request ("ปรับให้ทุกคนสามารถเรียนรายวิชาได้หมด"); that
   * policy has since been reversed. Shared by self-enroll (create), the
   * enrollment-request path (TeamService.createRequest -> checkPrerequisite),
   * and the department-mandatory auto-sync below, so this one method gates
   * all three at once.
   */
  private async isPrerequisiteSatisfied(userId: string, courseId: string): Promise<boolean> {
    const meta = await this.courseMetaRepo.findOneBy({ courseId });
    if (!meta?.prerequisiteCourseId) return true;
    const passedPrerequisite = await this.repo.findOneBy({
      userId,
      courseId: meta.prerequisiteCourseId,
      status: "passed",
    });
    return !!passedPrerequisite;
  }

  // Same decode as CoursesService's mapMoodleCourse (courses.module.ts) —
  // duplicated locally rather than cross-imported, matching this codebase's
  // existing convention of avoiding cross-module service imports for one
  // small lookup (see content.controller.ts's TeamMembership comment).
  private decodeHtmlEntities(s: string): string {
    return s
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#0?39;/g, "'");
  }

  private async resolvePrerequisiteLabel(prerequisiteCourseId: string): Promise<string> {
    try {
      const { courses } = await this.moodle.getCourseById(prerequisiteCourseId);
      const course = courses?.[0];
      if (!course) return prerequisiteCourseId;
      return course.fullname ? `${course.shortname} (${this.decodeHtmlEntities(course.fullname)})` : course.shortname;
    } catch {
      return prerequisiteCourseId;
    }
  }

  // Single source of truth for "can this user enroll in this course right
  // now" from the prerequisite's point of view, with a human-readable
  // message on failure — used by both self-enroll (create, below) and the
  // manager-approval request path (TeamService.createRequest) so neither
  // one shows a bare Moodle course id if it fails.
  async checkPrerequisite(userId: string, courseId: string): Promise<{ satisfied: boolean; message?: string }> {
    if (await this.isPrerequisiteSatisfied(userId, courseId)) return { satisfied: true };
    const meta = await this.courseMetaRepo.findOneBy({ courseId });
    const label = meta?.prerequisiteCourseId ? await this.resolvePrerequisiteLabel(meta.prerequisiteCourseId) : "รายวิชาก่อนหน้า";
    return { satisfied: false, message: `ต้องผ่านรายวิชา ${label} ก่อนจึงจะลงทะเบียนรายวิชานี้ได้` };
  }

  /**
   * Real department-visibility gate, mirroring CoursesService.list()'s
   * catalog filter (same visibility/visibleDepartments fields) — without
   * this, a learner who knows/guesses a department-restricted courseId
   * could self-enroll via this endpoint even though the catalog never
   * shows them the course. Only self-enroll goes through create(); the
   * department-mandatory auto-sync builds its own enrollments directly and
   * only ever targets courses that ARE that department's, so it's
   * unaffected by this check.
   */
  private async isVisibleToUser(userId: string, courseId: string): Promise<boolean> {
    const meta = await this.courseMetaRepo.findOneBy({ courseId });
    if (!meta || meta.visibility !== "department") return true;
    const userDept = await this.departments.getUserDepartment(userId);
    return !!userDept && !!meta.visibleDepartments?.includes(userDept.department);
  }

  async create(dto: CreateEnrollmentDto): Promise<Enrollment> {
    // Real existence check — nothing below this point (isVisibleToUser,
    // checkPrerequisite) rejects a courseId that simply doesn't exist in
    // course_meta; both treat "no meta found" as "no restriction, allow it".
    // Without this, a stale catalog page (e.g. a browser tab still holding a
    // course list from before an admin deleted/recreated courses) could
    // silently create an enrollment row pointing at nothing — the learner
    // sees no error, but the course then never resolves on the Dashboard
    // (courseById[courseId] comes back undefined), making it look like the
    // enrollment itself vanished.
    if (!(await this.courseMetaRepo.findOneBy({ courseId: dto.courseId }))) {
      throw new BadRequestException("ไม่พบรายวิชานี้ในระบบ — อาจถูกลบหรือย้ายไปแล้ว กรุณาโหลดหน้าเว็บใหม่แล้วลองอีกครั้ง");
    }
    if (!(await this.isVisibleToUser(dto.userId, dto.courseId))) {
      throw new BadRequestException("รายวิชานี้จำกัดการมองเห็นเฉพาะบางแผนก คุณไม่มีสิทธิ์ลงทะเบียนรายวิชานี้");
    }
    const prereq = await this.checkPrerequisite(dto.userId, dto.courseId);
    if (!prereq.satisfied) {
      throw new BadRequestException(prereq.message);
    }

    // 1. Enrol the user in Moodle itself (source of truth for course content
    //    access — best-effort, see tryEnrolInMoodle)
    await this.tryEnrolInMoodle(dto.userId, dto.courseId);

    // 2. Record our own enrollment row — this is what powers the
    //    "Assigned by Department Head" vs "Self-Enroll" split, plus
    //    the Manager Console overdue/escalation logic, none of which
    //    Moodle tracks natively.
    const enrollment = this.repo.create({
      userId: dto.userId,
      userDisplayName: dto.userDisplayName,
      courseId: dto.courseId,
      type: dto.type,
      assignedBy: dto.assignedBy,
      assignedByDisplayName: dto.assignedByDisplayName,
      assignmentType: dto.assignmentType,
      dueDate: dto.dueDate,
      reason: dto.reason,
      assignmentId: dto.assignmentId,
      status: "in-progress",
    });

    try {
      return await this.repo.save(enrollment);
    } catch (err) {
      // A real race (see Enrollment entity's unique index comment) rather
      // than a bug to surface — someone's already enrolled in this course,
      // so hand back that real row instead of a raw DB constraint error.
      if (this.isUniqueViolation(err)) {
        const existing = await this.repo.findOneBy({ userId: dto.userId, courseId: dto.courseId });
        if (existing) {
          // Re-enrolling after a prior withdrawal hits this same unique
          // constraint (userId+courseId, regardless of status) — without
          // this branch, the withdrawn row was handed back completely
          // unchanged: the learner got redirected into the course as if
          // enrolling had worked, but the record silently stayed
          // "withdrawn" forever, so the course page kept showing
          // "ลงทะเบียนเรียน" again on every visit and never offered a
          // withdraw button (both looked, from the DB's point of view,
          // exactly like someone who had never re-enrolled at all).
          if (existing.status === "withdrawn") {
            existing.status = "in-progress";
            existing.type = dto.type;
            // undefined is a no-op to TypeORM's save (column left untouched)
            // — must be null to actually clear these on reactivation.
            existing.withdrawnAt = null as unknown as undefined;
            existing.withdrawReason = null as unknown as undefined;
            return await this.repo.save(existing);
          }
          return existing;
        }
      }
      throw err;
    }
  }

  // Postgres' unique_violation code — shared by create() and
  // syncMandatoryEnrollments() below, both of which do a check-then-insert
  // that a genuine race can still slip past (see Enrollment entity comment).
  private isUniqueViolation(err: any): boolean {
    return err?.code === "23505";
  }

  async findAllForUser(userId: string): Promise<Enrollment[]> {
    await this.syncMandatoryEnrollments(userId);
    return this.repo.find({ where: { userId }, order: { createdAt: "DESC" } });
  }

  // Real "is this user enrolled" check — same direct-repo-lookup shape as
  // isPrerequisiteSatisfied above, added for Discussion's "course"
  // visibility level (see DiscussionTopicService.canView).
  async isEnrolled(userId: string, courseId: string): Promise<boolean> {
    const enrollment = await this.repo.findOneBy({ userId, courseId });
    return !!enrollment;
  }

  /**
   * Department-mandatory course enforcement — two real sources combined:
   * (1) Section 12 of the original Netka System course plan (fixed
   * department -> course seed rows, no admin UI, no deadline), and
   * (2) admin-authored rules from "ตั้งกฎบังคับเรียน" (department-targeted
   * subset only — see MandatoryLearningRule's own notes on why position/
   * learning-path/employee-type targeting isn't wired to real
   * auto-enrollment yet), which DO carry a real deadlineDays.
   *
   * Runs on every dashboard/catalog load rather than a separate sync
   * endpoint — cheap (a handful of rows), and means a course becomes
   * mandatory-enrolled the moment its prerequisite is passed, with no extra
   * client-side plumbing. Skips entirely if this user has no department set
   * (no HRIS feed exists — see UserDepartment) and skips any course whose
   * prerequisite isn't satisfied yet (same real gate as self-enroll, via
   * isPrerequisiteSatisfied) rather than bypassing it.
   */
  private async syncMandatoryEnrollments(userId: string): Promise<void> {
    const userDept = await this.departments.getUserDepartment(userId);
    if (!userDept) return;

    const [legacyCourseIds, ruleTargets] = await Promise.all([
      this.departments.getMandatoryCourseIds(userDept.department),
      this.departments.getRuleCourseTargets(userDept.department),
    ]);
    const deadlineByCourseId = new Map(ruleTargets.map((t) => [t.courseId, t.deadlineDays]));
    const allCourseIds = new Set([...legacyCourseIds, ...ruleTargets.map((t) => t.courseId)]);
    if (allCourseIds.size === 0) return;

    const existing = await this.repo.find({ where: { userId } });
    const existingCourseIds = new Set(existing.map((e) => e.courseId));

    for (const courseId of allCourseIds) {
      if (existingCourseIds.has(courseId)) continue;
      // Same existence check as create() (self-enroll) below — this path
      // bypasses create() entirely (direct repo.save), so without this a
      // stale mandatory-course-rule row (courseId renamed/deleted, or a
      // Department value retired out from under it) silently creates a
      // real "assigned" enrollment pointing at nothing. That's exactly how
      // courseId "42" (an "Engineer Skill Diagnostic Pretest" rule left
      // over from before the Department taxonomy was replaced wholesale)
      // showed up on a real employee's Dashboard as a bare unresolvable
      // number instead of a course title.
      if (!(await this.courseMetaRepo.findOneBy({ courseId }))) continue;
      if (!(await this.isPrerequisiteSatisfied(userId, courseId))) continue;

      const deadlineDays = deadlineByCourseId.get(courseId);
      const dueDate = deadlineDays
        ? new Date(Date.now() + deadlineDays * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
        : undefined;

      await this.tryEnrolInMoodle(userId, courseId);
      try {
        await this.repo.save(
          this.repo.create({
            userId,
            courseId,
            type: "assigned",
            assignedBy: DEPARTMENT_POLICY_ASSIGNER,
            status: "in-progress",
            dueDate,
          })
        );
      } catch (err) {
        // Another concurrent call (e.g. dashboard/catalog/path all loading
        // around the same moment) already created this exact row — that's
        // the successful outcome this loop wants anyway, not an error.
        if (!this.isUniqueViolation(err)) throw err;
      }
    }
  }

  /**
   * Manager Console's "team roster" (Section 4). There's no HRIS
   * department-membership table yet (Phase 2 scope per CLAUDE.md), so "my
   * team" is built from data that already exists: every enrollment this
   * manager personally assigned.
   */
  findAllAssignedBy(managerId: string): Promise<Enrollment[]> {
    return this.repo.find({
      where: { assignedBy: managerId, type: "assigned" },
      order: { createdAt: "DESC" },
    });
  }

  /**
   * Retry Loop support (Section 1 of the workflow):
   * called when a quiz attempt comes back failed, so the enrollment
   * status stays "in-progress" and the learner is routed back to content
   * rather than being marked complete.
   */
  async markQuizFailed(enrollmentId: string): Promise<void> {
    await this.repo.update(enrollmentId, { status: "in-progress" });
  }

  async markPassed(enrollmentId: string): Promise<void> {
    await this.repo.update(enrollmentId, { status: "passed", progressPercent: 100 });
  }

  // ยกเลิกการลงทะเบียนเอง (ปุ่ม "ยกเลิกการลงทะเบียน" ในหน้ารายวิชา) — จำกัดให้
  // ทำได้เฉพาะเจ้าของ enrollment เท่านั้น (เทียบ userId จาก JWT ไม่ใช่จาก body
  // ที่ผู้ใช้ส่งมาเอง), เก็บแถวไว้เป็น "withdrawn" แทนการลบทิ้ง
  async withdraw(enrollmentId: string, requestingUserId: string, reason?: string): Promise<Enrollment> {
    const enrollment = await this.repo.findOneBy({ enrollmentId });
    if (!enrollment) throw new BadRequestException("ไม่พบการลงทะเบียนนี้");
    if (enrollment.userId !== requestingUserId) {
      throw new BadRequestException("ยกเลิกการลงทะเบียนของผู้อื่นไม่ได้");
    }
    if (enrollment.status === "passed") {
      throw new BadRequestException("เรียนจบแล้ว ยกเลิกการลงทะเบียนไม่ได้");
    }
    enrollment.status = "withdrawn";
    enrollment.withdrawnAt = new Date();
    enrollment.withdrawReason = reason;
    return this.repo.save(enrollment);
  }

  async resetToInProgress(userId: string, courseId: string): Promise<void> {
    await this.repo.update({ userId, courseId }, { status: "in-progress", progressPercent: 0 });
  }

  /**
   * Escalation job (Section 4): run daily via a cron task to flag
   * assigned enrollments that are overdue, so Manager Console can
   * surface them and trigger a repeat notification.
   */
  async findOverdue(): Promise<Enrollment[]> {
    const today = new Date().toISOString().slice(0, 10);
    return this.repo
      .createQueryBuilder("e")
      .where("e.type = :type", { type: "assigned" })
      .andWhere("e.status != :status", { status: "passed" })
      .andWhere("e.dueDate < :today", { today })
      .getMany();
  }

  // Team Dashboard aggregation (see team/team.service.ts) — every real
  // enrollment belonging to a manager's team, not just ones that manager
  // personally assigned.
  findAllForUsers(userIds: string[]): Promise<Enrollment[]> {
    if (userIds.length === 0) return Promise.resolve([]);
    return this.repo
      .createQueryBuilder("e")
      .where("e.userId IN (:...userIds)", { userIds })
      .orderBy("e.createdAt", "DESC")
      .getMany();
  }

  // "ขยายกำหนดเวลา" (Team Dashboard quick action) — real deadline extension,
  // not a fabricated action button.
  async updateDueDate(enrollmentId: string, dueDate: string): Promise<Enrollment> {
    await this.repo.update(enrollmentId, { dueDate });
    const updated = await this.repo.findOneBy({ enrollmentId });
    if (!updated) throw new BadRequestException("Enrollment not found");
    return updated;
  }

  // "กำหนดวันครบกำหนดของใบรับรอง" widget (lesson-player sidebar) — a
  // learner-owned planning date, same ownership check as withdraw() above
  // (compare against the JWT's userId, not a body-supplied one) since this
  // is the learner setting their own target, not a manager/admin action.
  // examTargetDate is nullable so the learner can clear it back out (an
  // empty string from the date input) just as easily as setting one.
  async updateExamTargetDate(
    enrollmentId: string,
    requestingUserId: string,
    examTargetDate: string | null
  ): Promise<Enrollment> {
    const enrollment = await this.repo.findOneBy({ enrollmentId });
    if (!enrollment) throw new BadRequestException("ไม่พบการลงทะเบียนนี้");
    if (enrollment.userId !== requestingUserId) {
      throw new BadRequestException("แก้ไขวันครบกำหนดของผู้อื่นไม่ได้");
    }
    enrollment.examTargetDate = examTargetDate ?? undefined;
    return this.repo.save(enrollment);
  }
}
