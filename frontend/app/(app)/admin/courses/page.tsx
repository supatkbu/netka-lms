"use client";

import { useEffect, useState } from "react";
import { api, Course, CourseStatus } from "@/lib/api";
import { STATUS_ORDER, STATUS_META } from "@/lib/courseStatus";
import { CourseStatusBadge } from "@/components/ui/CourseStatusBadge";
import { ThaiDateInput } from "@/components/ui/ThaiDateInput";

type CourseEditDraft = {
  fullname: string;
  summary: string;
  titleTh: string;
  hours: number;
  durationUnit: "hours" | "days";
  passScore: number;
  category: Course["category"] | "";
  objectives: string;
  learningOutcome: string;
  startDate: string;
  endDate: string;
};

function editDraftFor(course: Course): CourseEditDraft {
  return {
    fullname: course.title,
    summary: course.description ?? "",
    titleTh: course.titleTh ?? "",
    hours: course.hours,
    durationUnit: course.durationUnit,
    passScore: course.passScore,
    category: course.category ?? "",
    objectives: course.objectives ?? "",
    learningOutcome: course.learningOutcome ?? "",
    startDate: course.startDate ?? "",
    endDate: course.endDate ?? "",
  };
}

// Full course list with inline status control — every status (not just
// "published"), via the admin-only /courses/admin endpoint. Changing a
// course's status here immediately affects whether CoursesService.list()
// (the learner catalog) shows it, so this is real management, not a mock
// table. Its own page/nav item, separate from the "จัดการรายวิชา" wizard —
// authoring a new course and reviewing the whole catalog are different jobs.
const PUBLISHED_LOCK_HINT = "วิชาที่เผยแพร่แล้วเปลี่ยนสถานะจากช่องนี้ไม่ได้ — กดปุ่ม \"หยุดเผยแพร่\" ได้ และกด \"เผยแพร่\" เพื่อเปิดคืนทีเดียว";

// The backend answers in English; map the known guard messages to Thai so an
// admin sees what to do next instead of a raw API sentence.
function friendlyStatusError(message: string): string {
  if (/published course versions are immutable/i.test(message)) return PUBLISHED_LOCK_HINT;
  if (/ready status may only be set/i.test(message)) return "สถานะพร้อมเผยแพร่ตั้งได้จากผลการตรวจเนื้อหา (Content Review) ที่อนุมัติแล้วเท่านั้น";
  return message;
}

export default function AdminCoursesPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusChangingId, setStatusChangingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [editDraft, setEditDraft] = useState<CourseEditDraft | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [unpublishTarget, setUnpublishTarget] = useState<Course | null>(null);
  const [unpublishReason, setUnpublishReason] = useState("");
  const [unpublishing, setUnpublishing] = useState(false);
  const [unpublishError, setUnpublishError] = useState<string | null>(null);
  const [resumingId, setResumingId] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    api.admin
      .listAllCourses()
      .then(setCourses)
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  // Read the header search's ?q= without useSearchParams — that hook forces
  // this page out of static prerendering unless wrapped in <Suspense>, which
  // broke the production build. This page is fully client-rendered anyway,
  // so reading window.location once on mount avoids the build-time cost.
  // ?status=draft (from the admin home's production pipeline) limits the list to one stage.
  const [statusFilter, setStatusFilter] = useState<CourseStatus | "">("");
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const q = params.get("q");
    if (q) setSearch(q);
    const st = params.get("status");
    if (st && (STATUS_ORDER as string[]).includes(st)) setStatusFilter(st as CourseStatus);
  }, []);

  const filteredCourses = courses.filter(
    (c) =>
      (!statusFilter || c.status === statusFilter) &&
      (!search || c.code.toLowerCase().includes(search.toLowerCase()) || c.title.toLowerCase().includes(search.toLowerCase()))
  );

  const [statusError, setStatusError] = useState<string | null>(null);

  // Workflow 31 ("Publish หลักสูตร") — เผยแพร่ต้องผ่านเช็คลิสต์ความครบถ้วน
  // (CoursesService.checkPublishReadiness) ผ่านหน้า "จัดการรายวิชา" wizard's
  // ปุ่ม Publish เท่านั้น ไม่ใช่ dropdown ทั่วไปนี้ที่ข้ามเช็คลิสต์ไปตรงๆ —
  // "published" ถูกกันไว้ใน <option disabled> ด้านล่างแล้ว แต่ยังดัก error
  // ตรงนี้ไว้ด้วยเผื่อ backend ปฏิเสธ (defense in depth)
  const handleStatusChange = async (courseId: string, status: CourseStatus) => {
    setStatusChangingId(courseId);
    setStatusError(null);
    try {
      await api.admin.setCourseStatus(courseId, status);
      setCourses((cs) => cs.map((c) => (c.courseId === courseId ? { ...c, status } : c)));
    } catch (err: any) {
      setStatusError(friendlyStatusError(err.message));
    } finally {
      setStatusChangingId(null);
    }
  };

  const confirmUnpublish = async () => {
    if (!unpublishTarget) return;
    setUnpublishing(true);
    setUnpublishError(null);
    try {
      await api.admin.unpublishCourse(unpublishTarget.courseId, unpublishReason.trim() || undefined);
      setCourses((cs) => cs.map((c) => (c.courseId === unpublishTarget.courseId ? { ...c, status: "ready", paused: true } : c)));
      setUnpublishTarget(null);
      setUnpublishReason("");
    } catch (err: any) {
      setUnpublishError(err.message);
    } finally {
      setUnpublishing(false);
    }
  };

  const handleResume = async (courseId: string) => {
    setResumingId(courseId);
    setStatusError(null);
    try {
      await api.admin.resumeCourse(courseId);
      setCourses((cs) => cs.map((c) => (c.courseId === courseId ? { ...c, status: "published", paused: false } : c)));
    } catch (err: any) {
      setStatusError(err.message);
    } finally {
      setResumingId(null);
    }
  };

  const openEdit = (course: Course) => {
    setEditingCourse(course);
    setEditDraft(editDraftFor(course));
    setEditError(null);
  };

  const saveEdit = async () => {
    if (!editingCourse || !editDraft) return;
    if (!editDraft.fullname.trim()) {
      setEditError("กรุณาระบุชื่อรายวิชา");
      return;
    }
    if (editDraft.startDate && editDraft.endDate && editDraft.endDate < editDraft.startDate) {
      setEditError("วันสิ้นสุดรายวิชาต้องไม่ก่อนวันเริ่มรายวิชา");
      return;
    }
    setSavingEdit(true);
    setEditError(null);
    try {
      const schedule = {
        startDate: editDraft.startDate || undefined,
        endDate: editDraft.endDate || undefined,
      };
      const updated = await api.admin.updateCourseDetails(
        editingCourse.courseId,
        editingCourse.status === "published"
          ? schedule
          : {
              ...schedule,
              fullname: editDraft.fullname.trim(),
              summary: editDraft.summary,
              titleTh: editDraft.titleTh,
              hours: editDraft.hours,
              durationUnit: editDraft.durationUnit,
              passScore: editDraft.passScore,
              category: editDraft.category || undefined,
              objectives: editDraft.objectives,
              learningOutcome: editDraft.learningOutcome,
            }
      );
      setCourses((items) => items.map((course) => (course.courseId === updated.courseId ? updated : course)));
      setEditingCourse(null);
      setEditDraft(null);
    } catch (err: any) {
      setEditError(err.message);
    } finally {
      setSavingEdit(false);
    }
  };

  const statusCounts = STATUS_ORDER.map((s) => ({
    status: s,
    count: courses.filter((c) => c.status === s).length,
  }));

  return (
    <div className="p-8 max-w-7xl mx-auto">
      <h1 className="font-bold text-2xl text-ink mb-1">รายวิชาทั้งหมด</h1>
      <p className="text-[13px] text-muted mb-4">รายวิชาทุกสถานะในระบบ พร้อมแก้ไขข้อมูล ช่วงวันเรียน เนื้อหา และสถานะ</p>

      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="ค้นหารายวิชา เช่น NDPP101, NLG101..."
        className="w-full max-w-sm rounded-lg border border-gray-200 px-3 py-2 text-[13px] mb-6"
      />

      {/* Status dashboard (Section 1) — real counts from /courses/admin,
          not placeholders. Colors match STATUS_META. */}
      {!loading && courses.length > 0 && (
        <div className="rounded-2xl border border-gray-200 bg-white p-5 mb-6">
          <div className="text-[13px] font-bold text-ink mb-3">สถานะรายวิชาโดยรวม</div>
          <div className="grid grid-cols-5 gap-3">
            {statusCounts.map(({ status, count }) => (
              <div key={status} className="rounded-xl p-3 text-center" style={{ background: "rgb(var(--c-surface))" }}>
                <div className="text-2xl font-bold text-ink">
                  {count}
                </div>
                <div className="text-[11px] font-semibold mt-0.5 text-muted">
                  {STATUS_META[status].label}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {statusFilter && (
        <div className="text-[12.5px] text-muted mb-3">
          กำลังแสดงเฉพาะสถานะ &quot;{STATUS_META[statusFilter].label}&quot; ({filteredCourses.length} รายวิชา) —{" "}
          <button type="button" onClick={() => setStatusFilter("")} className="underline font-semibold text-ink">ล้างตัวกรอง</button>
        </div>
      )}
      {statusError && <div className="text-[12.5px] text-red mb-3">{statusError}</div>}

      {loading ? (
        <div className="text-[12.5px] text-muted">กำลังโหลด...</div>
      ) : courses.length === 0 ? (
        <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center text-[13px] text-muted">
          ยังไม่มีรายวิชาในระบบ
        </div>
      ) : filteredCourses.length === 0 ? (
        <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center text-[13px] text-muted">
          ไม่พบรายวิชาที่ตรงกับคำค้นหา
        </div>
      ) : (
        <div className="rounded-2xl border border-gray-200 bg-white p-5 overflow-x-auto">
          <table className="w-full text-[12.5px]">
            <thead>
              <tr className="text-left text-muted border-b border-gray-100">
                <th className="pb-2 pr-3">รหัส</th>
                <th className="pb-2 pr-3">ชื่อรายวิชา</th>
                <th className="pb-2 pr-3">เวอร์ชัน</th>
                <th className="pb-2 pr-3">สถานะ</th>
                <th className="pb-2 pr-3">เปลี่ยนสถานะ</th>
                <th className="pb-2">จัดการ</th>
              </tr>
            </thead>
            <tbody>
              {filteredCourses.map((c) => (
                <tr key={c.courseId} className="border-b border-gray-50 last:border-0">
                  <td className="py-2 pr-3 font-semibold text-ink">{c.code}</td>
                  <td className="py-2 pr-3">{c.title}</td>
                  <td className="py-2 pr-3 text-muted">{c.version}</td>
                  <td className="py-2 pr-3">
                    <CourseStatusBadge status={c.status} />
                    {c.paused && <div className="mt-1 text-[11px] font-semibold text-amber">หยุดเผยแพร่ชั่วคราว</div>}
                  </td>
                  <td className="py-2 pr-3">
                    <select
                      value={c.status}
                      disabled={statusChangingId === c.courseId || c.status === "published"}
                      title={c.status === "published" ? PUBLISHED_LOCK_HINT : undefined}
                      onChange={(e) => handleStatusChange(c.courseId, e.target.value as CourseStatus)}
                      className="rounded-lg border border-gray-200 px-2 py-1 text-[12px] disabled:opacity-50"
                    >
                      {STATUS_ORDER.map((s) => (
                        <option
                          key={s}
                          value={s}
                          disabled={(s === "published" && c.status !== "published") || (s === "ready" && c.status !== "ready")}
                          title={
                            s === "published" && c.status !== "published"
                              ? "เผยแพร่ได้จากปุ่ม Publish ในหน้าจัดการรายวิชาเท่านั้น (ต้องผ่านเช็คลิสต์ความครบถ้วนก่อน)"
                              : s === "ready" && c.status !== "ready"
                                ? "สถานะพร้อมเผยแพร่ตั้งได้จากผลการตรวจเนื้อหา (Content Review) ที่อนุมัติแล้วเท่านั้น"
                                : undefined
                          }
                        >
                          {STATUS_META[s].label}
                        </option>
                      ))}
                    </select>
                    {c.status === "published" && <div className="mt-1 max-w-[16rem] text-[11px] text-muted">{PUBLISHED_LOCK_HINT}</div>}
                  </td>
                  <td className="py-2">
                    <div className="flex gap-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEdit(c)}
                        className="rounded-lg border border-gray-200 px-2.5 py-1 text-[11.5px] font-semibold text-ink hover:bg-gray-50"
                      >
                        แก้ไขข้อมูล/เวลา
                      </button>
                      <a
                        href={`/admin/new-course?courseId=${encodeURIComponent(c.courseId)}&step=content`}
                        className="rounded-lg border border-teal px-2.5 py-1 text-[11.5px] font-semibold text-teal hover:bg-tealbg"
                      >
                        แก้ไขเนื้อหา
                      </a>
                      {c.status === "published" && (
                        <button
                          type="button"
                          onClick={() => { setUnpublishTarget(c); setUnpublishReason(""); setUnpublishError(null); }}
                          className="rounded-lg border border-red px-2.5 py-1 text-[11.5px] font-semibold text-red hover:bg-redbg"
                        >
                          หยุดเผยแพร่
                        </button>
                      )}
                      {c.paused && (
                        <button
                          type="button"
                          onClick={() => void handleResume(c.courseId)}
                          disabled={resumingId === c.courseId}
                          className="rounded-lg bg-teal px-2.5 py-1 text-[11.5px] font-bold text-white disabled:opacity-50"
                        >
                          {resumingId === c.courseId ? "กำลังเผยแพร่..." : "เผยแพร่"}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editingCourse && editDraft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="edit-course-title" onMouseDown={(event) => { if (event.target === event.currentTarget && !savingEdit) setEditingCourse(null); }}>
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 id="edit-course-title" className="text-lg font-bold text-ink">แก้ไข {editingCourse.code}</h2>
                <p className="text-[12px] text-muted">แก้ข้อมูลรายวิชาและช่วงวันที่เปิดเรียน (Asia/Bangkok)</p>
              </div>
              <button type="button" onClick={() => setEditingCourse(null)} disabled={savingEdit} aria-label="ปิดหน้าต่างแก้ไขรายวิชา" className="rounded-lg px-2 py-1 text-xl text-muted hover:bg-gray-100 disabled:opacity-50">×</button>
            </div>

            {editingCourse.status === "published" && (
              <div className="mb-4 rounded-xl border border-amber/30 bg-amberbg p-3 text-[12px] text-ink">
                เวอร์ชันที่เผยแพร่แล้วแก้ไขรายละเอียดไม่ได้เพื่อรักษาประวัติเวอร์ชัน แต่ยังขยายหรือปรับช่วงวันเรียนได้
              </div>
            )}

            <fieldset disabled={editingCourse.status === "published" || savingEdit} className="grid grid-cols-1 gap-4 disabled:opacity-60 sm:grid-cols-2">
              <label className="text-[12px] font-semibold text-ink sm:col-span-2">ชื่อรายวิชา
                <input value={editDraft.fullname} onChange={(e) => setEditDraft({ ...editDraft, fullname: e.target.value })} className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 font-normal" />
              </label>
              <label className="text-[12px] font-semibold text-ink sm:col-span-2">ชื่อภาษาไทย
                <input value={editDraft.titleTh} onChange={(e) => setEditDraft({ ...editDraft, titleTh: e.target.value })} className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 font-normal" />
              </label>
              <label className="text-[12px] font-semibold text-ink sm:col-span-2">คำอธิบายรายวิชา
                <textarea value={editDraft.summary} onChange={(e) => setEditDraft({ ...editDraft, summary: e.target.value })} rows={3} className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 font-normal" />
              </label>
              <label className="text-[12px] font-semibold text-ink">ระยะเวลาเรียน
                <input type="number" min={0} value={editDraft.hours} onChange={(e) => setEditDraft({ ...editDraft, hours: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 font-normal" />
              </label>
              <label className="text-[12px] font-semibold text-ink">หน่วยระยะเวลา
                <select value={editDraft.durationUnit} onChange={(e) => setEditDraft({ ...editDraft, durationUnit: e.target.value as "hours" | "days" })} className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 font-normal">
                  <option value="hours">ชั่วโมง</option><option value="days">วัน</option>
                </select>
              </label>
              <label className="text-[12px] font-semibold text-ink">คะแนนผ่าน (%)
                <input type="number" min={0} max={100} value={editDraft.passScore} onChange={(e) => setEditDraft({ ...editDraft, passScore: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 font-normal" />
              </label>
              <label className="text-[12px] font-semibold text-ink">หมวดหมู่
                <select value={editDraft.category} onChange={(e) => setEditDraft({ ...editDraft, category: e.target.value as CourseEditDraft["category"] })} className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 font-normal">
                  <option value="">— ไม่ระบุ —</option>
                  {(["Product", "Technical", "Sales", "Support", "Management"] as const).map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>
              <label className="text-[12px] font-semibold text-ink sm:col-span-2">วัตถุประสงค์ของรายวิชา
                <textarea value={editDraft.objectives} onChange={(e) => setEditDraft({ ...editDraft, objectives: e.target.value })} rows={2} className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 font-normal" />
              </label>
              <label className="text-[12px] font-semibold text-ink sm:col-span-2">ผลลัพธ์การเรียนรู้
                <textarea value={editDraft.learningOutcome} onChange={(e) => setEditDraft({ ...editDraft, learningOutcome: e.target.value })} rows={2} className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 font-normal" />
              </label>
            </fieldset>

            <div className="mt-5 grid grid-cols-1 gap-4 rounded-xl bg-gray-50 p-4 sm:grid-cols-2">
              <label className="text-[12px] font-semibold text-ink">วันเริ่มเรียน
                <ThaiDateInput value={editDraft.startDate} disabled={savingEdit} onChange={(e) => setEditDraft({ ...editDraft, startDate: e.target.value })} className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 font-normal" />
              </label>
              <label className="text-[12px] font-semibold text-ink">วันสิ้นสุด / ขยายเวลาเรียนถึง
                <ThaiDateInput value={editDraft.endDate} min={editDraft.startDate || undefined} disabled={savingEdit} onChange={(e) => setEditDraft({ ...editDraft, endDate: e.target.value })} className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 font-normal" />
              </label>
            </div>

            {editError && <div className="mt-3 text-[12px] text-red">{editError}</div>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setEditingCourse(null)} disabled={savingEdit} className="rounded-lg border border-gray-200 px-4 py-2 text-[12px] font-semibold text-ink disabled:opacity-50">ยกเลิก</button>
              <button type="button" onClick={() => void saveEdit()} disabled={savingEdit} className="rounded-lg bg-teal px-4 py-2 text-[12px] font-bold text-white disabled:opacity-50">{savingEdit ? "กำลังบันทึก..." : "บันทึกการแก้ไข"}</button>
            </div>
          </div>
        </div>
      )}
      {unpublishTarget && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="unpublish-title">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <h2 id="unpublish-title" className="text-lg font-bold text-ink">หยุดเผยแพร่ {unpublishTarget.code}</h2>
            <p className="mt-1 text-[13px] text-muted">
              {unpublishTarget.title} จะหายจากแคตตาล็อกของผู้เรียนทันที ผู้ที่ลงทะเบียนหรือเรียนจบไปแล้วยังคงมีประวัติและใบประกาศเดิม
              เมื่อพร้อม กดปุ่ม "เผยแพร่" ที่แถวของรายวิชาเพื่อเปิดคืนได้ทันที ไม่ต้องตรวจเนื้อหาใหม่
            </p>
            <label className="mt-3 block text-[12.5px] font-semibold text-ink" htmlFor="unpublish-reason">เหตุผล (ไม่บังคับ)</label>
            <textarea
              id="unpublish-reason"
              value={unpublishReason}
              onChange={(e) => setUnpublishReason(e.target.value)}
              rows={2}
              className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-teal"
            />
            {unpublishError && <div className="mt-2 text-[12.5px] text-red">{unpublishError}</div>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setUnpublishTarget(null)} disabled={unpublishing}
                className="rounded-lg border border-gray-200 px-3 py-1.5 text-[13px] font-semibold text-ink disabled:opacity-50">ยกเลิก</button>
              <button type="button" onClick={confirmUnpublish} disabled={unpublishing}
                className="rounded-lg bg-red px-3 py-1.5 text-[13px] font-semibold text-white disabled:opacity-50">
                {unpublishing ? "กำลังหยุด..." : "ยืนยันหยุดเผยแพร่"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
