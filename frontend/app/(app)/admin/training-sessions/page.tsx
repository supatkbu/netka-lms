"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { CalendarClock, Users2, MapPin, Plus, X, CheckCircle2, XCircle, Ban, Pencil, UserRound, Trash2 } from "lucide-react";
import { api, Course, Chapter, Lesson, TrainingSessionWithCounts, TrainingSessionBooking } from "@/lib/api";
import { Combobox } from "@/components/ui/Combobox";
import { Pill } from "@/components/ui/Pill";
import { courseLabel } from "@/lib/course-name";

// Onsite Training Sessions (ONSITE_TRAINING_SESSION_DESIGN.md §7.1) — admin
// picks a course, then one of its Workshop Lessons (the only Lesson type
// this feature applies to — see design doc §4.1's comment on why sessions
// are scoped to lessonId), sees every existing round for that Lesson with
// live seat counts, can open a new round, and can drill into a round's
// roster to mark attended/no_show once the real date has passed.
const BOOKING_STATUS_LABEL: Record<TrainingSessionBooking["status"], string> = {
  confirmed: "ยืนยันที่นั่งแล้ว",
  waitlisted: "รอคิว (waitlist)",
  cancelled: "ยกเลิกแล้ว",
  attended: "เข้าร่วมจริง",
  no_show: "ไม่มาตามนัด",
};
const BOOKING_STATUS_TONE: Record<TrainingSessionBooking["status"], "teal" | "amber" | "neutral" | "red" | "sky"> = {
  confirmed: "teal",
  waitlisted: "amber",
  cancelled: "neutral",
  attended: "sky",
  no_show: "red",
};

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" });
}

// <input type="datetime-local"> needs "YYYY-MM-DDTHH:mm" in LOCAL time, not
// the ISO string's UTC — this trims a real Date's own local wall-clock
// fields instead of slicing the ISO string (which would silently shift the
// displayed time by the browser's UTC offset).
function toDatetimeLocalValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function AdminTrainingSessionsPage() {
  const { data: session } = useSession();

  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [workshopLessons, setWorkshopLessons] = useState<Lesson[]>([]);
  const [lessonsLoading, setLessonsLoading] = useState(false);
  const [selectedLessonId, setSelectedLessonId] = useState("");

  const [sessions, setSessions] = useState<TrainingSessionWithCounts[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [formTitle, setFormTitle] = useState("");
  const [formStartAt, setFormStartAt] = useState("");
  const [formEndAt, setFormEndAt] = useState("");
  const [formLocation, setFormLocation] = useState("");
  const [formCapacity, setFormCapacity] = useState(20);
  const [formInstructor, setFormInstructor] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [cancellingSessionId, setCancellingSessionId] = useState<string | null>(null);
  const [deletingSessionId, setDeletingSessionId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Inline edit — plain field edits only (title/startAt/endAt/location/
  // capacity/instructor); cancelling the whole round stays the separate
  // "ยกเลิกทั้งรอบ" action above (§8 design doc distinction — see
  // TrainingSessionsService.update's comment).
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editStartAt, setEditStartAt] = useState("");
  const [editEndAt, setEditEndAt] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [editCapacity, setEditCapacity] = useState(20);
  const [editInstructor, setEditInstructor] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [rosterSessionId, setRosterSessionId] = useState<string | null>(null);
  const [roster, setRoster] = useState<TrainingSessionBooking[]>([]);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [decidingBookingId, setDecidingBookingId] = useState<string | null>(null);
  const initialSelectionRef = useRef<{ courseId: string; lessonId: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.admin
      .listAllCourses()
      .then(async (availableCourses) => {
        if (cancelled) return;
        setCourses(availableCourses);

        const openSessions = await api.trainingSessions.listOpenForAdmin();
        if (cancelled) return;
        const now = Date.now();
        const availableCourseIds = new Set(availableCourses.map((course) => course.courseId));
        const selectableSessions = openSessions.filter((item) => availableCourseIds.has(item.courseId));
        const target = selectableSessions.find((item) => new Date(item.startAt).getTime() >= now) ?? selectableSessions[0];
        if (!target) return;

        initialSelectionRef.current = { courseId: target.courseId, lessonId: target.lessonId };
        setSelectedCourseId(target.courseId);
      })
      .catch((err: any) => {
        if (!cancelled) setLoadError(err.message);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Course changed — fetch every Chapter/Lesson under it and keep only
  // lessons this feature actually applies to: type "Workshop" AND
  // completionRule "session_attendance" (matches CourseDetailDemo.tsx's own
  // sessionAttendanceLessons filter exactly). Previously this only checked
  // `type`, which let an admin open a round for a Workshop lesson whose
  // completionRule was something else (e.g. "submit_required") — the round
  // would save fine here but the student-facing CourseTrainingSessions never
  // mounts for that lesson (its stricter filter excludes it), so the round
  // silently never appeared to any learner. Reset everything downstream
  // (lesson selection, session list, roster) so stale data from the previous
  // course never lingers on screen.
  useEffect(() => {
    let cancelled = false;
    setSelectedLessonId("");
    setSessions([]);
    setRosterSessionId(null);
    setWorkshopLessons([]);
    if (!selectedCourseId) return;
    setLessonsLoading(true);
    api.content
      .listChapters(selectedCourseId)
      .then(async (chapters: Chapter[]) => {
        const perChapter = await Promise.all(chapters.map((c) => api.content.listLessons(c.chapterId)));
        return perChapter.flat().filter((l) => l.type === "Workshop" && l.completionRule === "session_attendance");
      })
      .then((lessons) => {
        if (cancelled) return;
        setWorkshopLessons(lessons);
        const initialSelection = initialSelectionRef.current;
        if (initialSelection?.courseId === selectedCourseId) {
          initialSelectionRef.current = null;
          if (lessons.some((lesson) => lesson.lessonId === initialSelection.lessonId)) {
            setSelectedLessonId(initialSelection.lessonId);
          }
        }
      })
      .catch((err: any) => {
        if (!cancelled) setLoadError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLessonsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedCourseId]);

  const loadSessions = () => {
    if (!selectedLessonId) return;
    setSessionsLoading(true);
    setLoadError(null);
    api.trainingSessions
      .listForLesson(selectedLessonId)
      .then(setSessions)
      .catch((err: any) => setLoadError(err.message))
      .finally(() => setSessionsLoading(false));
  };
  useEffect(() => {
    setRosterSessionId(null);
    setSessions([]);
    if (selectedLessonId) loadSessions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLessonId]);

  const loadRoster = (sessionId: string) => {
    setRosterSessionId(sessionId);
    setRosterLoading(true);
    api.trainingSessions
      .listBookings(sessionId)
      .then(setRoster)
      .catch((err: any) => setActionError(err.message))
      .finally(() => setRosterLoading(false));
  };

  const resetForm = () => {
    setFormTitle("");
    setFormStartAt("");
    setFormEndAt("");
    setFormLocation("");
    setFormCapacity(20);
    setFormInstructor("");
    setCreateError(null);
  };

  const handleCreate = async () => {
    if (!selectedCourseId || !selectedLessonId || !formTitle.trim() || !formStartAt || !formLocation.trim() || formCapacity < 1) return;
    setCreating(true);
    setCreateError(null);
    try {
      await api.trainingSessions.create({
        courseId: selectedCourseId,
        lessonId: selectedLessonId,
        title: formTitle.trim(),
        startAt: new Date(formStartAt).toISOString(),
        endAt: formEndAt ? new Date(formEndAt).toISOString() : undefined,
        location: formLocation.trim(),
        capacity: formCapacity,
        instructor: formInstructor.trim() || undefined,
        createdByDisplayName: session?.user?.name ?? undefined,
      });
      resetForm();
      setShowCreateForm(false);
      loadSessions();
    } catch (err: any) {
      setCreateError(err.message);
    } finally {
      setCreating(false);
    }
  };

  const openEdit = (s: TrainingSessionWithCounts) => {
    setEditingSessionId(s.sessionId);
    setEditTitle(s.title);
    setEditStartAt(toDatetimeLocalValue(new Date(s.startAt)));
    setEditEndAt(s.endAt ? toDatetimeLocalValue(new Date(s.endAt)) : "");
    setEditLocation(s.location);
    setEditCapacity(s.capacity);
    setEditInstructor(s.instructor ?? "");
    setEditError(null);
  };
  const closeEdit = () => setEditingSessionId(null);

  const handleSaveEdit = async (sessionId: string) => {
    if (!editTitle.trim() || !editStartAt || !editLocation.trim() || editCapacity < 1) return;
    setEditSaving(true);
    setEditError(null);
    try {
      await api.trainingSessions.update(sessionId, {
        title: editTitle.trim(),
        startAt: new Date(editStartAt).toISOString(),
        endAt: editEndAt ? new Date(editEndAt).toISOString() : null,
        location: editLocation.trim(),
        capacity: editCapacity,
        instructor: editInstructor.trim(),
      });
      setEditingSessionId(null);
      loadSessions();
    } catch (err: any) {
      setEditError(err.message);
    } finally {
      setEditSaving(false);
    }
  };

  const handleCancelWholeSession = async (sessionId: string) => {
    if (!window.confirm("ยกเลิกรอบอบรมนี้ทั้งรอบ? ทุกคนที่จอง/รอคิวไว้จะถูกยกเลิกและได้รับแจ้งเตือน")) return;
    setCancellingSessionId(sessionId);
    setActionError(null);
    try {
      await api.trainingSessions.update(sessionId, { status: "cancelled" });
      loadSessions();
      if (rosterSessionId === sessionId) loadRoster(sessionId);
    } catch (err: any) {
      setActionError(err.message);
    } finally {
      setCancellingSessionId(null);
    }
  };

  // Only reachable on an already-cancelled round (button below only renders
  // then) — backend re-enforces the same restriction, this is just the
  // matching confirm copy for that case, not a duplicate of the check above.
  const handleDeleteSession = async (sessionId: string) => {
    if (!window.confirm("ลบรอบอบรมนี้ถาวร? ประวัติการจองของรอบนี้จะหายไปด้วย กู้คืนไม่ได้")) return;
    setDeletingSessionId(sessionId);
    setActionError(null);
    try {
      await api.trainingSessions.deleteSession(sessionId);
      if (rosterSessionId === sessionId) setRosterSessionId(null);
      loadSessions();
    } catch (err: any) {
      setActionError(err.message);
    } finally {
      setDeletingSessionId(null);
    }
  };

  const handleMarkAttendance = async (sessionId: string, bookingId: string, status: "attended" | "no_show") => {
    setDecidingBookingId(bookingId);
    setActionError(null);
    try {
      await api.trainingSessions.markAttendance(sessionId, bookingId, status);
      loadRoster(sessionId);
    } catch (err: any) {
      setActionError(err.message);
    } finally {
      setDecidingBookingId(null);
    }
  };

  const rosterSession = sessions.find((s) => s.sessionId === rosterSessionId) ?? null;
  const rosterHasStarted = rosterSession ? new Date(rosterSession.startAt).getTime() <= Date.now() : false;
  const groupedRoster = useMemo(() => {
    return {
      confirmed: roster.filter((b) => b.status === "confirmed"),
      waitlisted: [...roster.filter((b) => b.status === "waitlisted")].sort((a, b) => new Date(a.bookedAt).getTime() - new Date(b.bookedAt).getTime()),
      other: roster.filter((b) => !["confirmed", "waitlisted"].includes(b.status)),
    };
  }, [roster]);

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <h1 className="font-bold text-2xl text-ink mb-1 flex items-center gap-2">
        <CalendarClock size={22} className="text-teal" /> จัดการรอบอบรม (Onsite/Blended)
      </h1>
      <p className="text-[13px] text-muted mb-6">
        ตั้งรอบอบรมจริง (วันที่/สถานที่/จำนวนที่นั่ง) สำหรับ Lesson ประเภท Workshop — ผู้เรียนจองที่นั่งหรือเข้าคิวรอ
        แล้วมาเข้าร่วมจริงตามที่จอง คุณเช็คชื่อหลังงานจบเพื่อให้ระบบนับว่า Lesson นี้ผ่านแล้ว
      </p>

      <div className="rounded-2xl border border-gray-200 bg-white p-5 mb-5">
        <div className="flex gap-3 items-end flex-wrap">
          <div>
            <label className="text-xs font-semibold text-ink block mb-1">รายวิชา</label>
            <Combobox
              items={courses.map((c) => ({ key: c.courseId, label: `${courseLabel(c)}` }))}
              value={selectedCourseId}
              onChange={setSelectedCourseId}
              placeholder="ค้นหารายวิชา..."
              clearLabel="— เลือกรายวิชา —"
              width={340}
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-ink block mb-1">Workshop Lesson</label>
            {selectedCourseId && !lessonsLoading && workshopLessons.length === 0 ? (
              <div className="text-[12px] text-muted py-2">รายวิชานี้ยังไม่มี Lesson ประเภท Workshop ที่ตั้งเงื่อนไขผ่านด้วยการเข้าร่วมรอบอบรม (session attendance)</div>
            ) : (
              <Combobox
                items={workshopLessons.map((l) => ({ key: l.lessonId, label: l.title }))}
                value={selectedLessonId}
                onChange={setSelectedLessonId}
                placeholder={lessonsLoading ? "กำลังโหลด..." : "ค้นหา Lesson..."}
                clearLabel="— เลือก Lesson —"
                width={280}
              />
            )}
          </div>
        </div>
      </div>

      {loadError && <div className="text-[12px] text-red mb-4">โหลดข้อมูลไม่สำเร็จ: {loadError}</div>}
      {actionError && <div className="text-[12px] text-red mb-4">{actionError}</div>}

      {selectedLessonId && (
        <div className="rounded-2xl border border-gray-200 bg-white p-5 mb-5">
          <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
            <div className="flex items-center gap-2">
              <Users2 size={18} className="text-teal" />
              <span className="text-[14px] font-bold text-ink">รอบอบรมที่เปิดอยู่</span>
              {sessions.length > 0 && <Pill tone="neutral">{sessions.length} รอบ</Pill>}
            </div>
            <button
              onClick={() => setShowCreateForm((v) => !v)}
              className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 bg-teal text-white text-[12px] font-semibold"
            >
              {showCreateForm ? <X size={14} /> : <Plus size={14} />} {showCreateForm ? "ยกเลิก" : "เปิดรอบใหม่"}
            </button>
          </div>

          {showCreateForm && (
            <div className="rounded-xl bg-[#F5F6F8] p-4 mb-4 flex flex-col gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-ink block mb-1">ชื่อรอบ</label>
                  <input
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="เช่น รอบที่ 1 — 15 ส.ค. 2569"
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-ink block mb-1">จำนวนที่นั่ง</label>
                  <input
                    type="number"
                    min={1}
                    value={formCapacity}
                    onChange={(e) => setFormCapacity(Number(e.target.value))}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-ink block mb-1">วันเวลาเริ่ม</label>
                  <input
                    type="datetime-local"
                    value={formStartAt}
                    onChange={(e) => setFormStartAt(e.target.value)}
                    min={toDatetimeLocalValue(new Date())}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-ink block mb-1">วันเวลาสิ้นสุด (ถ้ามี)</label>
                  <input
                    type="datetime-local"
                    value={formEndAt}
                    onChange={(e) => setFormEndAt(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs font-semibold text-ink block mb-1">สถานที่</label>
                  <input
                    value={formLocation}
                    onChange={(e) => setFormLocation(e.target.value)}
                    placeholder="เช่น ห้องประชุม A ชั้น 3 สำนักงานใหญ่ / ลิงก์ประชุมออนไลน์"
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs font-semibold text-ink block mb-1">ผู้สอน (ถ้ามี)</label>
                  <input
                    value={formInstructor}
                    onChange={(e) => setFormInstructor(e.target.value)}
                    placeholder="เช่น อ.สมชาย ใจดี"
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                  />
                </div>
              </div>
              {createError && <div className="text-[12px] text-red">{createError}</div>}
              <button
                onClick={handleCreate}
                disabled={creating || !formTitle.trim() || !formStartAt || !formLocation.trim() || formCapacity < 1}
                className="self-start rounded-lg px-4 py-2 bg-teal text-white text-[13px] font-semibold disabled:opacity-50"
              >
                {creating ? "กำลังบันทึก..." : "สร้างรอบอบรม"}
              </button>
            </div>
          )}

          {sessionsLoading ? (
            <div className="text-[12px] text-muted py-4 text-center">กำลังโหลด...</div>
          ) : sessions.length === 0 ? (
            <div className="text-[12px] text-muted py-4 text-center">ยังไม่มีรอบอบรมสำหรับ Lesson นี้</div>
          ) : (
            <div className="flex flex-col gap-2">
              {sessions.map((s) => (
                <div key={s.sessionId} className="rounded-lg px-4 py-3 bg-[#F5F6F8]">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[13px] font-semibold text-ink">{s.title}</span>
                        {s.status === "cancelled" && <Pill tone="red">ยกเลิกทั้งรอบแล้ว</Pill>}
                      </div>
                      <div className="text-[11.5px] text-muted mt-0.5 flex items-center gap-1 flex-wrap">
                        <CalendarClock size={12} /> {formatDateTime(s.startAt)}
                        {s.endAt && <> – {formatDateTime(s.endAt)}</>}
                        <span className="mx-1">·</span>
                        <MapPin size={12} /> {s.location}
                        {s.instructor && (
                          <>
                            <span className="mx-1">·</span>
                            <UserRound size={12} /> {s.instructor}
                          </>
                        )}
                      </div>
                      <div className="text-[11.5px] text-ink mt-1 font-semibold">
                        ยืนยันแล้ว {s.confirmedCount}/{s.capacity} ที่นั่ง
                        {s.waitlistCount > 0 && <span className="text-amber"> · รอคิว {s.waitlistCount} คน</span>}
                      </div>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <button
                        onClick={() => loadRoster(s.sessionId)}
                        className="rounded-lg px-3 py-1.5 bg-white border border-gray-200 text-xs font-semibold"
                      >
                        ดูรายชื่อ
                      </button>
                      {s.status === "scheduled" && (
                        <button
                          onClick={() => (editingSessionId === s.sessionId ? closeEdit() : openEdit(s))}
                          className="flex items-center gap-1 rounded-lg px-3 py-1.5 bg-white border border-gray-200 text-xs font-semibold"
                        >
                          <Pencil size={12} /> แก้ไข
                        </button>
                      )}
                      {s.status === "scheduled" && (
                        <button
                          onClick={() => handleCancelWholeSession(s.sessionId)}
                          disabled={cancellingSessionId === s.sessionId}
                          className="flex items-center gap-1 rounded-lg px-3 py-1.5 bg-white border border-red text-red text-xs font-semibold disabled:opacity-50"
                        >
                          <Ban size={12} /> ยกเลิกทั้งรอบ
                        </button>
                      )}
                      {s.status === "cancelled" && (
                        <button
                          onClick={() => handleDeleteSession(s.sessionId)}
                          disabled={deletingSessionId === s.sessionId}
                          className="flex items-center gap-1 rounded-lg px-3 py-1.5 bg-white border border-red text-red text-xs font-semibold disabled:opacity-50"
                        >
                          <Trash2 size={12} /> {deletingSessionId === s.sessionId ? "กำลังลบ..." : "ลบรอบนี้"}
                        </button>
                      )}
                    </div>
                  </div>

                  {editingSessionId === s.sessionId && (
                    <div className="mt-3 pt-3 border-t border-gray-200">
                      <div className="rounded-xl bg-white border border-gray-200 p-4 flex flex-col gap-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="text-xs font-semibold text-ink block mb-1">ชื่อรอบ</label>
                            <input
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-ink block mb-1">จำนวนที่นั่ง</label>
                            <input
                              type="number"
                              min={1}
                              value={editCapacity}
                              onChange={(e) => setEditCapacity(Number(e.target.value))}
                              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-ink block mb-1">วันเวลาเริ่ม</label>
                            <input
                              type="datetime-local"
                              value={editStartAt}
                              onChange={(e) => setEditStartAt(e.target.value)}
                              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-ink block mb-1">วันเวลาสิ้นสุด (ถ้ามี)</label>
                            <input
                              type="datetime-local"
                              value={editEndAt}
                              onChange={(e) => setEditEndAt(e.target.value)}
                              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="text-xs font-semibold text-ink block mb-1">สถานที่</label>
                            <input
                              value={editLocation}
                              onChange={(e) => setEditLocation(e.target.value)}
                              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="text-xs font-semibold text-ink block mb-1">ผู้สอน (ถ้ามี)</label>
                            <input
                              value={editInstructor}
                              onChange={(e) => setEditInstructor(e.target.value)}
                              placeholder="เช่น อ.สมชาย ใจดี"
                              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                            />
                          </div>
                        </div>
                        {editError && <div className="text-[12px] text-red">{editError}</div>}
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleSaveEdit(s.sessionId)}
                            disabled={editSaving || !editTitle.trim() || !editStartAt || !editLocation.trim() || editCapacity < 1}
                            className="rounded-lg px-4 py-2 bg-teal text-white text-[13px] font-semibold disabled:opacity-50"
                          >
                            {editSaving ? "กำลังบันทึก..." : "บันทึกการแก้ไข"}
                          </button>
                          <button
                            onClick={closeEdit}
                            className="rounded-lg px-4 py-2 bg-white border border-gray-200 text-ink text-[13px] font-semibold"
                          >
                            ยกเลิก
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {rosterSessionId === s.sessionId && (
                    <div className="mt-3 pt-3 border-t border-gray-200">
                      {rosterLoading ? (
                        <div className="text-[12px] text-muted py-2 text-center">กำลังโหลดรายชื่อ...</div>
                      ) : roster.length === 0 ? (
                        <div className="text-[12px] text-muted py-2 text-center">ยังไม่มีใครจองรอบนี้</div>
                      ) : (
                        <div className="flex flex-col gap-3">
                          {(
                            [
                              { key: "confirmed" as const, label: "ยืนยันที่นั่งแล้ว", rows: groupedRoster.confirmed },
                              { key: "waitlisted" as const, label: "รอคิว (waitlist)", rows: groupedRoster.waitlisted },
                              { key: "other" as const, label: "ประวัติอื่นๆ", rows: groupedRoster.other },
                            ] as const
                          )
                            .filter((g) => g.rows.length > 0)
                            .map((g) => (
                              <div key={g.key}>
                                <div className="text-[11px] font-bold text-muted mb-1.5">
                                  {g.label} ({g.rows.length})
                                </div>
                                <div className="flex flex-col gap-1.5">
                                  {g.rows.map((b, i) => (
                                    <div key={b.bookingId} className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2">
                                      <div className="flex items-center gap-2 min-w-0">
                                        {g.key === "waitlisted" && (
                                          <span className="text-[10.5px] font-bold text-amber shrink-0">#{i + 1}</span>
                                        )}
                                        <span className="text-[12.5px] text-ink truncate">{b.userDisplayName?.trim() || "ไม่พบชื่อพนักงาน"}</span>
                                        <Pill tone={BOOKING_STATUS_TONE[b.status]}>{BOOKING_STATUS_LABEL[b.status]}</Pill>
                                      </div>
                                      {b.status === "confirmed" && (
                                        <div className="flex gap-1.5 shrink-0">
                                          <button
                                            onClick={() => handleMarkAttendance(s.sessionId, b.bookingId, "attended")}
                                            disabled={!rosterHasStarted || decidingBookingId === b.bookingId}
                                            title={!rosterHasStarted ? "เช็คชื่อได้หลังจากรอบอบรมเริ่มแล้วเท่านั้น" : undefined}
                                            className="flex items-center gap-1 rounded-lg px-2.5 py-1 bg-teal text-white text-[11px] font-semibold disabled:opacity-40"
                                          >
                                            <CheckCircle2 size={12} /> เข้าร่วม
                                          </button>
                                          <button
                                            onClick={() => handleMarkAttendance(s.sessionId, b.bookingId, "no_show")}
                                            disabled={!rosterHasStarted || decidingBookingId === b.bookingId}
                                            title={!rosterHasStarted ? "เช็คชื่อได้หลังจากรอบอบรมเริ่มแล้วเท่านั้น" : undefined}
                                            className="flex items-center gap-1 rounded-lg px-2.5 py-1 bg-white border border-gray-200 text-[11px] font-semibold disabled:opacity-40"
                                          >
                                            <XCircle size={12} /> ไม่มา
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
