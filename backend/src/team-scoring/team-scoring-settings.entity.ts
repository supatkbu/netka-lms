import { Column, Entity, PrimaryColumn } from "typeorm";

// Single-row config table (Executive Dashboard's "การตั้งค่าแจ้งเตือน" panel) —
// same singleton-by-fixed-id pattern as ExecutiveAlertSettings
// (dashboard/alert-settings.entity.ts). Org-wide Group Score formula
// weights, not per-user/per-team — see TEAM_GROUP_SCORING_DESIGN.md §4/§8
// for how these defaults were chosen and confirmed (formula B,
// point-deduction).
//
// Lives in its own module (not folded into dashboard/alert-settings.entity.ts
// like ExecutiveAlertSettings was) because BOTH DashboardService (executive +
// department Group Score) and TeamService (a manager's own team Group Score)
// need to read it — see team-scoring-settings.module.ts.
@Entity("team_scoring_settings")
export class TeamScoringSettings {
  @PrimaryColumn({ default: "global" })
  id: string;

  // Phase 1 always computes AND returns both the headline Group Score
  // (formula B) and the secondary "X/Y คนผ่านครบ" (formula A) together,
  // regardless of this value — the confirmed decision (design doc §8.1) was
  // the hybrid display, not a togglable single-formula mode. This column
  // exists for forward-compatibility with a possible future toggle rather
  // than anything Phase 1's API branches on.
  @Column({ default: "hybrid" })
  groupScoreModel: "pass-rate" | "deduction" | "hybrid";

  // สอบไม่ผ่านซ้ำ (≥2 ครั้ง) แต่ยังไม่เกินกำหนด — คะแนน/คน
  @Column({ type: "float", default: 6 })
  penaltyAtRisk: number;

  // เกินกำหนดวิชาบังคับแล้ว — คะแนน/คน
  @Column({ type: "float", default: 10 })
  penaltyUrgent: number;

  // เพิ่มเติมต่อสัปดาห์ที่เกินกำหนด (เฉพาะสถานะ urgent) — คะแนน/คน/สัปดาห์
  @Column({ type: "float", default: 2 })
  penaltyPerWeek: number;

  // เพดานของ penaltyPerWeek สะสมต่อคน กันไม่ให้คนเดียวลากคะแนนทีมลง 0 ทั้งหมด
  @Column({ type: "float", default: 12 })
  penaltyPerWeekCap: number;
}
