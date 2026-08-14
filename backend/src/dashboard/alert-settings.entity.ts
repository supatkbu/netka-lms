import { Column, Entity, PrimaryColumn } from "typeorm";

// Single-row config table (Executive Dashboard's "Settings" menu) — there's
// only ever one set of org-wide alert thresholds, so this is a singleton
// keyed by a fixed id rather than a full settings-per-user model.
@Entity("executive_alert_settings")
export class ExecutiveAlertSettings {
  @PrimaryColumn({ default: "global" })
  id: string;

  // Department Performance alert fires when a department's completion rate
  // (with >=3 enrollments, to avoid noise from a single data point) falls
  // below this.
  @Column({ default: 60 })
  completionRateThreshold: number;

  // Course Performance alert fires when a course's quiz pass rate (with
  // >=3 learners) falls below this.
  @Column({ default: 50 })
  passRateThreshold: number;
}
