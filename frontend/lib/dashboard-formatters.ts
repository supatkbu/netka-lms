import { formatDueStatusLabel } from "@/lib/dueStatus";

export function formatDueDateLabel(daysLeft: number, dueDate: string): string {
  return formatDueStatusLabel(daysLeft, dueDate);
}

export function formatScoreDisplay(avgScore: number, attemptCount: number): string {
  if (attemptCount === 0) return "ยังไม่มีคะแนนสอบ";
  return `${Math.round(avgScore)}%`;
}
