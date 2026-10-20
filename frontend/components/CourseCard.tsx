import Link from "next/link";
import { Clock, Lock, Sparkles } from "lucide-react";
import { Pill } from "@/components/ui/Pill";
import type { Course, CourseLevel } from "@/lib/api";
import { totalDurationLabel } from "@/lib/course-summary";
import { courseNameParts } from "@/lib/course-name";

// Beginner / Intermediate / Advanced — matches the color scheme in the NDPP
// curriculum design document (teal-green / amber / crimson).
export const LEVEL_TONE: Record<CourseLevel, "teal" | "amber" | "red"> = {
  "101": "teal",
  "201": "amber",
  "301": "red",
  "401": "red",
  "501": "red",
};

export const LEVEL_COLOR: Record<CourseLevel, string> = {
  // One neutral ramp (darker = harder) so level colours never read as status.
  "101": "rgb(var(--c-gray-400))",
  "201": "rgb(var(--c-gray-500))",
  "301": "rgb(var(--c-gray-600))",
  "401": "rgb(var(--c-gray-700))",
  "501": "rgb(var(--c-ink))",
};

export const LEVEL_LABEL: Record<CourseLevel, string> = {
  "101": "ระดับเริ่มต้น",
  "201": "ระดับกลาง",
  // Names follow the level list in /admin/new-course (Specialist / Professional /
  // Expert); they must stay distinct or the catalog filter shows identical buttons.
  "301": "ระดับสูง (Specialist)",
  "401": "ระดับมืออาชีพ (Professional)",
  "501": "ระดับผู้เชี่ยวชาญ (Expert)",
};

export function getOverviewDueLabel(dueDate: string | null | undefined, today: string | Date = new Date()): string {
  if (!dueDate) return "ไม่มีกำหนดเวลา";
  const due = new Date(`${dueDate}T00:00:00`);
  const todayDate = typeof today === "string" ? new Date(`${today}T00:00:00`) : new Date(today);
  todayDate.setHours(0, 0, 0, 0);
  const diffDays = Math.round((due.getTime() - todayDate.getTime()) / (24 * 60 * 60 * 1000));

  if (diffDays < 0) return `เกินกำหนด ${Math.abs(diffDays)} วัน`;
  if (diffDays === 0) return "ครบกำหนดวันนี้";

  const label = due.toLocaleDateString("th-TH", { day: "numeric", month: "short" });
  return `อีก ${diffDays} วัน (${label})`;
}

export function getCourseCardCtaLabel({
  status,
}: {
  status?: "passed" | "in-progress" | "overdue" | "not-started" | "completed" | string;
}): string {
  if (status === "passed" || status === "completed") return "ดูใบประกาศ";
  if (status === "in-progress" || status === "overdue") return "เรียนต่อ";
  return "ลงทะเบียนเรียน";
}

// Course-code -> logo lookup. Drop files in public/courses/ and add an entry
// here; courses without one just show the level accent bar with no image.
const COURSE_THUMBNAILS: Record<string, string> = {
  NDPP101: "/courses/ndpp101.png",
};

export type CourseCardProps = {
  course: Course;
  href: string;
  locked?: boolean;
  recommended?: boolean;
  progress: number;
  statusLabel: string;
  dueDate?: string; // pre-formatted Thai date, e.g. "15 ส.ค. 2569"
  enrolledCount?: number;
};

export default function CourseCard({
  course,
  href,
  locked,
  recommended,
  progress,
  statusLabel,
  dueDate,
  enrolledCount,
}: CourseCardProps) {
  const thumbnailUrl = COURSE_THUMBNAILS[course.code];
  const accentColor = LEVEL_COLOR[course.level] ?? "#6366f1";

  const passed = statusLabel === "จบแล้ว";
  const ctaLabel = getCourseCardCtaLabel({
    status: passed ? "passed" : statusLabel === "เกินกำหนด" ? "overdue" : statusLabel === "กำลังเรียน" ? "in-progress" : "not-started",
  });

  const nameParts = courseNameParts(course);

  const body = (
    <>
      {thumbnailUrl && (
        <div className="w-full h-14 rounded-lg mb-2.5 flex items-center justify-center overflow-hidden bg-white border border-gray-200">
          <img src={thumbnailUrl} alt={course.title} className="max-h-full max-w-full object-contain" />
        </div>
      )}

      <div className="flex items-center justify-between mb-3">
        <span className="text-[11px] font-bold text-teal bg-tealbg px-2 py-0.5 rounded">{course.code}</span>
        <Pill tone={LEVEL_TONE[course.level]}>{LEVEL_LABEL[course.level]}</Pill>
      </div>

      {recommended && (
        <div className="flex items-center gap-1 text-[11px] text-teal font-semibold mb-1.5">
          <Sparkles size={11} /> แนะนำสำหรับคุณ
        </div>
      )}

      <div className="mb-1.5" style={{ minHeight: 44 }} title={nameParts.full}>
        <div className={`text-[15px] font-semibold text-ink leading-snug break-words ${nameParts.sub ? "line-clamp-2" : "line-clamp-3"}`}>{nameParts.main}</div>
        {nameParts.sub && <div className="text-[12px] text-muted leading-snug line-clamp-2 break-words mt-0.5">{nameParts.sub}</div>}
      </div>

      <div className="flex items-center gap-3 text-[11.5px] text-muted mb-3">
        <span className="flex items-center gap-1">
          <Clock size={12} /> {totalDurationLabel(course.lessonMinutes ?? 0, course.hours, course.durationUnit)}
        </span>
        <span>{course.tag}</span>
      </div>

      {(enrolledCount || dueDate) && (
        <div className="text-[11px] text-muted mb-2">
          {enrolledCount ? `👥 ${enrolledCount} คนกำลังเรียน` : ""}
          {enrolledCount && dueDate ? " · " : ""}
          {dueDate ? `⏰ ${getOverviewDueLabel(dueDate)}` : ""}
        </div>
      )}

      {locked ? (
        <div className="flex items-center gap-1.5 rounded-lg px-3 py-2 bg-gray-100 text-[11.5px] text-muted">
          <Lock size={12} /> ต้องผ่าน {course.prerequisiteCourseCode ?? course.prerequisiteCourseId} · {course.prerequisiteCourseTitle ?? "รายวิชาก่อนหน้า"} ก่อน
        </div>
      ) : progress > 0 ? (
        <div className="mb-2">
          <div className="flex items-center justify-between gap-2 mb-1">
            <div className="rounded-full h-1.5 flex-1" style={{ background: "rgb(var(--c-line))" }}>
              <div
                className="rounded-full h-1.5"
                style={{ width: `${progress}%`, background: progress === 100 ? "rgb(var(--c-ok))" : "rgb(var(--c-ink))" }}
              />
            </div>
            <span className="text-[11px] font-semibold text-muted">{progress}%</span>
          </div>
          <span className="text-[11px] text-muted">{statusLabel}</span>
        </div>
      ) : (
        <div className="mb-2">
          <Pill tone="neutral">{statusLabel}</Pill>
        </div>
      )}

      {!locked &&
        (passed ? (
          <div className="mt-2 w-full text-center rounded-lg border border-gray-300 text-ink text-[13px] font-semibold py-2">
            {ctaLabel}
          </div>
        ) : (
          <div className="mt-2 w-full text-center rounded-lg bg-primary text-primary-fg text-[13px] font-semibold py-2">{ctaLabel}</div>
        ))}
    </>
  );

  if (locked) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white overflow-hidden opacity-70 cursor-not-allowed" role="note" tabIndex={0} aria-label={course.lockReason ?? `รายวิชาถูกล็อก ต้องผ่าน ${course.prerequisiteCourseCode ?? course.prerequisiteCourseId} ${course.prerequisiteCourseTitle ?? ""} ก่อน`}>
        <div className="h-[5px]" style={{ background: accentColor }} />
        <div className="p-5">{body}</div>
      </div>
    );
  }

  return (
    <Link href={href} className="rounded-2xl border border-gray-200 bg-white overflow-hidden hover:shadow-md transition-shadow block">
      <div className="h-[5px]" style={{ background: accentColor }} />
      <div className="p-5">{body}</div>
    </Link>
  );
}
