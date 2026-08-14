import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// Real, in-app-authored "next role" definition — replaces the Career
// Growth card's old "รอข้อมูลจริงจาก HR" placeholder and the Career
// Readiness Checklist's "เกณฑ์ตำแหน่งถัดไป"/"การอนุมัติจากหัวหน้างาน"
// items, same pattern as DevelopmentPlanItem/FeedbackNote: doesn't need an
// external HR feed, just a manager authoring a real target position and
// which real courses actually need to be passed to get there.
//
// One row per employee (their current, single active career goal) — same
// simplicity trade-off as UserGoal.
@Entity("career_goals")
export class CareerGoal {
  @PrimaryGeneratedColumn("uuid")
  goalId: string;

  @Column({ unique: true })
  userId: string;

  @Column()
  targetPosition: string;

  // Real courses (from the catalog, admin/manager-picked) that must be
  // passed for this promotion — readiness % is derived from how many of
  // these the employee has actually passed, not user-entered.
  @Column({ type: "simple-array" })
  requiredCourseIds: string[];

  @Column({ nullable: true })
  setByManagerId?: string;

  @Column({ nullable: true })
  setByManagerDisplayName?: string;

  // "การอนุมัติจากหัวหน้างาน (Manager Review)" — a real boolean the
  // manager toggles once they've reviewed and signed off, not tied to any
  // external approval workflow.
  @Column({ default: false })
  managerApproved: boolean;

  @Column({ nullable: true })
  approvedAt?: Date;

  @CreateDateColumn()
  createdAt: Date;
}
