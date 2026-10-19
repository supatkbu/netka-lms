export type ProgressTone = "teal" | "amber" | "red";

export interface ProgressStatusRow {
  status: string;
  latestScore?: number;
  bestScore?: number;
  passScore?: number;
}

// Single source of truth for the "เกินกำหนด" / "เสร็จแล้ว" / "ยังไม่ผ่านการทดสอบ" /
// "กำลังเรียน" badge — previously copy-pasted (with slightly different passed
// labels: "เสร็จแล้ว" / "ผ่านแล้ว" / "จบแล้ว") across manager/page.tsx,
// manager/reports/page.tsx, and manager/members/page.tsx. "เสร็จแล้ว" only
// ever reflects a real quiz pass (status only becomes "passed" once the
// score meets the course's real passScore) — within "in-progress", this
// further splits "hasn't attempted yet" from "attempted and the score
// didn't meet the required %".
export function statusMeta(r: ProgressStatusRow): { label: string; tone: ProgressTone; isOverdue: boolean } {
  if (r.status === "passed") return { label: "เสร็จแล้ว", tone: "teal", isOverdue: false };
  if (r.status === "overdue") return { label: "เกินกำหนด", tone: "red", isOverdue: true };
  const notYetPassed = r.latestScore !== undefined && r.passScore !== undefined && r.latestScore < r.passScore;
  return notYetPassed
    ? { label: "ยังไม่ผ่านการทดสอบ", tone: "red", isOverdue: false }
    : { label: "กำลังเรียน", tone: "amber", isOverdue: false };
}

// "คะแนนล่าสุด" alone contradicts a "เสร็จแล้ว" badge when the learner passed
// earlier and then retook the exam with a lower score. Show the best score
// beside the latest one whenever they differ.
export function scoreLabel(r: ProgressStatusRow): string {
  if (r.latestScore === undefined) return "-";
  if (r.bestScore !== undefined && r.bestScore !== r.latestScore) return `${r.latestScore}% · สูงสุด ${r.bestScore}%`;
  return `${r.latestScore}%`;
}
