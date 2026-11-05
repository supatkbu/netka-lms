"use client";

import Link from "next/link";
import { Clock, LayoutGrid, List, Lock, Sparkles, Table2 } from "lucide-react";
import { Course } from "@/lib/api";
import { LEVEL_COLOR, LEVEL_LABEL, getCourseCardCtaLabel, getOverviewDueLabel } from "@/components/CourseCard";
import { totalDurationLabel } from "@/lib/course-summary";
import { courseNameParts } from "@/lib/course-name";

export type CatalogViewMode = "grid" | "list" | "table";

export const CATALOG_VIEW_MODES: { value: CatalogViewMode; label: string; icon: typeof LayoutGrid }[] = [
  { value: "grid", label: "การ์ด", icon: LayoutGrid },
  { value: "list", label: "รายการ", icon: List },
  { value: "table", label: "ตาราง", icon: Table2 },
];

const VIEW_STORAGE_KEY = "catalog.viewMode";

// Per-viewer convenience only — storage can be unavailable (private window,
// blocked site data), so every access is guarded and "grid" is the default.
export function loadCatalogViewMode(): CatalogViewMode {
  try {
    const v = window.localStorage.getItem(VIEW_STORAGE_KEY);
    return v === "list" || v === "table" ? v : "grid";
  } catch {
    return "grid";
  }
}

export function saveCatalogViewMode(mode: CatalogViewMode) {
  try {
    window.localStorage.setItem(VIEW_STORAGE_KEY, mode);
  } catch {
    // ignore — the toggle still works for this page view
  }
}

export function CatalogViewToggle({ value, onChange }: { value: CatalogViewMode; onChange: (mode: CatalogViewMode) => void }) {
  return (
    <div role="group" aria-label="รูปแบบการแสดงรายวิชา" className="inline-flex rounded-lg border border-gray-200 p-0.5 bg-white">
      {CATALOG_VIEW_MODES.map(({ value: mode, label, icon: Icon }) => {
        const active = mode === value;
        return (
          <button
            key={mode}
            type="button"
            onClick={() => onChange(mode)}
            aria-pressed={active}
            title={`แสดงแบบ${label}`}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[12px] font-semibold transition-colors ${
              active ? "bg-ink text-page" : "text-muted hover:text-ink"
            }`}
          >
            <Icon size={14} />
            <span className="hidden sm:inline">{label}</span>
          </button>
        );
      })}
    </div>
  );
}

export type CatalogItemProps = {
  course: Course;
  href: string;
  locked: boolean;
  recommended: boolean;
  progress: number;
  statusLabel: string;
  dueDate?: string;
};

function ctaFor(statusLabel: string) {
  return getCourseCardCtaLabel({
    status:
      statusLabel === "จบแล้ว" ? "passed" : statusLabel === "เกินกำหนด" ? "overdue" : statusLabel === "กำลังเรียน" ? "in-progress" : "not-started",
  });
}

function lockText(course: Course) {
  return `ต้องผ่าน ${course.prerequisiteCourseCode ?? course.prerequisiteCourseId} · ${course.prerequisiteCourseTitle ?? "รายวิชาก่อนหน้า"} ก่อน`;
}

function ProgressBar({ progress }: { progress: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="rounded-full h-1.5 flex-1 min-w-[60px]" style={{ background: "rgb(var(--c-line))" }}>
        <div className="rounded-full h-1.5" style={{ width: `${progress}%`, background: progress === 100 ? "rgb(var(--c-ok))" : "rgb(var(--c-ink))" }} />
      </div>
      <span className="text-[11px] font-semibold text-muted w-8 text-right">{progress}%</span>
    </div>
  );
}

// Wide one-row-per-course layout: title + meta on the left, status/CTA right.
export function CourseListItem({ course, href, locked, recommended, progress, statusLabel, dueDate }: CatalogItemProps) {
  const inner = (
    <>
      <div className="w-1.5 self-stretch rounded-full shrink-0" style={{ background: LEVEL_COLOR[course.level] ?? "#6366f1" }} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap mb-0.5">
          <span className="text-[11px] font-bold text-teal bg-tealbg px-2 py-0.5 rounded">{course.code}</span>
          <span className="text-[11px] text-muted">{LEVEL_LABEL[course.level]}</span>
          {recommended && (
            <span className="flex items-center gap-1 text-[11px] text-teal font-semibold">
              <Sparkles size={11} /> แนะนำสำหรับคุณ
            </span>
          )}
        </div>
        <div title={courseNameParts(course).full}>
          <div className={`text-[14px] font-semibold text-ink ${courseNameParts(course).sub ? "truncate" : "line-clamp-2 break-words"}`}>{courseNameParts(course).main}</div>
          {courseNameParts(course).sub && <div className="text-[12px] text-muted truncate">{courseNameParts(course).sub}</div>}
        </div>
        <div className="flex items-center gap-3 text-[11.5px] text-muted mt-0.5 flex-wrap">
          <span className="flex items-center gap-1">
            <Clock size={12} /> {totalDurationLabel(course.lessonMinutes ?? 0, course.hours, course.durationUnit)}
          </span>
          {course.tag && <span>{course.tag}</span>}
          {dueDate && <span>⏰ {getOverviewDueLabel(dueDate)}</span>}
        </div>
      </div>
      <div className="w-full sm:w-56 shrink-0 flex flex-col gap-1.5">
        {locked ? (
          <span className="flex items-center gap-1.5 text-[11.5px] text-muted">
            <Lock size={12} /> {lockText(course)}
          </span>
        ) : (
          <>
            {progress > 0 ? <ProgressBar progress={progress} /> : null}
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] text-muted">{statusLabel}</span>
              <span className="rounded-lg bg-primary text-primary-fg text-[12px] font-semibold px-3 py-1.5">{ctaFor(statusLabel)}</span>
            </div>
          </>
        )}
      </div>
    </>
  );
  const cls = "flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border border-gray-200 bg-white p-3.5";
  return locked ? (
    <div className={`${cls} opacity-70 cursor-not-allowed`} role="note" tabIndex={0} aria-label={course.lockReason ?? `รายวิชาถูกล็อก ${lockText(course)}`}>
      {inner}
    </div>
  ) : (
    <Link href={href} className={`${cls} hover:shadow-sm transition-shadow`}>
      {inner}
    </Link>
  );
}

// Dense table — many courses visible at once; the title cell is the link.
export function CourseTable({ items }: { items: CatalogItemProps[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200">
      <table className="w-full min-w-[760px] text-[12.5px]">
        <thead className="bg-gray-50 text-left text-muted">
          <tr>
            <th className="px-3 py-2 font-semibold">รหัส</th>
            <th className="px-3 py-2 font-semibold min-w-[14rem]">รายวิชา</th>
            <th className="px-3 py-2 font-semibold">ระดับ</th>
            <th className="px-3 py-2 font-semibold hidden min-[1100px]:table-cell xl:hidden">หมวด</th>
            <th className="px-3 py-2 font-semibold text-right">ชั่วโมง</th>
            <th className="px-3 py-2 font-semibold">สถานะ</th>
            <th className="px-3 py-2 font-semibold w-28">ความคืบหน้า</th>
          </tr>
        </thead>
        <tbody>
          {items.map(({ course, href, locked, recommended, progress, statusLabel, dueDate }) => (
            <tr key={course.courseId} className={`border-t border-gray-100 ${locked ? "opacity-60" : "hover:bg-gray-50"}`}>
              <td className="px-3 py-2 font-bold text-teal whitespace-nowrap">{course.code}</td>
              <td className="px-3 py-2 min-w-[14rem]">
                {locked ? (
                  <span className="flex items-center gap-1.5 text-ink" title={`${courseNameParts(course).full} — ${lockText(course)}`}>
                    <Lock size={12} className="text-muted shrink-0" /> {courseNameParts(course).main}
                  </span>
                ) : (
                  <Link href={href} className="font-semibold text-ink hover:underline" title={courseNameParts(course).full}>
                    {courseNameParts(course).main}
                  </Link>
                )}
                {courseNameParts(course).sub && (
                  <div className="mt-0.5 max-w-[34rem] text-[11.5px] leading-snug text-muted line-clamp-2 break-words" title={courseNameParts(course).full}>
                    {courseNameParts(course).sub}
                  </div>
                )}
                {recommended && <span className="ml-2 text-[11px] text-teal font-semibold">แนะนำ</span>}
                {dueDate && <div className="text-[11px] text-amber-700">⏰ {getOverviewDueLabel(dueDate)}</div>}
              </td>
              <td className="px-3 py-2 whitespace-nowrap">{LEVEL_LABEL[course.level]}</td>
              <td className="px-3 py-2 min-w-[9.5rem] hidden min-[1100px]:table-cell xl:hidden">{course.tag ?? "-"}</td>
              <td className="px-3 py-2 text-right whitespace-nowrap">{totalDurationLabel(course.lessonMinutes ?? 0, course.hours, course.durationUnit)}</td>
              <td className="px-3 py-2 whitespace-nowrap">{locked ? "ล็อก" : statusLabel}</td>
              <td className="px-3 py-2">{locked ? <span className="text-muted">-</span> : <ProgressBar progress={progress} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
