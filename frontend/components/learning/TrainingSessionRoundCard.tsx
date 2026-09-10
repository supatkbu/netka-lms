"use client";

import { CalendarClock, MapPin, UserRound } from "lucide-react";
import { TrainingSessionWithCounts } from "@/lib/api";

// Single round card — extracted out of TrainingSessionPicker.tsx (the
// in-lesson-player picker, learning/[id]/page.tsx §7.2) so the exact same
// visual pattern (card styling, icons, book/cancel button, teal/amber status
// colors) can also be reused by CourseTrainingSessions.tsx (the new
// course-detail-page entry point) without duplicating the JSX. Purely
// presentational — booking/cancelling and their loading/error state stay
// owned by whichever container renders this (same "container owns state,
// this renders it" split as everywhere else in the codebase).
export function formatTrainingSessionDateTime(iso: string): string {
  return new Date(iso).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" });
}

export function TrainingSessionRoundCard({
  session,
  onBook,
  onCancel,
  acting,
}: {
  session: TrainingSessionWithCounts;
  onBook: (sessionId: string) => void;
  onCancel: (sessionId: string) => void;
  acting: boolean;
}) {
  return (
    <div className="rounded-xl border border-gray-200 px-4 py-3">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-ink">{session.title}</div>
          <div className="text-[11.5px] text-muted mt-0.5 flex items-center gap-1 flex-wrap">
            <CalendarClock size={12} /> {formatTrainingSessionDateTime(session.startAt)}
            <span className="mx-1">·</span>
            <MapPin size={12} /> {session.location}
            {session.instructor && (
              <>
                <span className="mx-1">·</span>
                <UserRound size={12} /> {session.instructor}
              </>
            )}
          </div>
          <div className="text-[11.5px] mt-1 font-semibold">
            {session.seatsRemaining > 0 ? (
              <span className="text-teal">
                เหลือที่นั่ง {session.seatsRemaining}/{session.capacity}
              </span>
            ) : (
              <span className="text-amber">
                เต็มแล้ว — เข้าคิว{session.waitlistCount > 0 ? ` (รอคิวอยู่ ${session.waitlistCount} คน)` : ""}
              </span>
            )}
          </div>
        </div>
        <div className="shrink-0">
          {session.myBooking ? (
            <div className="flex items-center gap-2">
              <span className={`text-[11.5px] font-semibold ${session.myBooking.status === "confirmed" ? "text-teal" : "text-amber"}`}>
                {session.myBooking.status === "confirmed" ? "จองแล้ว — ยืนยันที่นั่ง" : `รอคิวลำดับที่ ${session.myBooking.waitlistPosition ?? "-"}`}
              </span>
              <button
                onClick={() => onCancel(session.sessionId)}
                disabled={acting}
                className="rounded-lg px-3 py-1.5 bg-white border border-gray-200 text-[11.5px] font-semibold disabled:opacity-50"
              >
                {acting ? "กำลังยกเลิก..." : "ยกเลิก"}
              </button>
            </div>
          ) : (
            <button
              onClick={() => onBook(session.sessionId)}
              disabled={acting}
              className="rounded-lg px-3 py-1.5 bg-teal text-white text-[11.5px] font-semibold disabled:opacity-50"
            >
              {acting ? "กำลังจอง..." : session.seatsRemaining > 0 ? "จองที่นั่ง" : "เข้าคิวรอ"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
