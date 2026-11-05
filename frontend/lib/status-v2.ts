// One status rule for every v2 screen (spec §1): >=80 success, 50-79 warning,
// <50 danger, no data = neutral with "—" (never 0%).
export type Status = "success" | "warning" | "danger" | "none";

export function statusFromPercent(value: number | null | undefined): Status {
  if (value == null || !Number.isFinite(value)) return "none";
  if (value >= 80) return "success";
  if (value >= 50) return "warning";
  return "danger";
}

export function formatPercent(value: number | null | undefined, digits = 0): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return `${Number(value.toFixed(digits))}%`;
}

export const STATUS_TEXT_CLASS: Record<Status, string> = {
  success: "text-v2-success",
  warning: "text-v2-warning",
  danger: "text-v2-danger",
  none: "text-v2-sub",
};
export const STATUS_BG_CLASS: Record<Status, string> = {
  success: "bg-v2-success",
  warning: "bg-v2-warning",
  danger: "bg-v2-danger",
  none: "bg-v2-border",
};
