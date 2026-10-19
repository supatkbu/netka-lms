"use client";

import { useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { Users } from "lucide-react";
import { api } from "@/lib/api";
import { Combobox } from "@/components/ui/Combobox";

// Fixes Team Dashboard's "ทีมของคุณ 0 คน" issue — a manager's team had no
// real definition before this (it was just "people I've assigned a course
// to"). Raw-userId-entry limitation (no HRIS reporting-line feed), same as
// DepartmentAssignmentPanel.
//
// Previously this form only auto-filled the userId/displayName on select —
// Manager ID, ตำแหน่ง, and Mentor ID always started blank even for someone
// who already had a real TeamMembership row, so saving without re-typing
// those fields silently overwrote them to empty. Selecting a user now
// requires an explicit "โหลดข้อมูลปัจจุบัน" load first (same pattern as
// EmployeeGoalPanel), which pre-fills all of it from the real row.
export function SupervisorAssignmentPanel() {
  const { data: session } = useSession();
  const [teamUserId, setTeamUserId] = useState("");
  const [teamUserDisplayName, setTeamUserDisplayName] = useState("");
  const [teamManagerId, setTeamManagerId] = useState("");
  const [teamManagerDisplayName, setTeamManagerDisplayName] = useState("");
  const [teamPosition, setTeamPosition] = useState("");
  const [teamMentorId, setTeamMentorId] = useState("");
  const [teamMentorDisplayName, setTeamMentorDisplayName] = useState("");
  const [teamSaving, setTeamSaving] = useState(false);
  const [teamResult, setTeamResult] = useState<string | null>(null);

  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [hadExisting, setHadExisting] = useState(false);

  const [pickerEmployees, setPickerEmployees] = useState<{ userId: string; userDisplayName?: string }[]>([]);
  const [pickerManagers, setPickerManagers] = useState<{ managerId: string; managerDisplayName?: string }[]>([]);
  useEffect(() => {
    api.team.listEmployees().then(setPickerEmployees);
    api.team.listManagers().then(setPickerManagers);
  }, []);
  // Mentor can be a peer employee or a manager — union of both, deduped.
  const pickerPeople = useMemo(() => {
    const byId = new Map<string, string | undefined>();
    for (const e of pickerEmployees) byId.set(e.userId, e.userDisplayName);
    for (const m of pickerManagers) byId.set(m.managerId, m.managerDisplayName);
    return Array.from(byId.entries()).map(([userId, userDisplayName]) => ({ userId, userDisplayName }));
  }, [pickerEmployees, pickerManagers]);

  const load = async () => {
    if (!teamUserId.trim()) return;
    setLoading(true);
    setTeamResult(null);
    try {
      const current = await api.team.getMembership(teamUserId.trim());
      setTeamManagerId(current?.managerId ?? "");
      setTeamManagerDisplayName(current?.managerDisplayName ?? "");
      setTeamPosition(current?.position ?? "");
      setTeamMentorId(current?.mentorId ?? "");
      setTeamMentorDisplayName(current?.mentorDisplayName ?? "");
      if (current?.userDisplayName) setTeamUserDisplayName(current.userDisplayName);
      setHadExisting(!!current);
      setLoaded(true);
    } catch (err: any) {
      setTeamResult(`โหลดไม่สำเร็จ: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveTeamMembership = async () => {
    if (!teamUserId.trim() || !teamManagerId.trim()) return;
    setTeamSaving(true);
    setTeamResult(null);
    try {
      await api.team.setMembership(
        teamUserId.trim(),
        teamManagerId.trim(),
        teamPosition.trim() || undefined,
        teamUserDisplayName.trim() || undefined,
        teamManagerDisplayName.trim() || undefined,
        teamMentorId.trim() || undefined,
        teamMentorDisplayName.trim() || undefined,
        session?.user?.name ?? undefined
      );
      setTeamResult(`บันทึกแล้ว — ${teamUserId.trim()} อยู่ทีมของหัวหน้างาน ${teamManagerId.trim()}`);
    } catch (err: any) {
      setTeamResult(`บันทึกไม่สำเร็จ: ${err.message}`);
    } finally {
      setTeamSaving(false);
    }
  };

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-6">
      <div className="flex items-center gap-2 mb-4">
        <Users size={18} className="text-teal" />
        <span className="text-[14px] font-bold text-ink">กำหนดหัวหน้างาน</span>
      </div>
      <p className="text-[12px] text-muted mb-4">
        กำหนดว่าพนักงานคนนี้อยู่ในทีมของหัวหน้างานคนไหน เพื่อให้แดชบอร์ดทีมแสดงทีมจริง — เลือกจากรายชื่อที่มีอยู่ในระบบได้เลย
        หรือพิมพ์ user id เองถ้าเป็นคนใหม่ที่ยังไม่เคยเข้าระบบ
      </p>
      <div className="flex gap-3 items-end flex-wrap mb-4">
        <div>
          <label className="text-xs font-semibold text-ink block mb-1">User ID (พนักงาน)</label>
          <div className="mb-1.5">
            <Combobox
              items={pickerEmployees.map((p) => ({ key: p.userId, label: p.userDisplayName ?? p.userId }))}
              value={pickerEmployees.some((p) => p.userId === teamUserId) ? teamUserId : ""}
              onChange={(v) => {
                const picked = pickerEmployees.find((p) => p.userId === v);
                setTeamUserId(v);
                setTeamUserDisplayName(picked?.userDisplayName ?? "");
                setLoaded(false);
              }}
              placeholder="ค้นหาจากรายชื่อที่มี..."
              clearLabel="— เลือกจากรายชื่อที่มี —"
              width={280}
            />
          </div>
          <input
            value={teamUserId}
            onChange={(e) => {
              setTeamUserId(e.target.value);
              setLoaded(false);
            }}
            placeholder="หรือพิมพ์ user id เอง (พนักงานใหม่)"
            className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
            style={{ width: 280 }}
          />
        </div>
        <button
          onClick={load}
          disabled={loading || !teamUserId.trim()}
          className="rounded-lg px-4 py-2 border border-gray-200 text-[13px] font-semibold disabled:opacity-50"
        >
          {loading ? "กำลังโหลด..." : "โหลดข้อมูลปัจจุบัน"}
        </button>
      </div>

      {loaded && (
        <>
          {!hadExisting && (
            <p className="text-[11.5px] text-amber mb-3">พนักงานคนนี้ยังไม่เคยมีข้อมูลทีมมาก่อน — กำลังตั้งค่าใหม่</p>
          )}
          <div className="flex gap-3 items-end flex-wrap">
            <div>
              <label className="text-xs font-semibold text-ink block mb-1">ชื่อพนักงาน (แสดงในหน้าหัวหน้างาน)</label>
              <input
                value={teamUserDisplayName}
                onChange={(e) => setTeamUserDisplayName(e.target.value)}
                placeholder="เช่น อรุณ ทรัพย์เจริญ"
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                style={{ width: 200 }}
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-ink block mb-1">Manager ID (หัวหน้างาน)</label>
              <div className="mb-1.5">
                <Combobox
                  items={pickerManagers.map((p) => ({ key: p.managerId, label: p.managerDisplayName ?? p.managerId }))}
                  value={pickerManagers.some((p) => p.managerId === teamManagerId) ? teamManagerId : ""}
                  onChange={(v) => {
                    const picked = pickerManagers.find((p) => p.managerId === v);
                    setTeamManagerId(v);
                    setTeamManagerDisplayName(picked?.managerDisplayName ?? "");
                  }}
                  placeholder="ค้นหาจากรายชื่อที่มี..."
                  clearLabel="— เลือกจากรายชื่อที่มี —"
                  width={280}
                />
              </div>
              <input
                value={teamManagerId}
                onChange={(e) => setTeamManagerId(e.target.value)}
                placeholder="หรือพิมพ์ user id เอง (หัวหน้างานใหม่)"
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                style={{ width: 280 }}
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-ink block mb-1">ตำแหน่ง (ถ้ามี)</label>
              <input
                value={teamPosition}
                onChange={(e) => setTeamPosition(e.target.value)}
                placeholder={hadExisting ? "ยังไม่ได้ตั้งค่า" : "เช่น Presales Engineer"}
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                style={{ width: 200 }}
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-ink block mb-1">Mentor ID (ถ้ามี)</label>
              <div className="mb-1.5">
                <Combobox
                  items={pickerPeople.map((p) => ({ key: p.userId, label: p.userDisplayName ?? p.userId }))}
                  value={pickerPeople.some((p) => p.userId === teamMentorId) ? teamMentorId : ""}
                  onChange={(v) => {
                    const picked = pickerPeople.find((p) => p.userId === v);
                    setTeamMentorId(v);
                    setTeamMentorDisplayName(picked?.userDisplayName ?? "");
                  }}
                  placeholder="ค้นหาจากรายชื่อที่มี..."
                  clearLabel="— เลือกจากรายชื่อที่มี —"
                  width={240}
                />
              </div>
              <input
                value={teamMentorId}
                onChange={(e) => setTeamMentorId(e.target.value)}
                placeholder={hadExisting ? "ยังไม่ได้ตั้งค่า" : "หรือพิมพ์ user id เอง"}
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                style={{ width: 240 }}
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-ink block mb-1">ชื่อ Mentor (แสดงในหน้าพนักงาน)</label>
              <input
                value={teamMentorDisplayName}
                onChange={(e) => setTeamMentorDisplayName(e.target.value)}
                placeholder="เช่น สมชาย ใจดี"
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                style={{ width: 200 }}
              />
            </div>
            <button
              onClick={handleSaveTeamMembership}
              disabled={teamSaving || !teamUserId.trim() || !teamManagerId.trim()}
              className="rounded-lg px-4 py-2 bg-primary text-primary-fg text-[13px] font-semibold disabled:opacity-50"
            >
              {teamSaving ? "กำลังบันทึก..." : "บันทึก"}
            </button>
          </div>
        </>
      )}
      {teamResult && <p className="text-xs text-muted mt-3">{teamResult}</p>}
    </div>
  );
}
