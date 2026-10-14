"use client";

import { useEffect, useState } from "react";
import { CalendarClock } from "lucide-react";
import { api, TrainingSessionWithCounts } from "@/lib/api";
import { TrainingSessionRoundCard } from "./TrainingSessionRoundCard";
import { useConfirm } from "@/components/ui/ConfirmDialog";

// Onsite Training Sessions (ONSITE_TRAINING_SESSION_DESIGN.md §7.2) —
// replaces the normal lesson content area (video/placeholder) whenever the
// current Lesson is type "Workshop" with completionRule
// "session_attendance" (see learning/[id]/page.tsx). Only ever lists
// still-open, not-yet-started rounds — a round whose startAt has already
// passed drops out of this picker (it's no longer bookable; the learner's
// fate on it is now in the admin's hands via mark-attended/no_show, see
// admin/training-sessions/page.tsx).
//
// Also reachable earlier, from the course detail page (see
// CourseTrainingSessions.tsx), which reuses TrainingSessionRoundCard below
// for visual consistency — both are additive entry points onto the exact
// same TrainingSessionBooking rows, so a round booked from one place shows
// as booked in the other.

export function TrainingSessionPicker({ lessonId }: { lessonId: string }) {
  const { confirm, confirmDialog } = useConfirm();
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
    const ok = await confirm({
      title: "ยกเลิกการจอง/คิวรอบนี้?",
      message: "ที่นั่งหรือคิวของคุณในรอบนี้จะถูกปล่อย และอาจจองคืนไม่ได้หากเต็ม",
      confirmLabel: "ยกเลิกการจอง",
      cancelLabel: "ไม่ยกเลิก",
      destructive: true,
    });
    if (!ok) return;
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
      {confirmDialog}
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
              <TrainingSessionRoundCard
                key={s.sessionId}
                session={s}
                onBook={handleBook}
                onCancel={handleCancel}
                acting={actingSessionId === s.sessionId}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
