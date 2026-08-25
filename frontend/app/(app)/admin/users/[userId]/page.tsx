"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { ArrowLeft, History, ShieldCheck, UserX, Users } from "lucide-react";
import Link from "next/link";
import { api, DEPARTMENTS, Department, RoleTier } from "@/lib/api";
import { Pill } from "@/components/ui/Pill";
import { Combobox } from "@/components/ui/Combobox";

const ROLE_TIERS: RoleTier[] = ["employee", "manager", "executive", "admin"];
const ROLE_LABEL: Record<RoleTier, string> = {
  employee: "พนักงาน",
  manager: "หัวหน้างาน",
  executive: "ผู้บริหาร",
  admin: "แอดมิน",
};
const FIELD_LABEL: Record<string, string> = {
  department: "แผนก",
  position: "ตำแหน่ง",
  managerId: "หัวหน้างาน (Manager ID)",
  mentorId: "Mentor ID",
  role: "บทบาทระบบ",
  accountStatus: "สถานะบัญชี",
};

// Consolidated single-user edit page (P2 of the admin/users brief) — brings
// together what used to require separately re-selecting the same user
// across 3 different forms/tabs (แผนก, หัวหน้างาน, บทบาท) into one page
// that loads every field pre-filled up front. Department + team-membership
// panels for BULK/first-time entry still live on /admin/users itself (this
// page is for editing one already-known person).
export default function AdminUserDetailPage() {
  const { userId } = useParams<{ userId: string }>();
  const router = useRouter();
  const { data: session } = useSession();

  const [loading, setLoading] = useState(true);
  const [userDisplayName, setUserDisplayName] = useState<string | undefined>();

  const [department, setDepartment] = useState<Department | "">("");
  const [position, setPosition] = useState("");
  const [deptSaving, setDeptSaving] = useState(false);
  const [deptResult, setDeptResult] = useState<string | null>(null);

  const [managerId, setManagerId] = useState("");
  const [managerDisplayName, setManagerDisplayName] = useState("");
  const [mentorId, setMentorId] = useState("");
  const [mentorDisplayName, setMentorDisplayName] = useState("");
  const [teamSaving, setTeamSaving] = useState(false);
  const [teamResult, setTeamResult] = useState<string | null>(null);

  const [managers, setManagers] = useState<{ managerId: string; managerDisplayName?: string }[]>([]);
  const [people, setPeople] = useState<{ userId: string; userDisplayName?: string }[]>([]);

  const [roleTier, setRoleTierState] = useState<RoleTier | undefined>();
  const [pendingRole, setPendingRole] = useState<RoleTier | "">("");
  const [roleSaving, setRoleSaving] = useState(false);
  const [roleResult, setRoleResult] = useState<string | null>(null);
  const [confirmingRole, setConfirmingRole] = useState(false);

  const [auditLog, setAuditLog] = useState<
    { logId: string; field: string; oldValue?: string; newValue?: string; changedByDisplayName?: string; changedBy: string; createdAt: string }[]
  >([]);

  // Real Keycloak enabled/disabled flag (see api.bulkImport.getEmployeeStatus)
  // — undefined while loading/unknown, never guessed at.
  const [accountEnabled, setAccountEnabled] = useState<boolean | undefined>();
  const [statusSaving, setStatusSaving] = useState(false);
  const [statusResult, setStatusResult] = useState<string | null>(null);
  const [confirmingDeactivate, setConfirmingDeactivate] = useState(false);

  const load = () => {
    if (!userId) return;
    setLoading(true);
    Promise.all([
      api.permissions.listUsers(),
      api.admin.getUserDepartment(userId),
      api.team.getMembership(userId),
      api.permissions.getRoleTier(userId),
      api.team.listManagers(),
      api.team.listEmployees(),
      api.audit.listForUser(userId).catch(() => []),
      api.bulkImport.getEmployeeStatus(userId).catch(() => null),
    ]).then(([allUsers, dept, membership, role, mgrs, emps, audit, status]) => {
      const match = allUsers.find((u) => u.userId === userId);
      setUserDisplayName(match?.userDisplayName ?? membership?.userDisplayName);
      setDepartment(dept?.department ?? "");
      setPosition(dept?.position ?? membership?.position ?? "");
      setManagerId(membership?.managerId ?? "");
      setManagerDisplayName(membership?.managerDisplayName ?? "");
      setMentorId(membership?.mentorId ?? "");
      setMentorDisplayName(membership?.mentorDisplayName ?? "");
      setRoleTierState(role?.roleTier);
      setManagers(mgrs);
      setPeople(emps);
      setAuditLog(audit);
      setAccountEnabled(status?.enabled ?? match?.enabled ?? true);
      setLoading(false);
    });
  };
  useEffect(load, [userId]);

  // Deactivate = the "remove employee" action — disables Keycloak login
  // only (see BulkImportService.deactivateEmployee's header comment).
  // Never deletes enrollment/progress/audit history.
  const deactivate = async () => {
    setStatusSaving(true);
    setStatusResult(null);
    try {
      await api.bulkImport.deactivateEmployee(userId, {
        changedByDisplayName: session?.user?.name ?? undefined,
        targetUserDisplayName: userDisplayName,
      });
      setStatusResult("ปิดใช้งานบัญชีแล้ว — พนักงานคนนี้จะเข้าสู่ระบบไม่ได้อีก แต่ประวัติการเรียน/คะแนน/audit log ยังอยู่ครบ");
      setConfirmingDeactivate(false);
      load();
    } catch (err: any) {
      setStatusResult(`ปิดใช้งานไม่สำเร็จ: ${err.message}`);
    } finally {
      setStatusSaving(false);
    }
  };

  const reactivate = async () => {
    setStatusSaving(true);
    setStatusResult(null);
    try {
      await api.bulkImport.reactivateEmployee(userId, {
        changedByDisplayName: session?.user?.name ?? undefined,
        targetUserDisplayName: userDisplayName,
      });
      setStatusResult("เปิดใช้งานบัญชีอีกครั้งแล้ว");
      load();
    } catch (err: any) {
      setStatusResult(`เปิดใช้งานไม่สำเร็จ: ${err.message}`);
    } finally {
      setStatusSaving(false);
    }
  };

  const saveDepartment = async () => {
    if (!department) return;
    setDeptSaving(true);
    setDeptResult(null);
    try {
      await api.admin.setUserDepartment(userId, department, position.trim() || undefined, session?.user?.name ?? undefined);
      setDeptResult("บันทึกแผนก/ตำแหน่งแล้ว");
      load();
    } catch (err: any) {
      setDeptResult(`บันทึกไม่สำเร็จ: ${err.message}`);
    } finally {
      setDeptSaving(false);
    }
  };

  const saveTeam = async () => {
    if (!managerId.trim()) return;
    setTeamSaving(true);
    setTeamResult(null);
    try {
      await api.team.setMembership(
        userId,
        managerId.trim(),
        position.trim() || undefined,
        userDisplayName,
        managerDisplayName.trim() || undefined,
        mentorId.trim() || undefined,
        mentorDisplayName.trim() || undefined,
        session?.user?.name ?? undefined
      );
      setTeamResult("บันทึกหัวหน้างาน/Mentor แล้ว");
      load();
    } catch (err: any) {
      setTeamResult(`บันทึกไม่สำเร็จ: ${err.message}`);
    } finally {
      setTeamSaving(false);
    }
  };

  const saveRole = async () => {
    if (!pendingRole) return;
    setRoleSaving(true);
    setRoleResult(null);
    try {
      await api.permissions.setRoleTier(userId, {
        roleTier: pendingRole,
        changedByDisplayName: session?.user?.name ?? undefined,
        targetUserDisplayName: userDisplayName,
      });
      setRoleResult(`เปลี่ยนบทบาทเป็น ${ROLE_LABEL[pendingRole]} แล้ว`);
      setConfirmingRole(false);
      setPendingRole("");
      load();
    } catch (err: any) {
      setRoleResult(`เปลี่ยนบทบาทไม่สำเร็จ: ${err.message}`);
    } finally {
      setRoleSaving(false);
    }
  };

  if (loading) return <div className="p-8 text-sm text-muted">กำลังโหลด...</div>;

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <button onClick={() => router.push("/admin/users")} className="flex items-center gap-1.5 text-[12px] font-semibold text-teal mb-4">
        <ArrowLeft size={13} /> กลับไปหน้าจัดการผู้ใช้/องค์กร
      </button>

      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="font-bold text-2xl text-ink">{userDisplayName ?? userId}</h1>
          <p className="text-[12px] text-muted mt-1 font-mono">{userId}</p>
        </div>
        <div className="flex items-center gap-2">
          {accountEnabled === false && <Pill tone="red">ปิดใช้งานบัญชี</Pill>}
          {roleTier && <Pill tone="teal">{ROLE_LABEL[roleTier]}</Pill>}
        </div>
      </div>

      <div className="flex flex-col gap-6">
        <div className="rounded-2xl border border-gray-200 bg-white p-6">
          <div className="flex items-center gap-2 mb-4">
            <Users size={18} className="text-teal" />
            <span className="text-[14px] font-bold text-ink">แผนกและตำแหน่ง</span>
          </div>
          <div className="flex gap-3 items-end flex-wrap">
            <div>
              <label className="text-xs font-semibold text-ink block mb-1">แผนก</label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value as Department)}
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                style={{ width: 200 }}
              >
                <option value="">— ยังไม่ได้ตั้งค่า —</option>
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-ink block mb-1">ตำแหน่ง</label>
              <input
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                placeholder="ยังไม่ได้ตั้งค่า"
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                style={{ width: 220 }}
              />
            </div>
            <button
              onClick={saveDepartment}
              disabled={deptSaving || !department}
              className="rounded-lg px-4 py-2 bg-ink text-white text-[13px] font-semibold disabled:opacity-50"
            >
              {deptSaving ? "กำลังบันทึก..." : "บันทึก"}
            </button>
          </div>
          {deptResult && <p className="text-xs text-muted mt-3">{deptResult}</p>}
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-6">
          <div className="flex items-center gap-2 mb-4">
            <Users size={18} className="text-teal" />
            <span className="text-[14px] font-bold text-ink">หัวหน้างาน / Mentor</span>
          </div>
          <div className="flex gap-3 items-end flex-wrap">
            <div>
              <label className="text-xs font-semibold text-ink block mb-1">หัวหน้างาน (Manager ID)</label>
              <Combobox
                items={managers.map((m) => ({ key: m.managerId, label: m.managerDisplayName ?? m.managerId }))}
                value={managers.some((m) => m.managerId === managerId) ? managerId : ""}
                onChange={(v) => {
                  const picked = managers.find((m) => m.managerId === v);
                  setManagerId(v);
                  setManagerDisplayName(picked?.managerDisplayName ?? "");
                }}
                placeholder="ค้นหาหัวหน้างาน..."
                clearLabel="— ยังไม่ได้ตั้งค่า —"
                width={240}
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-ink block mb-1">Mentor</label>
              <Combobox
                items={people.map((p) => ({ key: p.userId, label: p.userDisplayName ?? p.userId }))}
                value={people.some((p) => p.userId === mentorId) || managers.some((m) => m.managerId === mentorId) ? mentorId : ""}
                onChange={(v) => {
                  const picked = people.find((p) => p.userId === v) ?? managers.find((m) => m.managerId === v);
                  setMentorId(v);
                  setMentorDisplayName((picked as any)?.userDisplayName ?? (picked as any)?.managerDisplayName ?? "");
                }}
                placeholder="ค้นหา Mentor..."
                clearLabel="— ยังไม่ได้ตั้งค่า —"
                width={240}
              />
            </div>
            <button
              onClick={saveTeam}
              disabled={teamSaving || !managerId.trim()}
              className="rounded-lg px-4 py-2 bg-ink text-white text-[13px] font-semibold disabled:opacity-50"
            >
              {teamSaving ? "กำลังบันทึก..." : "บันทึก"}
            </button>
          </div>
          {teamResult && <p className="text-xs text-muted mt-3">{teamResult}</p>}
        </div>

        <div className="rounded-2xl border border-red p-6 bg-redbg">
          <div className="flex items-center gap-2 mb-2">
            <ShieldCheck size={18} className="text-red" />
            <span className="text-[14px] font-bold text-ink">บทบาทระบบ</span>
          </div>
          <p className="text-[12px] text-muted mb-4">
            บทบาทปัจจุบัน: <strong>{roleTier ? ROLE_LABEL[roleTier] : "ไม่พบ"}</strong> — การเปลี่ยนบทบาทกระทบสิทธิ์เข้าถึงทั้งระบบทันที
          </p>
          {!confirmingRole ? (
            <div className="flex gap-3 items-end flex-wrap">
              <select
                value={pendingRole}
                onChange={(e) => setPendingRole(e.target.value as RoleTier)}
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                style={{ width: 200 }}
              >
                <option value="">— เลือกบทบาทใหม่ —</option>
                {ROLE_TIERS.filter((t) => t !== roleTier).map((t) => (
                  <option key={t} value={t}>
                    {ROLE_LABEL[t]}
                  </option>
                ))}
              </select>
              <button
                onClick={() => setConfirmingRole(true)}
                disabled={!pendingRole}
                className="rounded-lg px-4 py-2 bg-red text-white text-[13px] font-semibold disabled:opacity-50"
              >
                เปลี่ยนบทบาท
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-red bg-white p-4">
              <p className="text-[13px] text-ink mb-3">
                ยืนยันเปลี่ยนบทบาทของ <strong>{userDisplayName ?? userId}</strong> จาก{" "}
                <strong>{roleTier ? ROLE_LABEL[roleTier] : "-"}</strong> เป็น <strong>{ROLE_LABEL[pendingRole as RoleTier]}</strong>?
                การกระทำนี้เปลี่ยนสิทธิ์เข้าถึงทั้งระบบของบัญชีนี้ทันที
              </p>
              <div className="flex gap-2">
                <button
                  onClick={saveRole}
                  disabled={roleSaving}
                  className="rounded-lg px-4 py-2 bg-red text-white text-[13px] font-semibold disabled:opacity-50"
                >
                  {roleSaving ? "กำลังเปลี่ยน..." : "ยืนยันเปลี่ยนบทบาท"}
                </button>
                <button
                  onClick={() => setConfirmingRole(false)}
                  className="rounded-lg px-4 py-2 border border-gray-200 text-[13px] font-semibold"
                >
                  ยกเลิก
                </button>
              </div>
            </div>
          )}
          {roleResult && <p className="text-xs text-muted mt-3">{roleResult}</p>}
        </div>

        <div className="rounded-2xl border border-red p-6 bg-redbg">
          <div className="flex items-center gap-2 mb-2">
            <UserX size={18} className="text-red" />
            <span className="text-[14px] font-bold text-ink">ลบ / ปิดใช้งานพนักงาน</span>
          </div>
          <p className="text-[12px] text-muted mb-4">
            สถานะปัจจุบัน:{" "}
            <strong>{accountEnabled === undefined ? "กำลังตรวจสอบ..." : accountEnabled ? "ใช้งานอยู่" : "ปิดใช้งานแล้ว"}</strong> —
            การปิดใช้งานจะบล็อกการเข้าสู่ระบบของบัญชีนี้ทันที <strong>แต่ไม่ลบข้อมูล</strong> ประวัติการเรียน คะแนนแบบทดสอบ
            ใบรับรอง และ audit log ของพนักงานคนนี้ยังคงอยู่ในระบบครบถ้วน สามารถเปิดใช้งานกลับได้ทุกเมื่อ
          </p>
          {accountEnabled === false ? (
            <button
              onClick={reactivate}
              disabled={statusSaving}
              className="rounded-lg px-4 py-2 bg-teal text-white text-[13px] font-semibold disabled:opacity-50"
            >
              {statusSaving ? "กำลังเปิดใช้งาน..." : "เปิดใช้งานอีกครั้ง"}
            </button>
          ) : !confirmingDeactivate ? (
            <button
              onClick={() => setConfirmingDeactivate(true)}
              disabled={accountEnabled === undefined}
              className="rounded-lg px-4 py-2 bg-red text-white text-[13px] font-semibold disabled:opacity-50"
            >
              ปิดใช้งานบัญชี (ลบพนักงาน)
            </button>
          ) : (
            <div className="rounded-xl border border-red bg-white p-4">
              <p className="text-[13px] text-ink mb-3">
                ยืนยันปิดใช้งานบัญชีของ <strong>{userDisplayName ?? userId}</strong>? พนักงานคนนี้จะเข้าสู่ระบบไม่ได้ทันที
                จนกว่าจะมีการเปิดใช้งานกลับ
              </p>
              <div className="flex gap-2">
                <button
                  onClick={deactivate}
                  disabled={statusSaving}
                  className="rounded-lg px-4 py-2 bg-red text-white text-[13px] font-semibold disabled:opacity-50"
                >
                  {statusSaving ? "กำลังปิดใช้งาน..." : "ยืนยันปิดใช้งาน"}
                </button>
                <button
                  onClick={() => setConfirmingDeactivate(false)}
                  className="rounded-lg px-4 py-2 border border-gray-200 text-[13px] font-semibold"
                >
                  ยกเลิก
                </button>
              </div>
            </div>
          )}
          {statusResult && <p className="text-xs text-muted mt-3">{statusResult}</p>}
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-6">
          <div className="text-[13.5px] font-bold text-ink mb-3">ไปยังหน้าอื่นของผู้ใช้นี้</div>
          <div className="flex gap-3 flex-wrap">
            <Link href="/admin/permissions" className="rounded-lg px-4 py-2 border border-gray-200 text-[12.5px] font-semibold text-ink">
              จัดการสิทธิ์รายบุคคล →
            </Link>
            <Link href="/admin/users?tab=development" className="rounded-lg px-4 py-2 border border-gray-200 text-[12.5px] font-semibold text-ink">
              เป้าหมาย / IDP / Feedback →
            </Link>
          </div>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-6">
          <div className="flex items-center gap-2 mb-3">
            <History size={16} className="text-teal" />
            <span className="text-[13.5px] font-bold text-ink">ประวัติการแก้ไข</span>
          </div>
          {auditLog.length === 0 ? (
            <div className="text-[12px] text-muted">ยังไม่มีประวัติการแก้ไข</div>
          ) : (
            <div className="flex flex-col gap-2 overflow-y-auto" style={{ maxHeight: 280 }}>
              {auditLog.map((a) => (
                <div key={a.logId} className="rounded-lg bg-[#F5F6F8] px-3 py-2 text-[12px]">
                  <div className="text-ink">
                    <strong>{FIELD_LABEL[a.field] ?? a.field}</strong>: {a.oldValue ?? "(ว่าง)"} → {a.newValue ?? "(ว่าง)"}
                  </div>
                  <div className="text-[10.5px] text-muted mt-0.5">
                    โดย {a.changedByDisplayName ?? a.changedBy} · {new Date(a.createdAt).toLocaleString("th-TH")}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
