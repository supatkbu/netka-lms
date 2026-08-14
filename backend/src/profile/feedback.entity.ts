import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// Real feedback from a manager/mentor — replaces the "Feedback จากหัวหน้างาน
// และ Mentor" placeholder. Like DevelopmentPlanItem, this needs no external
// HR data: it's real text a manager/mentor types through the app, stored
// for real, not a fabricated quote.
@Entity("feedback_notes")
export class FeedbackNote {
  @PrimaryGeneratedColumn("uuid")
  feedbackId: string;

  @Column()
  authorId: string;

  @Column({ nullable: true })
  authorDisplayName?: string;

  // "manager" or "mentor" — which real relationship (TeamMembership.managerId
  // vs mentorId) this note came through, so the UI can label it correctly.
  @Column({ type: "enum", enum: ["manager", "mentor"] })
  authorRole: "manager" | "mentor";

  @Column()
  recipientId: string;

  @Column({ type: "text" })
  text: string;

  // Real two-way acknowledgment — the recipient explicitly confirms they've
  // read this note (see ProfileService.acknowledgeFeedback), rather than
  // feedback just being a one-way broadcast the employee may never have
  // actually seen.
  @Column({ default: false })
  acknowledged: boolean;

  @Column({ type: "timestamp", nullable: true })
  acknowledgedAt?: Date;

  @CreateDateColumn()
  createdAt: Date;
}
