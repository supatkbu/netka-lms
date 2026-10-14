"use client";

import { useEffect, useState } from "react";
import { CalendarClock } from "lucide-react";
import { api, TrainingSessionWithCounts } from "@/lib/api";
import { TrainingSessionRoundCard } from "./TrainingSessionRoundCard";
import { useConfirm } from "@/components/ui/ConfirmDialog";

// "จัดการรอบอบรม (Onsite/Blended)" on the course detail page
// (course/[id]/page.tsx via CourseDetailDemo) — an ADDITIVE, earlier entry
// point onto the exact same TrainingSessionBooking rows the in-lesson-player
// TrainingSessionPicker (learning/[id]/page.tsx §7.2) already books/cancels
// against, so an employee can see and confirm a round for any Workshop
// Lesson under this course without first drilling into that Lesson in the
// player. Grouped by Lesson (a course can have more than one Workshop
// Lesson needing session_attendance, each with its own independent rounds —
// see training-session.entity.ts's header comment), one open-rounds list per
// Lesson, reusing TrainingSessionRoundCard for visual consistency with the
// in-lesson picker.
//
// `sessionLessons` is provided by the caller (CourseDetailDemo, derived from
// the course's already-fetched chapters/lessons) — every Lesson with
// type "Workshop" and completionRule "session_attendance". When that list is
// empty (the ordinary case for most courses), this renders nothing at all —
// no empty section, no error, no fetch even attempted.
export function CourseTrainingSessions({
  courseId,
  sessionLessons,
}: {
  courseId: string;
  sessionLessons: { lessonId: string; title: string }[];
}) {
  const { confirm, confirmDialog } = useConfirm();
  const [sessions, setSessions] = useState<TrainingSessionWithCounts[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actingSessionId, setActingSessionId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const hasSessionLessons = sessionLessons.length > 0;

  const load = () => {
    if (!hasSessionLessons) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    api.trainingSessions
      .listForCourse(courseId)
      .then(setSessions)
      .catch((err: any) => setLoadError(err.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, [courseId, hasSessionLessons]);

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

  if (!hasSessionLessons) return null;

  return (
    <div className="bg-white rounded-xl p-6 mb-5 shadow-sm">
      {confirmDialog}
      <div className="flex items-center gap-2 mb-4">
        <CalendarClock size={18} className="text-teal-600" />
        <h2 className="text-lg font-semibold">จัดการรอบอบรม (Onsite/Blended)</h2>
      </div>

      {loading ? (
        <div className="text-sm text-slate-500 text-center py-4">กำลังโหลดรอบอบรม...</div>
      ) : loadError ? (
        <div className="text-sm text-red-700 py-2">โหลดรอบอบรมไม่สำเร็จ: {loadError}</div>
      ) : (
        <div className="flex flex-col gap-5">
          {actionError && <div className="text-sm text-red-700">{actionError}</div>}
          {sessionLessons.map((lesson) => {
            // §7.2 "ลิสต์รอบที่ status='scheduled' และ startAt ยังไม่ผ่าน" —
            // same open-rounds filter as the in-lesson picker, per Lesson.
            const openSessions = sessions.filter(
              (s) => s.lessonId === lesson.lessonId && s.status === "scheduled" && new Date(s.startAt).getTime() > Date.now()
            );
            return (
              <div key={lesson.lessonId}>
                {sessionLessons.length > 1 && (
                  <div className="text-[13px] font-semibold text-slate-700 mb-2">{lesson.title}</div>
                )}
                {openSessions.length === 0 ? (
                  // §8 "Workshop lesson ยังไม่มีรอบให้เลือกเลย" — honest empty
                  // state, not an error.
                  <div className="text-[12.5px] text-slate-500 py-2">ยังไม่มีรอบอบรมเปิด — รอ Admin เปิดรอบ</div>
                ) : (
                  <div className="flex flex-col gap-3">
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
            );
          })}
        </div>
      )}
    </div>
  );
}
