import { Column, Entity, PrimaryColumn } from "typeorm";

// Real, employee-editable goals shown on the dashboard header ("เป้าหมาย
// ไตรมาสนี้" / "เป้าหมายรายสัปดาห์" in the mockup) — a free-text quarterly
// goal plus a weekly study-hours target the employee sets for themselves.
// No HR-defined OKR system exists, so this is the employee's own stated
// intent, not something assigned top-down.
@Entity("user_goal")
export class UserGoal {
  @PrimaryColumn()
  userId: string;

  @Column({ type: "text", nullable: true })
  quarterlyGoalText?: string;

  @Column({ default: 5 })
  weeklyHoursGoal: number;
}
