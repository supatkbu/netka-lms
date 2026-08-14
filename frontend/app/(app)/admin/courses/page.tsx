"use client";

import { useEffect, useState } from "react";
import { api, Course, CourseStatus } from "@/lib/api";
import { STATUS_ORDER, STATUS_META } from "@/lib/courseStatus";
import { CourseStatusBadge } from "@/components/ui/CourseStatusBadge";

// Full course list with inline status control — every status (not just
// "published"), via the admin-only /courses/admin endpoint. Changing a
// course's status here immediately affects whether CoursesService.list()
// (the learner catalog) shows it, so this is real management, not a mock
// table. Its own page/nav item, separate from the "จัดการรายวิชา" wizard —
// authoring a new course and reviewing the whole catalog are different jobs.
export default function AdminCoursesPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusChangingId, setStatusChangingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");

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
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q");
    if (q) setSearch(q);
  }, []);

  const filteredCourses = courses.filter(
    (c) => !search || c.code.toLowerCase().includes(search.toLowerCase()) || c.title.toLowerCase().includes(search.toLowerCase())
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
      setStatusError(err.message);
    } finally {
      setStatusChangingId(null);
    }
  };

  const statusCounts = STATUS_ORDER.map((s) => ({
    status: s,
    count: courses.filter((c) => c.status === s).length,
  }));

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <h1 className="font-bold text-2xl text-ink mb-1">รายวิชาทั้งหมด</h1>
      <p className="text-[13px] text-muted mb-4">รายวิชาทุกสถานะในระบบ พร้อมเปลี่ยนสถานะได้ทันที</p>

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
              <div key={status} className="rounded-xl p-3 text-center" style={{ background: STATUS_META[status].bg }}>
                <div className="text-2xl font-bold" style={{ color: STATUS_META[status].text }}>
                  {count}
                </div>
                <div className="text-[11px] font-semibold mt-0.5" style={{ color: STATUS_META[status].text }}>
                  {STATUS_META[status].label}
                </div>
              </div>
            ))}
          </div>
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
                <th className="pb-2">เปลี่ยนสถานะ</th>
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
                  </td>
                  <td className="py-2">
                    <select
                      value={c.status}
                      disabled={statusChangingId === c.courseId}
                      onChange={(e) => handleStatusChange(c.courseId, e.target.value as CourseStatus)}
                      className="rounded-lg border border-gray-200 px-2 py-1 text-[12px] disabled:opacity-50"
                    >
                      {STATUS_ORDER.map((s) => (
                        <option
                          key={s}
                          value={s}
                          disabled={s === "published" && c.status !== "published"}
                          title={s === "published" && c.status !== "published" ? "เผยแพร่ได้จากปุ่ม Publish ในหน้าจัดการรายวิชาเท่านั้น (ต้องผ่านเช็คลิสต์ความครบถ้วนก่อน)" : undefined}
                        >
                          {STATUS_META[s].label}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
