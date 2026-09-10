"use client";

import { CheckCircle2, ChevronDown, ChevronRight, Lock } from "lucide-react";
import { useState } from "react";
import { Lesson } from "@/lib/api";
import { Mission } from "./missionGrouping";

// Left nav grouped by mission — real per-Lesson completion dots, real
// sequential locking (see isLessonLocked below, same Workflow 24 rule as
// LegacyLearningView: a Lesson only locks when the PREVIOUS Lesson both
// isn't done AND has a ContentFile with requireSequential set). Falls back
// to a flat, ungrouped Lesson list (no mission headers) when
// missionGrouping.ts couldn't produce a clean 4x4 grouping — see that
// file's comment.
//
// Real shape for courseId 72: all 16 real curriculum topics are LESSON
// rows under a single Chapter (confirmed via production DB query, see
// privacyFoundationCourse.ts) — this sidebar groups/locks/selects at the
// Lesson level directly, there is no per-Chapter nesting to render.
export function MissionSidebar({
  missions,
  lessons,
  selectedLessonId,
  completedLessonIds,
  isLessonLocked,
  onSelectLesson,
}: {
  missions: Mission[] | null;
  lessons: Lesson[];
  selectedLessonId: string | null;
  completedLessonIds: string[];
  isLessonLocked: (index: number) => boolean;
  onSelectLesson: (lessonId: string) => void;
}) {
  const groups: { title: string | null; lessons: Lesson[] }[] = missions
    ? missions.map((m) => ({ title: m.title, lessons: m.lessons }))
    : [{ title: null, lessons }];

  return (
    <nav className="flex w-full flex-col gap-4 lg:w-72 lg:shrink-0">
      {groups.map((group, gi) => (
        <MissionGroup
          key={group.title ?? `flat-${gi}`}
          title={group.title}
          lessons={group.lessons}
          allLessons={lessons}
          isLessonLocked={isLessonLocked}
          selectedLessonId={selectedLessonId}
          completedLessonIds={completedLessonIds}
          onSelectLesson={onSelectLesson}
        />
      ))}
    </nav>
  );
}

function MissionGroup({
  title,
  lessons,
  allLessons,
  isLessonLocked,
  selectedLessonId,
  completedLessonIds,
  onSelectLesson,
}: {
  title: string | null;
  lessons: Lesson[];
  allLessons: Lesson[];
  isLessonLocked: (index: number) => boolean;
  selectedLessonId: string | null;
  completedLessonIds: string[];
  onSelectLesson: (lessonId: string) => void;
}) {
  const containsSelected = lessons.some((l) => l.lessonId === selectedLessonId);
  const [expanded, setExpanded] = useState(containsSelected || title === null);

  return (
    <div className="rounded-2xl border border-gray-200 overflow-hidden">
      {title && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex w-full items-center justify-between gap-2 bg-gray-50 px-4 py-2.5 text-left"
        >
          <span className="text-[12px] font-bold text-ink">{title}</span>
          {expanded ? <ChevronDown size={14} className="text-muted" /> : <ChevronRight size={14} className="text-muted" />}
        </button>
      )}
      {expanded && (
        <div className="flex flex-col divide-y divide-gray-100">
          {lessons.map((lesson) => {
            const index = allLessons.findIndex((l) => l.lessonId === lesson.lessonId);
            const locked = isLessonLocked(index);
            const done = completedLessonIds.includes(lesson.lessonId);
            const isSelected = lesson.lessonId === selectedLessonId;
            return (
              <button
                key={lesson.lessonId}
                type="button"
                disabled={locked}
                onClick={() => onSelectLesson(lesson.lessonId)}
                className={`flex w-full items-center gap-2 px-4 py-2.5 text-left disabled:cursor-default ${
                  isSelected ? "bg-tealbg" : "hover:bg-gray-50"
                }`}
              >
                {locked ? (
                  <Lock size={13} className="shrink-0 text-gray-300" />
                ) : done ? (
                  <CheckCircle2 size={13} className="shrink-0 text-teal" />
                ) : (
                  <span className="h-3 w-3 shrink-0 rounded-full border-2 border-gray-300" />
                )}
                <span className={`text-[12px] font-medium ${locked ? "text-gray-300" : isSelected ? "text-teal font-semibold" : "text-ink"}`}>
                  {lesson.title}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
