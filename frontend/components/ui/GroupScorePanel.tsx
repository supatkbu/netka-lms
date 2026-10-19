"use client";

// Group Score (TEAM_GROUP_SCORING_DESIGN.md) — shared presentation pieces for
// the Executive Dashboard's team/department cards+table and the Manager Team
// Dashboard's own-team header, so all three places render this exact same
// number/list the exact same way instead of three slightly different copies.

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { AtRiskMember } from "@/lib/api";

// 🟢 ≥85 · 🟡 60-84 · 🔴 <60 (design doc §5.1). Presentational tiers only —
// NOT wired to ExecutiveAlertSettings/TeamScoringSettings (those don't have
// a Group Score color threshold of their own in Phase 1's confirmed scope,
// see §8) — a deliberate, documented Phase 1 simplification.
// Group Score starts at 100 and loses points only for people who are overdue on
// a mandatory course or have failed it repeatedly. "คนสถานะปกติ" counts the
// people with no such penalty — NOT the people who finished every mandatory
// course (that is the separate "รายวิชาบังคับ ผ่านครบ" card).
export const GROUP_SCORE_HELP =
  "Group Score เริ่มที่ 100 และหักคะแนนเมื่อมีผู้เกินกำหนดหรือสอบไม่ผ่านซ้ำในรายวิชาบังคับ · คนสถานะปกติ = คนที่ไม่เกินกำหนดและไม่สอบไม่ผ่านซ้ำ ไม่ได้หมายถึงเรียนรายวิชาบังคับจบครบ";

export function groupScoreColor(score: number): string {
  return score >= 85 ? "rgb(var(--c-ok))" : score >= 60 ? "rgb(var(--c-amber))" : "rgb(var(--c-red))";
}

// Headline number + "X/Y คนสถานะปกติ" secondary fraction (hybrid display,
// design doc §4/§8.1) — null groupScore means nobody in this group has any
// real mandatory course at all (design doc §7 edge case), shown as
// "ยังไม่มีวิชาบังคับ" instead of a fake 100.
export function GroupScoreDisplay({
  groupScore,
  passedMemberCount,
  mandatoryMemberCount,
  smallGroup,
  compact,
}: {
  groupScore: number | null;
  passedMemberCount: number;
  mandatoryMemberCount: number;
  smallGroup?: boolean;
  // Table-cell context (executive/page.tsx's department table) — smaller
  // number, single line, no small-group note (the note only makes sense
  // next to the bigger KPI-card version).
  compact?: boolean;
}) {
  if (groupScore === null) {
    return <div className="text-[12px] text-muted">ยังไม่มีวิชาบังคับ</div>;
  }
  return (
    <div>
      <div className="flex items-baseline gap-2">
        <span className={compact ? "text-[14px] font-bold" : "text-2xl font-bold"} style={{ color: groupScoreColor(groupScore) }}>
          {groupScore}
        </span>
        <span className="text-[11px] text-muted" title={GROUP_SCORE_HELP}>
          {passedMemberCount}/{mandatoryMemberCount} คนสถานะปกติ
        </span>
      </div>
      {/* ทีมขนาดเล็ก (mandatoryMemberCount น้อย) — คะแนนแกว่งง่าย เตือนไม่ให้
          ตีความเทียบเท่าทีมใหญ่ตรงๆ (design doc §7) */}
      {!compact && smallGroup && <div className="text-[10px] text-muted mt-0.5">ทีมขนาดเล็ก — ตัวเลขอาจแกว่งง่าย</div>}
    </div>
  );
}

const HEALTH_LABEL: Record<"at-risk" | "urgent", string> = {
  "at-risk": "สอบไม่ผ่าน (กำลังพยายาม)",
  urgent: "เกินกำหนด / ไม่เข้าสอบ",
};

// "[ดูรายชื่อ ▾]" — bounded (top 10, from the backend) expandable list of
// exactly who's dragging the score down. Only ever render this where the
// caller is already executive/admin or a manager looking at their own team —
// see AtRiskMember's doc comment in lib/api.ts.
export function AtRiskMembersList({ members }: { members: AtRiskMember[] }) {
  const [open, setOpen] = useState(false);
  if (members.length === 0) return null;
  return (
    <div className="mt-1.5">
      <button onClick={() => setOpen((v) => !v)} className="flex items-center gap-1 text-[11px] font-semibold text-teal">
        ดูรายชื่อ ({members.length}) {open ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
      </button>
      {open && (
        <div className="mt-1.5 flex flex-col gap-1.5 rounded-lg bg-surface p-2.5">
          {members.map((m) => (
            <div key={`${m.userId}-${m.courseTitle}`} className="text-[11px] leading-snug">
              <span className="font-semibold text-ink">{m.name}</span>{" "}
              <span className="text-muted">
                — {HEALTH_LABEL[m.health]} · {m.courseTitle}
                {m.daysOverdue != null && ` · เกิน ${m.daysOverdue} วัน`} · เสีย {m.pointsLost} คะแนน
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
