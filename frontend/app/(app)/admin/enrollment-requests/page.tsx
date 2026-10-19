"use client";

import { useEffect, useState } from "react";
import { ClipboardList } from "lucide-react";
import { api, Course, EnrollmentRequest } from "@/lib/api";
import { Pill } from "@/components/ui/Pill";
import { courseLabel as formatCourseLabel } from "@/lib/course-name";

// Org-wide approval queue — approval authority for enrollment requests moved
// from manager to admin-only at the user's explicit request (see
// EnrollmentRequestController's header comment on the backend). Every
// request regardless of whose team it came from lands here now; managers
// keep read-only visibility into their own team's requests on their own
// dashboard (manager/page.tsx), but the approve/reject actions that used to
// live there were removed.
//
// courseCode/courseTitle aren't stored on EnrollmentRequest itself (see
// api.ts's EnrollmentRequest type — just courseId) — same pattern as
// admin/reset-progress/page.tsx: fetch the course list once and resolve
// locally, rather than adding a server-side join for something this small.
const STATUS_LABEL: Record<string, string> = { pending: "รอดำเนินการ", approved: "อนุมัติแล้ว", rejected: "ปฏิเสธแล้ว" };
const STATUS_TONE: Record<string, "amber" | "teal" | "red"> = { pending: "amber", approved: "teal", rejected: "red" };

export default function AdminEnrollmentRequestsPage() {
  const [requests, setRequests] = useState<EnrollmentRequest[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [statusFilter, setStatusFilter] = useState<"pending" | "approved" | "rejected" | "">("pending");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const load = () => {
    setLoading(true);
    setLoadError(null);
    Promise.all([api.enrollmentRequests.all(statusFilter || undefined), api.admin.listAllCourses()])
      .then(([reqs, courseList]) => {
        setRequests(reqs);
        setCourses(courseList);
      })
      .catch((err: any) => setLoadError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, [statusFilter]);

  const courseLabel = (courseId: string) => {
    const c = courses.find((c) => c.courseId === courseId);
    return c ? formatCourseLabel(c) : courseId;
  };

  const handleApprove = async (requestId: string) => {
    setDecidingId(requestId);
    setDecisionError(null);
    try {
      await api.enrollmentRequests.approve(requestId);
      load();
    } catch (err: any) {
      setDecisionError(err.message);
    } finally {
      setDecidingId(null);
    }
  };

  const handleReject = async (requestId: string) => {
    if (!rejectReason.trim()) return;
    setDecidingId(requestId);
    setDecisionError(null);
    try {
      await api.enrollmentRequests.reject(requestId, rejectReason.trim());
      setRejectingId(null);
      setRejectReason("");
      load();
    } catch (err: any) {
      setDecisionError(err.message);
    } finally {
      setDecidingId(null);
    }
  };

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <h1 className="font-bold text-2xl text-ink mb-1">อนุมัติคำขอลงทะเบียน</h1>
      <p className="text-[13px] text-muted mb-6">
        คำขอลงทะเบียนเรียนที่ต้องอนุมัติ ทั้งองค์กร (ทุกทีม) — เดิมหัวหน้างานเป็นผู้อนุมัติของทีมตัวเอง
        ตอนนี้เปลี่ยนมาเป็น admin อนุมัติทั้งหมดแทน
      </p>

      <div className="rounded-2xl border border-gray-200 bg-white p-5">
        <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
          <div className="flex items-center gap-2">
            <ClipboardList size={18} className="text-teal" />
            <span className="text-[14px] font-bold text-ink">คำขอลงทะเบียน</span>
            {requests.length > 0 && <Pill tone={STATUS_TONE[statusFilter] ?? "amber"}>{requests.length}</Pill>}
          </div>
          <div className="flex gap-2">
            {(["pending", "approved", "rejected", ""] as const).map((s) => (
              <button
                key={s || "all"}
                onClick={() => setStatusFilter(s)}
                className={`rounded-full px-3 py-1 text-[11.5px] font-semibold ${
                  statusFilter === s ? "bg-ink text-white" : "bg-gray-100 text-gray-600"
                }`}
              >
                {s ? STATUS_LABEL[s] : "ทั้งหมด"}
              </button>
            ))}
          </div>
        </div>

        {decisionError && <div className="text-[12px] text-red mb-3">{decisionError}</div>}
        {loadError && <div className="text-[12px] text-red mb-3">โหลดข้อมูลไม่สำเร็จ: {loadError}</div>}

        {loading ? (
          <div className="text-[12px] text-muted py-4 text-center">กำลังโหลด...</div>
        ) : requests.length === 0 ? (
          <div className="text-[12px] text-muted py-4 text-center">ไม่มีคำขอ{statusFilter ? STATUS_LABEL[statusFilter] : ""}</div>
        ) : (
          <div className="flex flex-col gap-3">
            {requests.map((r) => (
              <div key={r.requestId} className="rounded-lg px-4 py-3 bg-[#F5F6F8]">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <span className="text-[13px] font-semibold text-ink">{r.userDisplayName ?? r.userId}</span>
                    <span className="text-[13px] text-muted"> ขอลงทะเบียน {courseLabel(r.courseId)}</span>
                    <div className="text-[11px] text-muted mt-0.5">
                      ส่งคำขอเมื่อ {new Date(r.requestedAt).toLocaleString("th-TH")}
                      {r.reason && <> · เหตุผล: {r.reason}</>}
                      {r.status !== "pending" && r.decidedAt && <> · ตัดสินใจเมื่อ {new Date(r.decidedAt).toLocaleString("th-TH")}</>}
                      {r.status === "rejected" && r.rejectReason && <> · เหตุผลที่ปฏิเสธ: {r.rejectReason}</>}
                    </div>
                  </div>
                  {r.status === "pending" ? (
                    <div className="flex gap-2 shrink-0">
                      <button
                        onClick={() => handleApprove(r.requestId)}
                        disabled={decidingId === r.requestId}
                        className="rounded-lg px-3 py-1.5 bg-teal text-white text-xs font-semibold disabled:opacity-50"
                      >
                        อนุมัติ
                      </button>
                      <button
                        onClick={() => setRejectingId(rejectingId === r.requestId ? null : r.requestId)}
                        className="rounded-lg px-3 py-1.5 bg-white border border-gray-200 text-xs font-semibold"
                      >
                        ปฏิเสธ
                      </button>
                    </div>
                  ) : (
                    <Pill tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Pill>
                  )}
                </div>
                {rejectingId === r.requestId && (
                  <div className="flex gap-2 mt-3">
                    <input
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="ระบุเหตุผลที่ปฏิเสธ (จำเป็น)"
                      className="flex-1 rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px]"
                    />
                    <button
                      onClick={() => handleReject(r.requestId)}
                      disabled={!rejectReason.trim() || decidingId === r.requestId}
                      className="rounded-lg px-3 py-1.5 bg-red text-white text-xs font-semibold disabled:opacity-50"
                    >
                      ยืนยันปฏิเสธ
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
