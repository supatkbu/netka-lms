import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// Onsite/Blended Training Session (ONSITE_TRAINING_SESSION_DESIGN.md §4.1) —
// one row per real, dated/located/capacity-limited "รอบอบรม" for a Workshop
// Lesson. Scoped to lessonId (not just courseId) because a course can have
// more than one Workshop Lesson, each needing its own independent set of
// rounds — booking a round for Lesson A must never satisfy Lesson B's
// completionRule:"session_attendance" gate (see ContentService's
// checkSessionAttendanceSatisfied).
export const TRAINING_SESSION_STATUSES = ["scheduled", "cancelled"] as const;
export type TrainingSessionStatus = (typeof TRAINING_SESSION_STATUSES)[number];

@Entity("training_sessions")
export class TrainingSession {
  @PrimaryGeneratedColumn("uuid")
  sessionId: string;

  @Column()
  courseId: string;

  @Column()
  lessonId: string;

  // e.g. "รอบที่ 1 — 15 ส.ค. 2569" — admin-authored, not derived from
  // startAt, so it can carry a batch/cohort label if the admin wants one.
  @Column()
  title: string;

  @Column({ type: "timestamp" })
  startAt: Date;

  @Column({ type: "timestamp", nullable: true })
  endAt?: Date;

  // Free-text location (§3 decision: no separate Venue entity) — "ห้อง
  // ประชุม A ชั้น 3 สำนักงานใหญ่" or a video-call link for the blended case,
  // whatever the admin actually types.
  @Column({ type: "text" })
  location: string;

  @Column({ type: "int" })
  capacity: number;

  // Free-text instructor name (same §3 "no separate entity, just free text"
  // philosophy as `location` above — no Instructor/Trainer entity/FK).
  // Nullable/optional: rounds created before this field existed have no
  // value here, and an admin editing an older round shouldn't be forced to
  // backfill it just to change something unrelated.
  @Column({ type: "varchar", nullable: true })
  instructor?: string;

  // "cancelled" = the whole round was called off by an admin (see
  // TrainingSessionsService.update's status:"cancelled" branch, which also
  // cancels every active booking and notifies everyone affected) — distinct
  // from an individual learner cancelling their own seat (that's on
  // TrainingSessionBooking.status instead, this row stays "scheduled").
  @Column({ type: "enum", enum: TRAINING_SESSION_STATUSES, default: "scheduled" })
  status: TrainingSessionStatus;

  @Column()
  createdBy: string;

  @Column({ nullable: true })
  createdByDisplayName?: string;

  @CreateDateColumn()
  createdAt: Date;
}
