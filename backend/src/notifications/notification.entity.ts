import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// Real, persisted notifications — computed on-demand (see
// NotificationsService.getForUser) rather than pushed by a background job,
// since no cron/scheduler infrastructure exists anywhere in this app.
@Entity("notifications")
export class Notification {
  @PrimaryGeneratedColumn("uuid")
  notificationId: string;

  // Recipient — a learner (due_soon/overdue) or their manager (manager_overdue).
  @Column()
  userId: string;

  @Column({
    type: "enum",
    enum: [
      "due_soon",
      "overdue",
      "manager_overdue",
      "course_assigned",
      "discussion_reply",
      "discussion_mention",
      "discussion_verified",
      "discussion_more_info_requested",
      "discussion_followed_product_new_topic",
      "discussion_sla_breach",
      "discussion_kb_promoted",
      "discussion_content_moderated",
      "announcement",
      "course_completed_manager",
      "content_review_requested",
      "content_review_result",
      "certificate_issued",
      "course_content_updated",
      "training_session_booked",
      "training_session_waitlisted",
      "training_session_promoted",
      "training_session_cancelled",
    ],
  })
  type:
    | "due_soon"
    | "overdue"
    | "manager_overdue"
    | "course_assigned"
    | "discussion_reply"
    | "discussion_mention"
    | "discussion_verified"
    | "discussion_more_info_requested"
    | "discussion_followed_product_new_topic"
    | "discussion_sla_breach"
    | "discussion_kb_promoted"
    | "discussion_content_moderated"
    | "announcement"
    // Workflow 28 ("การประเมินโดยหัวหน้า") ขั้นตอน 1-2: "พนักงานเรียนจบ
    // หลักสูตร" -> "ระบบแจ้งหัวหน้างาน" — ผู้รับคือหัวหน้าจริง (TeamMembership),
    // relatedUserId/relatedUserDisplayName คือพนักงานที่เรียนจบ (ดู
    // NotificationsService.notifyManagerCourseCompleted)
    | "course_completed_manager"
    // Workflow 30 ("Content Review") ขั้นตอน 4 "เลือก Reviewer" — ผู้รับคือ
    // reviewer ที่ถูกเลือก, relatedUserId/relatedUserDisplayName คือ Course
    // Owner ที่ส่ง review (ดู ContentReviewService.submitForReview)
    | "content_review_requested"
    // Workflow 30 ขั้นตอน "ผล Review" -> "พร้อม Publish" / "ส่งกลับผู้สร้าง"
    // — ผู้รับคือ Course Owner (submittedBy), relatedUserId/
    // relatedUserDisplayName คือ reviewer ที่ตรวจ (ดู
    // ContentReviewService.submitResult)
    | "content_review_result"
    // Workflow 29 ("การออก Certificate") ขั้นตอน "แจ้งผู้เรียน" — ผู้รับคือ
    // ผู้เรียนเอง (ตรงข้ามกับ course_completed_manager ที่แจ้งหัวหน้า), ยิงจาก
    // จุดเดียวกับที่ certificate ถูกออกจริง (ดู
    // NotificationsService.notifyCertificateIssued)
    | "certificate_issued"
    // Workflow 32 ("การแก้ไขหลักสูตรที่ Publish แล้ว") ขั้นตอน "แจ้งผู้เรียนที่
    // ได้รับผลกระทบ" — ผู้รับคือทุกคนที่ลงทะเบียนวิชานี้อยู่ (ไม่รวม withdrawn)
    // ตอนที่ revision ถูก publish จริง (ดู
    // NotificationsService.notifyCourseContentUpdated /
    // CourseRevisionService.publishRevision)
    | "course_content_updated"
    // Onsite Training Sessions (ONSITE_TRAINING_SESSION_DESIGN.md §4.3/§5) —
    // real, write-time-triggered events (booking/waitlist/promotion/
    // cancellation actually happening), same convention as
    // discussion_*/certificate_issued above, not the due_soon/overdue
    // read-time-recompute pattern. Fired from
    // TrainingSessionsService.book/cancel/cancelWholeSession via
    // NotificationsService.notifyTrainingSessionEvent below.
    | "training_session_booked"
    | "training_session_waitlisted"
    | "training_session_promoted"
    | "training_session_cancelled";

  @Column({ type: "text" })
  message: string;

  @Column({ nullable: true })
  courseId?: string;

  // Discussion-specific context — nullable, only set by discussion_* types.
  @Column({ nullable: true })
  topicId?: string;

  @Column({ nullable: true })
  replyId?: string;

  // Who the notification is ABOUT, when that's not the recipient (e.g. a
  // manager_overdue notification is about one of their reports) — same
  // denormalized-display-name convention as TeamMembership/Enrollment,
  // since no user directory exists to join against.
  @Column({ nullable: true })
  relatedUserId?: string;

  @Column({ nullable: true })
  relatedUserDisplayName?: string;

  // Idempotency key ("<userId>::<type>::<courseId>::<relatedUserId>::<bucket>")
  // — checked before every insert so recomputing on every read never
  // duplicates a notification that already exists.
  @Column({ unique: true })
  dedupeKey: string;

  @Column({ default: false })
  read: boolean;

  @CreateDateColumn()
  createdAt: Date;
}
