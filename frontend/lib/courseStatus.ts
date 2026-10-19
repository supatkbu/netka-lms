import { CourseStatus } from "@/lib/api";

// Status dashboard (Section 1 of the admin course-authoring plan). Five
// deliberately distinct colors — Pill's shared 4 tones (neutral/amber/teal/red)
// can't tell "ready" and "published" apart, so this stays a local palette
// instead of stretching Pill for one special case. Shared between the admin
// dashboard summary (app/(app)/admin) and the full course list
// (app/(app)/admin/courses) so the two never drift out of sync.
export const STATUS_META: Record<CourseStatus, { label: string; text: string; bg: string }> = {
  draft: { label: "ร่าง", text: "rgb(var(--c-muted))", bg: "rgb(var(--c-line))" },
  review: { label: "รอตรวจสอบ", text: "rgb(var(--c-amber))", bg: "rgb(var(--c-amberbg))" },
  ready: { label: "พร้อมเผยแพร่", text: "rgb(var(--c-ok))", bg: "rgb(var(--c-okbg))" },
  published: { label: "เผยแพร่แล้ว", text: "rgb(var(--c-ok))", bg: "rgb(var(--c-okbg))" },
  needs_revision: { label: "ต้องแก้ไข", text: "rgb(var(--c-red))", bg: "rgb(var(--c-redbg))" },
};

export const STATUS_ORDER: CourseStatus[] = ["draft", "review", "ready", "published", "needs_revision"];
