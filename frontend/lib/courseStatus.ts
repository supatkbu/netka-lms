import { CourseStatus } from "@/lib/api";

// Status dashboard (Section 1 of the admin course-authoring plan). Five
// deliberately distinct colors — Pill's shared 4 tones (neutral/amber/teal/red)
// can't tell "ready" and "published" apart, so this stays a local palette
// instead of stretching Pill for one special case. Shared between the admin
// dashboard summary (app/(app)/admin) and the full course list
// (app/(app)/admin/courses) so the two never drift out of sync.
export const STATUS_META: Record<CourseStatus, { label: string; text: string; bg: string }> = {
  draft: { label: "ร่าง", text: "#4B5563", bg: "#EEF0F3" },
  review: { label: "รอตรวจสอบ", text: "#C88A00", bg: "#FBF1DC" },
  ready: { label: "พร้อมเผยแพร่", text: "#0F766E", bg: "#E6F4F2" },
  published: { label: "เผยแพร่แล้ว", text: "#15803D", bg: "#DCFCE7" },
  needs_revision: { label: "ต้องแก้ไข", text: "#B3261E", bg: "#FBEAE9" },
};

export const STATUS_ORDER: CourseStatus[] = ["draft", "review", "ready", "published", "needs_revision"];
