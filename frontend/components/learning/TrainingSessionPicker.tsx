"use client";

import { useEffect, useState } from "react";
import { CalendarClock, MapPin, UserRound } from "lucide-react";
import { api, TrainingSessionWithCounts } from "@/lib/api";

// Onsite Training Sessions (ONSITE_TRAINING_SESSION_DESIGN.md §7.2) —
// replaces the normal lesson content area (video/placeholder) whenever the
// current Lesson is type "Workshop" with completionRule
// "session_attendance" (see learning/[id]/page.tsx). Only ever lists
// still-open, not-yet-started rounds — a round whose startAt has already
// passed drops out of this picker (it's no longer bookable; the learner's
// fate on it is now in the admin's hands via mark-attended/no_show, see
// admin/training-sessions/page.tsx).
function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" });
}

export function TrainingSessionPicker({ lessonId }: { lessonId: string }) {
  const [sessions, setSessions] = useState<TrainingSessionWithCounts[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actingSessionId, setActingSessionId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    setLoadError(null);
    api.trainingSessions
      .listForLesson(lessonId)
      .then(setSessions)
      .catch((err: any) => setLoadError(err.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, [lessonId]);

  const handleBook = async (sessionId: string) => {
    setActingSessionId(sessionId);
    setActionError(null);
    try {
      await api.trainingSessions.book(sessionId);
      load();
    } catch (err: any) {
      setActionError(err.message);
    } finally {
      setActingSessionId(null);
    }
  };

  const handleCancel = async (sessionId: string) => {
    if (!window.confirm("ยกเลิกการจอง/คิวรอบนี้ใช่หรือไม่?")) return;
    setActingSessionId(sessionId);
    setActionError(null);
    try {
      await api.trainingSessions.cancelBooking(sessionId);
      load();
    } catch (err: any) {
      setActionError(err.message);
    } finally {
      setActingSessionId(null);
    }
  };

  // §7.2 "ลิสต์รอบที่ status='scheduled' และ startAt ยังไม่ผ่าน"
  const openSessions = sessions.filter((s) => s.status === "scheduled" && new Date(s.startAt).getTime() > Date.now());

  return (
    <div className="rounded-2xl overflow-hidden mb-4 border border-gray-200 bg-white">
      <div className="px-4 py-3 border-b border-gray-100 flex items-center gap-2">
        <CalendarClock size={16} className="text-teal" />
        <span className="text-[13.5px] font-bold text-ink">Lesson นี้ต้องเข้าร่วมรอบอบรมจริง — เลือกรอบที่ต้องการจอง</span>
      </div>
      <div className="p-4">
        {loading ? (
          <div className="text-[12px] text-muted py-4 text-center">กำลังโหลดรอบอบรม...</div>
        ) : loadError ? (
          <div className="text-[12px] text-red py-2">โหลดรอบอบรมไม่สำเร็จ: {loadError}</div>
        ) : openSessions.length === 0 ? (
          // §8 "Workshop lesson ยังไม่มีรอบให้เลือกเลย" — honest empty state,
          // not an error.
          <div className="text-[12.5px] text-muted py-4 text-center">ยังไม่มีรอบอบรมเปิด — รอ Admin เปิดรอบ</div>
        ) : (
          <div className="flex flex-col gap-3">
            {actionError && <div className="text-[12px] text-red">{actionError}</div>}
            {openSessions.map((s) => (
              <div key={s.sessionId} className="rounded-xl border border-gray-200 px-4 py-3">
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-ink">{s.title}</div>
                    <div className="text-[11.5px] text-muted mt-0.5 flex items-center gap-1 flex-wrap">
                      <CalendarClock size={12} /> {formatDateTime(s.startAt)}
                      <span className="mx-1">·</span>
                      <MapPin size={12} /> {s.location}
                      {s.instructor && (
                        <>
                          <span className="mx-1">·</span>
                          <UserRound size={12} /> {s.instructor}
                        </>
                      )}
                    </div>
                    <div className="text-[11.5px] mt-1 font-semibold">
                      {s.seatsRemaining > 0 ? (
                        <span className="text-teal">
                          เหลือที่นั่ง {s.seatsRemaining}/{s.capacity}
                        </span>
                      ) : (
                        <span className="text-amber">
                          เต็มแล้ว — เข้าคิว{s.waitlistCount > 0 ? ` (รอคิวอยู่ ${s.waitlistCount} คน)` : ""}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0">
                    {s.myBooking ? (
                      <div className="flex items-center gap-2">
                        <span className={`text-[11.5px] font-semibold ${s.myBooking.status === "confirmed" ? "text-teal" : "text-amber"}`}>
                          {s.myBooking.status === "confirmed" ? "จองแล้ว — ยืนยันที่นั่ง" : `รอคิวลำดับที่ ${s.myBooking.waitlistPosition ?? "-"}`}
                        </span>
                        <button
                          onClick={() => handleCancel(s.sessionId)}
                          disabled={actingSessionId === s.sessionId}
                          className="rounded-lg px-3 py-1.5 bg-white border border-gray-200 text-[11.5px] font-semibold disabled:opacity-50"
                        >
                          {actingSessionId === s.sessionId ? "กำลังยกเลิก..." : "ยกเลิก"}
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => handleBook(s.sessionId)}
                        disabled={actingSessionId === s.sessionId}
                        className="rounded-lg px-3 py-1.5 bg-teal text-white text-[11.5px] font-semibold disabled:opacity-50"
                      >
                        {actingSessionId === s.sessionId ? "กำลังจอง..." : s.seatsRemaining > 0 ? "จองที่นั่ง" : "เข้าคิวรอ"}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
