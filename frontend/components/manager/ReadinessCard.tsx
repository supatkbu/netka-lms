"use client";

import { CheckCircle2, Circle, Rocket } from "lucide-react";
import { Pill } from "@/components/ui/Pill";

export interface ReadinessCourseRow {
  courseId: string;
  title: string;
}

// One employee's "next role" readiness — used in the manager/idp Career
// Growth section, one card per member with an active career goal. Replaces
// the previous single shared panel that only showed the currently-selected
// employee's readiness as a percentage; this shows the real course lists
// behind that percentage (not just the number) for every member at once.
export function ReadinessCard({
  userDisplayName,
  targetPosition,
  readinessPercent,
  passedCourses,
  pendingCourses,
  managerApproved,
  onApprove,
  approving,
}: {
  userDisplayName: string;
  targetPosition: string;
  readinessPercent: number;
  passedCourses: ReadinessCourseRow[];
  pendingCourses: ReadinessCourseRow[];
  managerApproved: boolean;
  onApprove?: () => void;
  approving?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4">
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-2 min-w-0">
          <Rocket size={15} className="text-teal shrink-0" />
          <span className="text-[13px] font-bold text-ink truncate">{userDisplayName}</span>
        </div>
        {managerApproved ? (
          <Pill tone="teal">
            <span className="flex items-center gap-1">
              <CheckCircle2 size={12} /> อนุมัติแล้ว
            </span>
          </Pill>
        ) : (
          onApprove && (
            <button
              onClick={onApprove}
              disabled={approving}
              className="shrink-0 rounded-lg px-2.5 py-1 bg-primary text-primary-fg text-[10.5px] font-semibold disabled:opacity-50"
            >
              อนุมัติ
            </button>
          )
        )}
      </div>
      <div className="text-[12px] text-muted mb-3">เป้าหมาย: {targetPosition}</div>

      <div className="flex items-center gap-2 mb-4">
        <div className="flex-1 rounded-full h-2 overflow-hidden" style={{ background: "rgb(var(--c-line))" }}>
          <div className="h-full rounded-full bg-ink" style={{ width: `${readinessPercent}%` }} />
        </div>
        <span className="text-[12.5px] font-bold text-ink shrink-0" style={{ minWidth: 34, textAlign: "right" }}>
          {readinessPercent}%
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <div className="text-[10.5px] font-bold uppercase tracking-wide text-teal mb-1.5">
            ผ่านแล้ว ({passedCourses.length})
          </div>
          {passedCourses.length === 0 ? (
            <div className="text-[11px] text-muted">ยังไม่มี</div>
          ) : (
            <div className="flex flex-col gap-1">
              {passedCourses.map((c) => (
                <div key={c.courseId} className="flex items-start gap-1.5 text-[11.5px] text-ink">
                  <CheckCircle2 size={12} className="text-teal shrink-0 mt-0.5" />
                  <span>{c.title}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div>
          <div className="text-[10.5px] font-bold uppercase tracking-wide text-muted mb-1.5">
            ยังไม่ผ่าน ({pendingCourses.length})
          </div>
          {pendingCourses.length === 0 ? (
            <div className="text-[11px] text-muted">ครบแล้ว</div>
          ) : (
            <div className="flex flex-col gap-1">
              {pendingCourses.map((c) => (
                <div key={c.courseId} className="flex items-start gap-1.5 text-[11.5px] text-muted">
                  <Circle size={12} className="shrink-0 mt-0.5" />
                  <span>{c.title}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
