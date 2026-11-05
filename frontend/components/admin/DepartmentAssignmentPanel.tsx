"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { Users } from "lucide-react";
import { api, Department, DEPARTMENTS } from "@/lib/api";
import { Combobox } from "@/components/ui/Combobox";

// Separate concern from the course wizard — assigning which department an
// employee belongs to, so department-mandatory course rules (Section 12) can
// auto-enroll them. No user directory exists in this app, so this is raw
// userId entry (same limitation already accepted for Enrollment's userId
// fields elsewhere).
//
// This form previously wrote department/position without ever reading the
// user's current values first — selecting someone and saving without
// re-typing their existing position silently blanked it out. Now selecting
// a user requires an explicit "โหลดข้อมูลปัจจุบัน" load before the editable
// fields (and the save button) become available, same pattern as
// EmployeeGoalPanel's "โหลดเป้าหมายปัจจุบัน".
export function DepartmentAssignmentPanel() {
  const { data: session } = useSession();
  const [deptUserId, setDeptUserId] = useState("");
  const [people, setPeople] = useState<{ userId: string; userDisplayName?: string }[]>([]);
  useEffect(() => {
    api.team.listEmployees().then(setPeople);
  }, []);

  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [department, setDepartment] = useState<Department>("Marketing");
  const [position, setPosition] = useState("");
  const [hadExisting, setHadExisting] = useState(false);
  const [deptSaving, setDeptSaving] = useState(false);
  const [deptResult, setDeptResult] = useState<string | null>(null);

  const load = async () => {
    if (!deptUserId.trim()) return;
    setLoading(true);
    setDeptResult(null);
    try {
      const current = await api.admin.getUserDepartment(deptUserId.trim());
      setDepartment(current?.department ?? "Marketing");
      setPosition(current?.position ?? "");
      setHadExisting(!!current);
      setLoaded(true);
    } catch (err: any) {
      setDeptResult(`โหลดไม่สำเร็จ: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveDepartment = async () => {
    if (!deptUserId.trim()) return;
    setDeptSaving(true);
    setDeptResult(null);
    try {
      await api.admin.setUserDepartment(deptUserId.trim(), department, position.trim() || undefined, session?.user?.name ?? undefined);
      setDeptResult(`บันทึกแล้ว — ${deptUserId.trim()} อยู่แผนก ${department}`);
    } catch (err: any) {
      setDeptResult(`บันทึกไม่สำเร็จ: ${err.message}`);
    } finally {
      setDeptSaving(false);
    }
  };

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-6">
      <div className="flex items-center gap-2 mb-4">
        <Users size={18} className="text-teal" />
        <span className="text-[14px] font-bold text-ink">กำหนดแผนกพนักงาน</span>
      </div>
      <p className="text-[12px] text-muted mb-4">
        กำหนดแผนกและตำแหน่งของพนักงาน (ใช้ Keycloak user id) เพื่อให้ระบบมอบหมายรายวิชาบังคับตามแผนกให้อัตโนมัติ
      </p>
      <div className="flex gap-3 items-end flex-wrap mb-4">
        <div>
          <label className="text-xs font-semibold text-ink block mb-1">User ID</label>
          <div className="mb-1.5">
            <Combobox
              items={people.map((p) => ({ key: p.userId, label: p.userDisplayName ?? p.userId }))}
              value={people.some((p) => p.userId === deptUserId) ? deptUserId : ""}
              onChange={(v) => {
                setDeptUserId(v);
                setLoaded(false);
              }}
              placeholder="ค้นหาจากรายชื่อที่มี..."
              clearLabel="— เลือกจากรายชื่อที่มี —"
              width={320}
            />
          </div>
          <input
            value={deptUserId}
            onChange={(e) => {
              setDeptUserId(e.target.value);
              setLoaded(false);
            }}
            placeholder="หรือพิมพ์ user id เอง"
            className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
            style={{ width: 320 }}
          />
        </div>
        <button
          onClick={load}
          disabled={loading || !deptUserId.trim()}
          className="rounded-lg px-4 py-2 border border-gray-200 text-[13px] font-semibold disabled:opacity-50"
        >
          {loading ? "กำลังโหลด..." : "โหลดข้อมูลปัจจุบัน"}
        </button>
      </div>

      {loaded && (
        <>
          {!hadExisting && (
            <p className="text-[11.5px] text-amber mb-3">พนักงานคนนี้ยังไม่เคยตั้งค่าแผนก/ตำแหน่งมาก่อน — กำลังตั้งค่าใหม่</p>
          )}
          <div className="flex gap-3 items-end flex-wrap">
            <div>
              <label className="text-xs font-semibold text-ink block mb-1">แผนก</label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value as Department)}
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-ink block mb-1">ตำแหน่ง (ถ้ามี)</label>
              <input
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                placeholder={hadExisting ? "ยังไม่ได้ตั้งค่า" : "เช่น Senior Engineer"}
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                style={{ width: 220 }}
              />
            </div>
            <button
              onClick={handleSaveDepartment}
              disabled={deptSaving}
              className="rounded-lg px-4 py-2 bg-primary text-primary-fg text-[13px] font-semibold disabled:opacity-50"
            >
              {deptSaving ? "กำลังบันทึก..." : "บันทึก"}
            </button>
          </div>
        </>
      )}
      {deptResult && <p className="text-xs text-muted mt-3">{deptResult}</p>}
    </div>
  );
}
