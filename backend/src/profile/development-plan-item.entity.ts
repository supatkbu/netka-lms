import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

export type DevelopmentPlanStatus = "not_started" | "in_progress" | "completed";
export type DevelopmentPlanGoalType = "COURSE_COMPLETION" | "CERTIFICATION_PREP" | "SKILL_DEVELOPMENT" | "CUSTOM";

// Real Individual Development Plan items — replaces the "Development Plan"
// placeholder that used to just say "รอข้อมูลจริงจาก HR". This doesn't
// actually need external HR data: it's real content authored in-app by the
// employee themselves or their manager/mentor, same as UserGoal already is.
@Entity("development_plan_items")
export class DevelopmentPlanItem {
  @PrimaryGeneratedColumn("uuid")
  itemId: string;

  @Column()
  userId: string;

  @Column()
  title: string;

  @Column({ type: "text", nullable: true })
  description?: string;

  @Column({ nullable: true })
  responsibleDisplayName?: string;

  // Nullable so existing rows (created before this field existed) don't
  // need a backfill — the create-goal wizard always sends one going
  // forward, but older items just render without a type badge.
  @Column({ type: "enum", enum: ["COURSE_COMPLETION", "CERTIFICATION_PREP", "SKILL_DEVELOPMENT", "CUSTOM"], nullable: true })
  goalType?: DevelopmentPlanGoalType;

  // Optional real link to a course — when set, progressPercent is derived
  // from that course's real Enrollment.progressPercent instead of the
  // coarser status-based estimate (see ProfileService.getDevelopmentPlan).
  @Column({ nullable: true })
  relatedCourseId?: string;

  @Column({ type: "date", nullable: true })
  deadline?: string;

  // Who's guiding this item — real, denormalized (no user directory),
  // same convention as TeamMembership.mentorDisplayName.
  @Column({ nullable: true })
  mentorId?: string;

  @Column({ nullable: true })
  mentorDisplayName?: string;

  @Column({ type: "enum", enum: ["not_started", "in_progress", "completed"], default: "not_started" })
  status: DevelopmentPlanStatus;

  // Who created this item (self-authored vs. manager/mentor-assigned) —
  // real, shown so an employee can tell which goals were set by someone else.
  @Column({ nullable: true })
  createdBy?: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
