import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from "typeorm";

// ONSITE_TRAINING_SESSION_DESIGN.md §4.2 — one row per (learner × round).
// bookedAt doubles as the waitlist's real FIFO order (see
// TrainingSessionsService.cancel's promotion query, `ORDER BY bookedAt ASC`)
// — deliberately no separate `position` column, since that would just be a
// second, redundant source of truth for the same ordering.
export const TRAINING_SESSION_BOOKING_STATUSES = ["confirmed", "waitlisted", "cancelled", "attended", "no_show"] as const;
export type TrainingSessionBookingStatus = (typeof TRAINING_SESSION_BOOKING_STATUSES)[number];

// Unique (sessionId, userId) — a learner can never hold two live rows for
// the same round (§8 "จองรอบเดียวกันซ้ำ"). Rebooking after a self-cancel
// reuses this same row (see TrainingSessionsService.book) rather than
// inserting a second one, since the constraint would reject that anyway.
@Entity("training_session_bookings")
@Index(["sessionId", "userId"], { unique: true })
export class TrainingSessionBooking {
  @PrimaryGeneratedColumn("uuid")
  bookingId: string;

  @Column()
  sessionId: string;

  @Column()
  userId: string;

  @Column({ nullable: true })
  userDisplayName?: string;

  @Column({ type: "enum", enum: TRAINING_SESSION_BOOKING_STATUSES })
  status: TrainingSessionBookingStatus;

  @CreateDateColumn()
  bookedAt: Date;

  // Set only when a waitlisted booking is auto-promoted to confirmed after
  // someone else's cancellation (§5.2) — null for a booking that was
  // confirmed from the start.
  @Column({ type: "timestamp", nullable: true })
  promotedAt?: Date;

  // Set when an admin marks this booking attended/no_show after the real
  // session date has passed (§5.3) — null until that happens.
  @Column({ type: "timestamp", nullable: true })
  decidedAt?: Date;
}
