const DAY_MS = 86_400_000;

function bangkokDateKey(value: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(value);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function epochDay(dateKey: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateKey);
  if (!match) return null;
  return Math.floor(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / DAY_MS);
}

export function getDueStatus(dueDate: string | null | undefined, now = new Date(), reminderDays = 7) {
  if (!dueDate) return null;
  const due = epochDay(dueDate);
  const today = epochDay(bangkokDateKey(now));
  if (due === null || today === null) return null;
  const daysUntilDue = due - today;
  return {
    daysUntilDue,
    overdue: daysUntilDue < 0,
    dueToday: daysUntilDue === 0,
    dueSoon: daysUntilDue >= 0 && daysUntilDue <= reminderDays,
  };
}

export function formatDueStatusLabel(daysUntilDue: number, dueDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dueDate);
  const label = match
    ? new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", timeZone: "UTC" }).format(
        new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
      )
    : dueDate;
  if (daysUntilDue < 0) return `เกินกำหนด ${Math.abs(daysUntilDue)} วัน (${label})`;
  if (daysUntilDue === 0) return `ครบกำหนดวันนี้ (${label})`;
  return `อีก ${daysUntilDue} วัน (${label})`;
}

export function getDeadlineBuckets<T extends { status: string; dueDate?: string | null }>(
  enrollments: T[],
  now = new Date(),
  reminderDays = 7
): { overdue: T[]; dueSoon: T[] } {
  const active = enrollments.filter((item) => item.status !== "passed" && item.status !== "completed" && item.status !== "withdrawn" && item.status !== "cancelled" && !!item.dueDate);
  return {
    overdue: active.filter((item) => getDueStatus(item.dueDate, now, reminderDays)?.overdue),
    dueSoon: active.filter((item) => getDueStatus(item.dueDate, now, reminderDays)?.dueSoon),
  };
}
