import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { Notification } from "./notification.entity";
import { NotificationPreference } from "./notification-preference.entity";
import { EnrollmentsService } from "../enrollments/enrollments.service";
import { DepartmentService } from "../department/department.service";
import { TeamService } from "../team/team.service";
import { CoursesService } from "../courses/courses.module";
import { daysUntilDueBangkok } from "../common/due-status";

// The only two notification types a user can actually silence today (see
// the "การแจ้งเตือน" card on the account settings page) — every other type
// (due_soon, overdue, certificate_issued, ...) always fires regardless.
type ToggleableType = "course_assigned" | "discussion_reply";
const TOGGLEABLE_TYPES: ToggleableType[] = ["course_assigned", "discussion_reply"];

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(Notification) private repo: Repository<Notification>,
    @InjectRepository(NotificationPreference) private prefsRepo: Repository<NotificationPreference>,
    private enrollments: EnrollmentsService,
    private departments: DepartmentService,
    private team: TeamService,
    private courses: CoursesService
  ) {}

  async getPreferences(userId: string): Promise<{ newCourseAssigned: boolean; discussionReply: boolean }> {
    const pref = await this.prefsRepo.findOneBy({ userId });
    return { newCourseAssigned: pref?.newCourseAssigned ?? true, discussionReply: pref?.discussionReply ?? true };
  }

  async updatePreferences(
    userId: string,
    dto: Partial<{ newCourseAssigned: boolean; discussionReply: boolean }>
  ): Promise<{ newCourseAssigned: boolean; discussionReply: boolean }> {
    const current = await this.getPreferences(userId);
    const next = { ...current, ...dto };
    await this.prefsRepo.save(this.prefsRepo.create({ userId, ...next }));
    return next;
  }

  private async isEnabled(userId: string, type: Notification["type"]): Promise<boolean> {
    if (!TOGGLEABLE_TYPES.includes(type as ToggleableType)) return true;
    const pref = await this.getPreferences(userId);
    return type === "course_assigned" ? pref.newCourseAssigned : pref.discussionReply;
  }

  async getForUser(userId: string) {
    await this.computeForUser(userId);
    const [storedItems, enrollments] = await Promise.all([
      this.repo.find({ where: { userId }, order: { read: "ASC", createdAt: "DESC" } }),
      this.enrollments.findAllForUser(userId),
    ]);
    const activeOverdueCourseIds = new Set(
      enrollments
        .filter((e) => e.status !== "passed" && e.status !== "withdrawn" && !!e.dueDate && (daysUntilDueBangkok(e.dueDate!) ?? 0) < 0)
        .map((e) => e.courseId)
    );
    // Keep history in the database, but stop presenting an overdue alert as
    // active as soon as the enrollment is completed or cancelled.
    const items = storedItems.filter((n) => n.type !== "overdue" || (!!n.courseId && activeOverdueCourseIds.has(n.courseId)));
    return { items, unreadCount: items.filter((n) => !n.read).length };
  }

  // Used by NotificationsController.markRead to resolve who owns a
  // notification BEFORE mutating it (the id alone doesn't reveal the
  // owner) — see that controller's ownership check.
  async findById(notificationId: string): Promise<Notification | null> {
    return this.repo.findOneBy({ notificationId });
  }

  async markRead(notificationId: string): Promise<Notification> {
    await this.repo.update(notificationId, { read: true });
    return this.repo.findOneByOrFail({ notificationId });
  }

  private async upsert(row: Omit<Notification, "notificationId" | "read" | "createdAt">): Promise<void> {
    if (!(await this.isEnabled(row.userId, row.type))) return;
    const existing = await this.repo.findOneBy({ dedupeKey: row.dedupeKey });
    if (existing) return;
    await this.repo.save(this.repo.create(row));
  }

  // Real write-time trigger point for Discussion (reply/mention/verify/KB-
  // promotion/moderation are genuine discrete events, unlike due-date
  // polling) — a small, disclosed deviation from this service's usual pure
  // read-time recompute, reusing the exact same upsert(dedupeKey)
  // idempotency the rest of this service already relies on.
  async notifyDiscussionEvent(row: {
    userId: string;
    type:
      | "discussion_reply"
      | "discussion_mention"
      | "discussion_verified"
      | "discussion_more_info_requested"
      | "discussion_followed_product_new_topic"
      | "discussion_kb_promoted"
      | "discussion_content_moderated";
    message: string;
    topicId?: string;
    replyId?: string;
    relatedUserId?: string;
    relatedUserDisplayName?: string;
    dedupeKey: string;
  }): Promise<void> {
    await this.upsert(row as any);
  }

  // Onsite Training Sessions (ONSITE_TRAINING_SESSION_DESIGN.md §5) — real
  // write-time trigger point, same convention as notifyDiscussionEvent
  // above: booking/waitlisting/auto-promotion/cancellation are genuine
  // discrete events (they happen once, at a specific instant), not
  // something a read-time recompute like computeForUser below could ever
  // derive on its own. Called directly from TrainingSessionsService's
  // book/cancel/cancelWholeSession — one shared method for all 4 new types
  // rather than 4 near-identical dedicated methods, since the shape is
  // identical and the message text already carries all the per-event
  // meaning.
  async notifyTrainingSessionEvent(row: {
    userId: string;
    type: "training_session_booked" | "training_session_waitlisted" | "training_session_promoted" | "training_session_cancelled";
    message: string;
    courseId?: string;
    dedupeKey: string;
  }): Promise<void> {
    await this.upsert(row as any);
  }

  // Workflow 28 ("การประเมินโดยหัวหน้า") ขั้นตอน 1-2: "พนักงานเรียนจบ
  // หลักสูตร" -> "ระบบแจ้งหัวหน้างาน" — เรียกจาก QuizService.submit() ทันทีที่
  // enrollment ถูก markPassed (จุดเดียวกับที่ progressPercent กลายเป็น 100/
  // status กลายเป็น "passed" ทั่วทั้งระบบ) เพื่อให้หัวหน้าเข้าไปเปิด Manager
  // Assessment (ProgressController) ต่อได้ทันที เดียวกับ write-time trigger
  // pattern ของ notifyDiscussionEvent/notifyAnnouncement ด้านบน — ไม่มีหัวหน้า
  // จริง (TeamMembership) ก็แค่ไม่มีอะไรเกิดขึ้น เงียบๆ เหมือน
  // SkillEvaluationService.canEvaluate ตอนไม่มี membership.
  async notifyManagerCourseCompleted(
    userId: string,
    userDisplayName: string | undefined,
    courseId: string,
    courseTitle: string,
    // Soft anti-cheat signal (see QuizAttempt.tabSwitchCount) — appended to
    // the existing completion message whenever it's meaningfully nonzero,
    // rather than a separate notification type: a manager reads this in
    // context of "they passed", not as a standalone accusation. Omitted
    // entirely when 0/undefined so the normal case reads exactly as before.
    tabSwitchCount?: number | null
  ): Promise<void> {
    const membership = await this.team.getMembership(userId);
    if (!membership) return;
    const tabSwitchNote =
      tabSwitchCount && tabSwitchCount > 0 ? ` (ระบบบันทึกว่าออกจากหน้าจอระหว่างทำแบบทดสอบ ${tabSwitchCount} ครั้ง)` : "";
    await this.upsert({
      userId: membership.managerId,
      type: "course_completed_manager",
      message: `${userDisplayName ?? membership.userDisplayName ?? userId} เรียนจบหลักสูตร "${courseTitle}" แล้ว — เปิดประเมินผล (Manager Assessment) ได้เลย${tabSwitchNote}`,
      courseId,
      relatedUserId: userId,
      relatedUserDisplayName: userDisplayName ?? membership.userDisplayName,
      dedupeKey: `${membership.managerId}::course_completed_manager::${courseId}::${userId}`,
    } as any);
  }

  // Workflow 29 ("การออก Certificate") ขั้นตอน "แจ้งผู้เรียน". อัปเดต
  // 2026-08-26: certificate issuance กลายเป็น admin-approval-gated —
  // QuizService.submit()/correctAttempt() และ PracticalService.
  // maybeIssueCertificate ไม่เรียก certificates.issue() ตรงๆ อีกต่อไป (แค่
  // บันทึกรออนุมัติผ่าน CertificatesService.recordPendingApproval) ส่วน
  // issue() จริงเกิดเฉพาะตอน CertificatesService.approve() (แอดมินกดอนุมัติ)
  // เท่านั้น — จุดนั้นตั้งใจไม่เรียก notifyCertificateIssued นี้ (ดู
  // certificates.module.ts's หัวไฟล์: เพิ่ม NotificationsModule เข้าไปที่นั่น
  // ทำให้เกิด module load cycle จริงผ่าน content/team module ซึ่งอยู่นอก
  // scope ของงานนี้) ฟังก์ชันนี้จึงไม่มีผู้เรียกที่ยัง active อยู่ตอนนี้ คงไว้
  // เผื่อมีจุดเรียกใหม่ในอนาคต (เช่น event-emitter หรือแก้ cycle นั้นจริงๆ)
  // dedupeKey ผูกกับ courseId เท่านั้น (ไม่มี bucket) เพราะออก certificate ต่อ
  // user+course ได้ครั้งเดียวจริงอยู่แล้ว
  async notifyCertificateIssued(userId: string, courseId: string, courseTitle: string): Promise<void> {
    await this.upsert({
      userId,
      type: "certificate_issued",
      message: `คุณได้รับใบประกาศนียบัตรสำหรับรายวิชา "${courseTitle}" แล้ว — ดาวน์โหลดได้เลย`,
      courseId,
      dedupeKey: `${userId}::certificate_issued::${courseId}`,
    } as any);
  }

  // Workflow 30 ("Content Review") ขั้นตอน 4 "เลือก Reviewer" — เรียกจาก
  // ContentReviewService.submitForReview ทุกครั้งที่ Course Owner ส่ง Review
  // (รอบแรกหรือ "ส่ง Review ใหม่" หลังแก้ไขก็เรียกอันนี้เหมือนกัน) dedupeKey
  // ผูกกับ reviewId เฉพาะรอบนั้นๆ เพื่อไม่ให้ 2 รอบชนกัน แต่รอบเดียวกัน
  // เรียกซ้ำได้อย่างปลอดภัย (idempotent เหมือนที่อื่นในไฟล์นี้)
  async notifyContentReviewRequested(row: {
    reviewerId: string;
    courseId: string;
    courseTitle: string;
    reviewId: string;
    roundNumber: number;
    submittedBy: string;
    submittedByDisplayName?: string;
  }): Promise<void> {
    await this.upsert({
      userId: row.reviewerId,
      type: "content_review_requested",
      message: `${row.submittedByDisplayName ?? row.submittedBy} ส่งรายวิชา "${row.courseTitle}" ให้คุณตรวจ (รอบที่ ${row.roundNumber})`,
      courseId: row.courseId,
      relatedUserId: row.submittedBy,
      relatedUserDisplayName: row.submittedByDisplayName,
      dedupeKey: `${row.reviewerId}::content_review_requested::${row.reviewId}`,
    } as any);
  }

  // Workflow 30 ขั้นตอน "ผล Review" -> "พร้อม Publish" (Approved) / "ส่งกลับ
  // ผู้สร้าง" (Revision Required) — เรียกจาก ContentReviewService.submitResult
  async notifyContentReviewResult(row: {
    submittedBy: string;
    courseId: string;
    courseTitle: string;
    reviewId: string;
    approved: boolean;
    reviewerId?: string;
    reviewerDisplayName?: string;
    comment?: string;
  }): Promise<void> {
    const message = row.approved
      ? `รายวิชา "${row.courseTitle}" ผ่านการตรวจแล้ว (Approved) — พร้อมเผยแพร่`
      : `รายวิชา "${row.courseTitle}" ถูกส่งกลับให้แก้ไข (Revision Required)${row.comment ? ` — ${row.comment}` : ""}`;
    await this.upsert({
      userId: row.submittedBy,
      type: "content_review_result",
      message,
      courseId: row.courseId,
      relatedUserId: row.reviewerId,
      relatedUserDisplayName: row.reviewerDisplayName,
      dedupeKey: `${row.submittedBy}::content_review_result::${row.reviewId}`,
    } as any);
  }

  // Workflow 32 ("การแก้ไขหลักสูตรที่ Publish แล้ว") ขั้นตอน "แจ้งผู้เรียนที่
  // ได้รับผลกระทบ" — เรียกจาก CourseRevisionService.publishRevision ต่อผู้
  // เรียนแต่ละคนที่ลงทะเบียนวิชานี้อยู่ (ไม่รวม withdrawn) ทันทีที่ revision
  // ถูก publish จริง dedupeKey ผูกกับ revisionId เฉพาะรอบนั้น (ไม่ใช่
  // publicationId) เพราะ revision หนึ่งรอบอาจ publish สำเร็จแค่ครั้งเดียว
  // แต่ผู้เรียนควรได้รับแจ้งครั้งเดียวต่อ revision ไม่ใช่ต่อ publish event ถ้า
  // ระบบมีการ retry ในอนาคต
  async notifyCourseContentUpdated(row: {
    userId: string;
    courseId: string;
    courseTitle: string;
    version: string;
    changeSummary?: string;
    revisionId: string;
  }): Promise<void> {
    await this.upsert({
      userId: row.userId,
      type: "course_content_updated",
      message: `รายวิชา "${row.courseTitle}" มีการอัปเดตเนื้อหา (เวอร์ชัน ${row.version})${row.changeSummary ? ` — ${row.changeSummary}` : ""}`,
      courseId: row.courseId,
      dedupeKey: `${row.userId}::course_content_updated::${row.revisionId}`,
    } as any);
  }

  // Same write-time trigger pattern as notifyDiscussionEvent above — a
  // manager posting an announcement (see announcements/announcements.module.ts)
  // is a genuine discrete event, not something this service's read-time
  // recompute could ever derive on its own.
  async notifyAnnouncement(row: {
    userId: string;
    message: string;
    relatedUserId: string;
    relatedUserDisplayName?: string;
    dedupeKey: string;
  }): Promise<void> {
    await this.upsert({ ...row, type: "announcement" } as any);
  }

  /**
   * Real notification computation, run on every read (same live-compute-on-
   * read convention as EnrollmentsService.syncMandatoryEnrollments — no
   * cron/scheduler exists in this app). For each of this user's assigned,
   * not-yet-passed enrollments with a real dueDate:
   *  - overdue (past due): a learner-facing reminder, plus a manager_overdue
   *    notification for their real manager IF the governing
   *    MandatoryLearningRule has notifyManagerOnOverdue set.
   *  - not yet due: a due_soon reminder once per real reminderDaysBefore
   *    threshold actually crossed.
   * Dedupe keys make this idempotent — calling it repeatedly never creates
   * duplicate rows.
   */
  private async computeForUser(userId: string): Promise<void> {
    const enrollments = await this.enrollments.findAllForUser(userId);
    const userDept = await this.departments.getUserDepartment(userId);
    const rules = userDept ? await this.departments.getApplicableRules(userDept.department) : [];
    const ruleByCourseId = new Map<string, (typeof rules)[number]>();
    for (const rule of rules) {
      for (const courseId of rule.courseIds) {
        if (!ruleByCourseId.has(courseId)) ruleByCourseId.set(courseId, rule);
      }
    }

    const now = new Date();

    for (const e of enrollments) {
      // "ส่ง Notification" (Workflow 22) — fires once per real one-off
      // assignment (e.assignmentId set, see courses.module.ts's
      // assignCourse), not for self-enroll or the silent department-policy
      // auto-sync (DEPARTMENT_POLICY_ASSIGNER rows never get an
      // assignmentId) — those were never a manager's explicit decision to
      // notify someone about. Dedupe key has no date bucket (unlike
      // overdue/due_soon below) since this is a one-time event, not a
      // recurring reminder.
      if (e.type === "assigned" && e.assignmentId) {
        const course = await this.courses.get(e.courseId).catch(() => null);
        const courseName = course?.title ?? e.courseId;
        const kindLabel = e.assignmentType === "recommended" ? "แนะนำ" : "มอบหมาย (บังคับ)";
        await this.upsert({
          userId,
          type: "course_assigned",
          message: `คุณได้รับ${kindLabel}รายวิชาใหม่: "${courseName}"${e.reason ? ` — เหตุผล: ${e.reason}` : ""}`,
          courseId: e.courseId,
          relatedUserId: e.assignedBy,
          relatedUserDisplayName: e.assignedByDisplayName,
          dedupeKey: `${userId}::course_assigned::${e.assignmentId}`,
        } as any);
      }

      if (e.status === "passed" || e.status === "withdrawn" || !e.dueDate) continue;
      const rule = ruleByCourseId.get(e.courseId);
      const daysUntilDue = daysUntilDueBangkok(e.dueDate, now);
      if (daysUntilDue === null) continue;

      if (daysUntilDue < 0) {
        const course = await this.courses.get(e.courseId).catch(() => null);
        const courseName = course?.title ?? e.courseId;

        await this.upsert({
          userId,
          type: "overdue",
          message: `${courseName} เกินกำหนด ${Math.abs(daysUntilDue)} วัน (ครบกำหนด ${e.dueDate}) — เรียนต่อ`,
          courseId: e.courseId,
          dedupeKey: `${userId}::overdue::${e.enrollmentId}`,
        } as any);

        if (rule?.notifyManagerOnOverdue) {
          const membership = await this.team.getMembership(userId);
          if (membership) {
            await this.upsert({
              userId: membership.managerId,
              type: "manager_overdue",
              message: `${membership.userDisplayName ?? userId} ค้างรายวิชา "${courseName}" เกินกำหนด`,
              courseId: e.courseId,
              relatedUserId: userId,
              relatedUserDisplayName: membership.userDisplayName,
              dedupeKey: `${membership.managerId}::manager_overdue::${e.enrollmentId}::${userId}`,
            } as any);
          }
        }
      } else {
        for (const daysBeforeStr of rule?.reminderDaysBefore ?? []) {
          const n = Number(daysBeforeStr);
          if (Number.isNaN(n) || daysUntilDue > n || daysUntilDue < 0) continue;
          const course = await this.courses.get(e.courseId).catch(() => null);
          const courseName = course?.title ?? e.courseId;
          await this.upsert({
            userId,
            type: "due_soon",
            message: `รายวิชา "${courseName}" ใกล้ครบกำหนดส่งใน ${daysUntilDue} วัน`,
            courseId: e.courseId,
            dedupeKey: `${userId}::due_soon::${e.courseId}::${daysBeforeStr}`,
          } as any);
        }
      }
    }
  }
}
