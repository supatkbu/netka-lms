"use client";

import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";

export interface CourseMultiPickerItem {
  courseId: string;
  code: string;
  title: string;
}

// Multi-select course picker — replaces the native <select multiple> used
// for "career goal required courses". A native multi-select can't show a
// live filter, forces long titles to truncate inside a fixed-height box,
// and gives no at-a-glance summary of what's already picked — all of which
// made picking 4-5 courses out of a long list slow and error-prone. Same
// "no external dialog/select lib" convention as Combobox.tsx: plain
// useState, no Radix/headlessui.
export function CourseMultiPicker({
  courses,
  value,
  onChange,
  placeholder = "ค้นหารายวิชา...",
}: {
  courses: CourseMultiPickerItem[];
  value: string[];
  onChange: (courseIds: string[]) => void;
  placeholder?: string;
}) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return courses;
    return courses.filter((c) => c.title.toLowerCase().includes(q) || c.code.toLowerCase().includes(q));
  }, [courses, query]);

  const selectedCourses = useMemo(
    () => value.map((id) => courses.find((c) => c.courseId === id)).filter((c): c is CourseMultiPickerItem => !!c),
    [value, courses]
  );

  const toggle = (courseId: string) => {
    onChange(value.includes(courseId) ? value.filter((id) => id !== courseId) : [...value, courseId]);
  };

  const remove = (courseId: string) => onChange(value.filter((id) => id !== courseId));

  return (
    <div className="flex flex-col gap-2 w-full">
      <div className="relative">
        <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
          className="w-full rounded-lg border border-gray-200 pl-8 pr-3 py-2 text-[12.5px]"
        />
      </div>

      <div className="flex items-center justify-between">
        <span className="text-[11px] text-muted">เลือกแล้ว {value.length} รายวิชา</span>
      </div>

      {selectedCourses.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedCourses.map((c) => (
            <span
              key={c.courseId}
              className="inline-flex items-center gap-1 rounded-full bg-tealbg text-teal text-[11px] font-semibold pl-2.5 pr-1.5 py-1"
            >
              {c.code}
              <button
                type="button"
                onClick={() => remove(c.courseId)}
                aria-label={`เอา ${c.title} ออก`}
                className="rounded-full hover:bg-white/50 p-0.5"
              >
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="rounded-lg border border-gray-200 max-h-48 overflow-y-auto">
        {filtered.length === 0 ? (
          <div className="px-3 py-4 text-center text-[12px] text-muted">— ไม่พบรายวิชา —</div>
        ) : (
          filtered.map((c) => {
            const checked = value.includes(c.courseId);
            return (
              <label
                key={c.courseId}
                className="flex items-start gap-2 px-3 py-2 text-[12.5px] border-b border-gray-50 last:border-0 hover:bg-gray-50 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(c.courseId)}
                  className="mt-0.5 shrink-0"
                />
                <span className={checked ? "font-semibold text-ink" : "text-ink"}>
                  <span className="text-muted">{c.code}</span> — {c.title}
                </span>
              </label>
            );
          })
        )}
      </div>
    </div>
  );
}
