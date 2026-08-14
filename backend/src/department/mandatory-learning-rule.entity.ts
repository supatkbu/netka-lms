import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// Admin-authored version of "ตั้งกฎบังคับเรียน" (Section 1-3 of the plan) —
// distinct from the simpler, pre-seeded MandatoryCourseRule (Section 12 of
// the original Netka System course plan, one department -> one course per
// row, no admin UI). That table is untouched and still enforced exactly as
// before; EnrollmentsService.syncMandatoryEnrollments() now ALSO checks
// rules created here, so both real sources combine rather than one
// replacing the other.
//
// Trimmed to the fields DepartmentService.getRuleCourseTargets() and
// NotificationsService's overdue/due-soon reminder logic actually read
// (verified by grepping every consumer, not just trusting old comments —
// several fields here used to be documented as "captured but unenforced"
// when in fact notifyManagerOnOverdue/reminderDaysBefore WERE already real).
// Removed for being write-only with zero consumers anywhere: positions,
// learningPaths, employeeTypes (no user-attribute table to match them
// against — informational only), minPassScore, requireSequential,
// requireQuizBeforeFinish, requireBeforeSystemAccess, recertifyMonths
// (no gate/scheduler reads any of these), notifyChannels, and the four
// policyXxx flags (no auto-policy-execution infrastructure exists).
@Entity("mandatory_learning_rules")
export class MandatoryLearningRule {
  @PrimaryGeneratedColumn("uuid")
  ruleId: string;

  @Column()
  name: string;

  // Empty/null = applies to every department (matches the plan's own
  // department list — Sales/Presales/Engineer/Support/Dev/Management —
  // rather than inventing new department values nothing else in the app
  // recognizes).
  @Column({ type: "simple-array", nullable: true })
  departments?: string[];

  @Column({ type: "simple-array" })
  courseIds: string[];

  // Real — sets each auto-enrollment's dueDate (getRuleCourseTargets).
  @Column({ default: 30 })
  deadlineDays: number;

  // Real — NotificationsService reads both to decide when/who to remind.
  @Column({ type: "simple-array", nullable: true })
  reminderDaysBefore?: string[];

  @Column({ default: false })
  notifyManagerOnOverdue: boolean;

  @Column({ default: true })
  isDraft: boolean;

  @CreateDateColumn()
  createdAt: Date;
}
