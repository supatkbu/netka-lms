import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

// Mirrors the ENROLLMENT table from LMS_ER_Diagram.png
//
// The unique index below is a real fix, not decoration: both create()
// (self-enroll) and syncMandatoryEnrollments() (department auto-assign)
// used to do a plain check-then-insert with no DB-level guard, so two
// requests landing within the same few milliseconds (e.g. dashboard/catalog/
// path all loading around the same time, each independently triggering the
// mandatory-course sync) could both pass the "does this exist yet" check
// before either had committed, and both insert — confirmed in production
// data as 4 duplicate rows for one real user+course. See
// EnrollmentsService.create/syncMandatoryEnrollments for how the two write
// paths now handle a real conflict instead of relying on the pre-check alone.
@Entity("enrollments")
@Index(["userId", "courseId"], { unique: true })
export class Enrollment {
  @PrimaryGeneratedColumn("uuid")
  enrollmentId: string;

  @Column()
  userId: string;

  // Denormalized display name — there's no USER/HRIS table in this backend
  // yet (Phase 2 scope, see CLAUDE.md) to resolve a Keycloak user id to a
  // real name, so the enrolling/assigning flow captures it at write time
  // instead of the Manager Console showing a raw UUID.
  @Column({ nullable: true })
  userDisplayName?: string;

  @Column()
  courseId: string;

  @Column({ type: "enum", enum: ["self", "assigned"], default: "self" })
  type: "self" | "assigned";

  @Column({ nullable: true })
  assignedBy?: string;

  // Same denormalized-display-name convention as userDisplayName above —
  // lets the Dashboard show a real assigner name instead of the previous
  // hardcoded "หัวหน้างาน"/"นโยบายแผนก" literal.
  @Column({ nullable: true })
  assignedByDisplayName?: string;

  // "เลือกบังคับหรือแนะนำ" (Workflow 22) — null for self-enrollments.
  // Department-policy auto-sync rows are mandatory; legacy rows created
  // before that classification was persisted may still contain null.
  @Column({ type: "enum", enum: ["mandatory", "recommended"], nullable: true })
  assignmentType?: "mandatory" | "recommended";

  // "ระบุเหตุผลการมอบหมาย" (Workflow 22) — denormalized from the
  // LearningAssignment row this enrollment was created from (same
  // denormalization convention as userDisplayName above, since there's no
  // join available to the frontend). Null for self-enrollments and for
  // department-policy auto-sync rows (see DEPARTMENT_POLICY_ASSIGNER in
  // enrollments.service.ts), which were never a one-off manager decision.
  @Column({ type: "text", nullable: true })
  reason?: string;

  // Links back to the LearningAssignment batch this row was created from
  // (see courses.module.ts's assignToDepartment) — without this, N
  // Enrollment rows created from one bulk assignment had nothing tying them
  // together as the same event.
  @Column({ nullable: true })
  assignmentId?: string;

  // "withdrawn" = ผู้เรียนยกเลิกการลงทะเบียนเอง (ปิด gap: เดิมมีแต่ enroll
  // ไม่มี unenroll เลย) — เก็บแถวไว้เป็นประวัติแทนการลบ เพื่อไม่ให้เสีย
  // audit trail ว่าเคยลงทะเบียน/ยกเลิกเมื่อไหร่
  @Column({ type: "enum", enum: ["in-progress", "passed", "overdue", "withdrawn"], default: "in-progress" })
  status: "in-progress" | "passed" | "overdue" | "withdrawn";

  @Column({ type: "timestamp", nullable: true })
  withdrawnAt?: Date;

  @Column({ type: "text", nullable: true })
  withdrawReason?: string;

  // Real completion percentage — Moodle's core_completion_get_course_completion_status
  // isn't wired to any endpoint yet (see MoodleClient.getUserCompletion), so
  // this is set at enrollment-creation time / by the Retry Loop for now
  // rather than left as a UI-only guess.
  @Column({ type: "int", nullable: true })
  progressPercent?: number;

  @Column({ nullable: true })
  dueDate?: string;

  // Learner-set target date for the certification/exam this course leads to
  // (the "กำหนดวันครบกำหนดของใบรับรอง" widget on the lesson-player page) —
  // plain string like dueDate above (YYYY-MM-DD from a <input type="date">),
  // not a real deadline enforced anywhere server-side; purely the learner's
  // own planning target, self-service (see
  // EnrollmentsController.updateExamTargetDate, which — like withdraw()
  // below — only lets the enrollment's own owner set it, not a
  // manager/admin). Scoped to THIS enrollment (one course), not a
  // course-agnostic "program" concept — the cross-course NDPP curriculum
  // grouping was explicitly deferred as separate future work.
  @Column({ nullable: true })
  examTargetDate?: string;

  @CreateDateColumn()
  createdAt: Date;

  // Real "when did this row last change status" timestamp — used by the
  // employee dashboard's weekly learning-hours tracker (profile/profile.service.ts)
  // to attribute a course's hours to the week it was actually passed in,
  // since there's no separate lesson-by-lesson time-tracking system.
  @UpdateDateColumn()
  updatedAt: Date;
}
