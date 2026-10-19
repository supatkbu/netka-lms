"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { api, Course, ResetGate } from "@/lib/api";
import { Combobox } from "@/components/ui/Combobox";
import { courseLabel } from "@/lib/course-name";

// Extracted out of the main "จัดการรายวิชา" wizard page into its own
// left-nav destination (AppShell.tsx's NAV_BY_ROLE.admin) so admin doesn't
// have to scroll through the whole course-creation wizard to find it. Same
// POST /chapters/reset a manager already uses on their own team (see
// manager/page.tsx) — the backend lets admin bypass the "must be this
// learner's manager" check (content.controller.ts's isAdmin bypass).
export default function AdminResetProgressPage() {
  const [existingCourses, setExistingCourses] = useState<Course[]>([]);
  const [employees, setEmployees] = useState<{ userId: string; userDisplayName?: string; position?: string }[]>([]);
  const [resetUserId, setResetUserId] = useState("");
  const [resetCourseId, setResetCourseId] = useState("");
  const [resetSaving, setResetSaving] = useState(false);
  const [resetResult, setResetResult] = useState<string | null>(null);
  const [resetGate, setResetGate] = useState<ResetGate | null>(null);
  const [gateLoading, setGateLoading] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);

  useEffect(() => {
    api.admin.listAllCourses().then(setExistingCourses);
    api.team.listEmployees().then((list) =>
      setEmployees([...list].sort((a, b) => (a.userDisplayName ?? "").localeCompare(b.userDisplayName ?? "")))
    );
  }, []);

  useEffect(() => {
    let active = true;
    setResetGate(null);
    setGateError(null);
    if (!resetUserId || !resetCourseId) return () => { active = false; };
    setGateLoading(true);
    api.content.getResetStatus(resetUserId, resetCourseId)
      .then((gate) => { if (active) setResetGate(gate); })
      .catch((err: Error) => { if (active) setGateError(err.message); })
      .finally(() => { if (active) setGateLoading(false); });
    return () => { active = false; };
  }, [resetUserId, resetCourseId]);

  const handleResetCourse = async () => {
    if (!resetUserId || !resetCourseId) return;
    setResetSaving(true);
    setResetResult(null);
    try {
      await api.content.resetChapterProgress(resetUserId, resetCourseId, true);
      const courseLabel = existingCourses.find((c) => c.courseId === resetCourseId)?.code ?? resetCourseId;
      const userLabel = employees.find((e) => e.userId === resetUserId)?.userDisplayName ?? resetUserId;
      setResetResult(`รีเซ็ตแล้ว — ${userLabel} จะเริ่มเรียนรายวิชา ${courseLabel} ใหม่ตั้งแต่บทที่ 1`);
      api.content.getResetStatus(resetUserId, resetCourseId)
        .then(setResetGate)
        .catch(() => setResetGate(null));
    } catch (err: any) {
      setResetResult(`รีเซ็ตไม่สำเร็จ: ${err.message}`);
    } finally {
      setResetSaving(false);
    }
  };

  return (
    <div className="p-8 max-w-2xl mx-auto">
      <h1 className="font-bold text-2xl text-ink mb-1">รีเซ็ตรายวิชาที่เรียนให้พนักงาน</h1>
      <p className="text-[13px] text-muted mb-6">
        รีเซ็ตความคืบหน้าบทเรียนและสิทธิ์ทำแบบทดสอบใหม่ทั้งหมดของผู้เรียนคนนี้สำหรับรายวิชาที่เลือก
        ผู้เรียนต้องเรียนใหม่ตั้งแต่บทที่ 1 และผลจะแสดงในหน้าของพนักงานทันที
      </p>

      <div className="rounded-2xl border border-gray-200 bg-white p-6">
      <div className="mb-5 rounded-xl border border-blue-200 bg-blue-50 p-4 text-[13px] leading-6 text-ink">
        <strong>ใครเป็นผู้รีเซ็ตเมื่อผู้เรียนครบ 3 ครั้ง:</strong> ผู้ดูแลระบบ LMS ที่มีบัญชีบทบาท <code>admin</code> เท่านั้น
        โดยเข้าหน้านี้จากเมนู <strong>Admin → รีเซ็ตรายวิชาที่เรียน</strong> การรีเซ็ตของ Admin จะส่งผู้เรียนกลับไปเริ่มบทที่ 1
        และเริ่มโควตารีเซ็ตด้วยตัวเองรอบใหม่ 3 ครั้ง
      </div>

        <div className="flex items-center gap-2 mb-4">
          <RefreshCw size={18} className="text-teal" />
          <span className="text-[14px] font-bold text-ink">รีเซ็ตรายวิชาให้ผู้เรียน</span>
        </div>
        <div className="flex gap-3 items-end flex-wrap">
          <div>
            <label className="text-xs font-semibold text-ink block mb-1">พนักงาน (ผู้เรียน)</label>
            <Combobox
              items={employees.map((emp) => ({ key: emp.userId, label: emp.userDisplayName ?? emp.userId, subLabel: emp.position }))}
              value={resetUserId}
              onChange={setResetUserId}
              placeholder="ค้นหาพนักงาน..."
              clearLabel="— เลือกพนักงาน —"
              width={320}
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-ink block mb-1">รายวิชา</label>
            <Combobox
              items={existingCourses.map((c) => ({ key: c.courseId, label: `${courseLabel(c)}` }))}
              value={resetCourseId}
              onChange={setResetCourseId}
              placeholder="ค้นหารายวิชา..."
              clearLabel="— เลือกรายวิชา —"
              width={320}
            />
          </div>
          <button
            onClick={handleResetCourse}
            disabled={resetSaving || !resetUserId.trim() || !resetCourseId}
            className="rounded-lg px-4 py-2 bg-red text-white text-[13px] font-semibold disabled:opacity-50"
          >
            {resetSaving ? "กำลังรีเซ็ต..." : resetGate && !resetGate.canSelfReset ? "Admin รีเซ็ตและคืนสิทธิ์ 3 ครั้ง" : "รีเซ็ตรายวิชา"}
          </button>
        </div>
        {(gateLoading || resetGate || gateError) && (
          <div className="mt-4 rounded-lg bg-gray-50 px-3 py-2 text-xs text-muted">
            {gateLoading && "กำลังตรวจสิทธิ์รีเซ็ตของผู้เรียน..."}
            {gateError && `ตรวจสิทธิ์ไม่สำเร็จ: ${gateError}`}
            {resetGate && (resetGate.canSelfReset
              ? `ผู้เรียนใช้สิทธิ์แล้ว ${resetGate.selfResetsUsed}/${resetGate.limit} ครั้ง และยังรีเซ็ตด้วยตัวเองได้ ${resetGate.limit - resetGate.selfResetsUsed} ครั้ง`
              : `ผู้เรียนใช้สิทธิ์ครบ ${resetGate.selfResetsUsed}/${resetGate.limit} ครั้งแล้ว ต้องให้ Admin กดรีเซ็ตในหน้านี้`) }
          </div>
        )}
        {resetResult && <p className="text-xs text-muted mt-3">{resetResult}</p>}
      </div>
    </div>
  );
}
