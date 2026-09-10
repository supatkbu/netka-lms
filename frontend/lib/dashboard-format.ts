import type { Enrollment } from "@/lib/api";
import { formatDueStatusLabel } from "@/lib/dueStatus";

export function formatDueDateLabel(daysLeft: number, dueDate: string): string {
  return formatDueStatusLabel(daysLeft, dueDate);
}

export function formatScoreDisplay(avgScore: number, attemptCount: number): string {
  if (attemptCount === 0) return "ยังไม่มีคะแนนสอบ";
  return `${Math.round(avgScore)}%`;
}

export function resolveEnrollmentProgress(
  enrollment: Pick<Enrollment, "status" | "progressPercent"> | undefined,
  overallProgress?: number,
  lessonProgress?: number,
): number {
  if (!enrollment) return 0;
  if (enrollment.status === "passed") return enrollment.progressPercent ?? 100;
  if (enrollment.status === "in-progress") return overallProgress ?? lessonProgress ?? 0;
  return enrollment.progressPercent ?? 0;
}
