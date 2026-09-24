"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Award, ArrowLeft, ClipboardCheck, Download, History, ShieldCheck, UserPlus, UserX, Users } from "lucide-react";
import Link from "next/link";
import { api, CertificateApproval, DEPARTMENTS, Department, QuizResultRow, RoleTier } from "@/lib/api";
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

  // Atomic "แต่งตั้งเป็นหัวหน้างาน" workflow (see api.team.appointManager) —
  // deliberately separate state from the plain หัวหน้างาน/Mentor form above
  // and the บทบาทระบบ box below: this one action sets the Keycloak role
  // tier AND creates >=1 TeamMembership row in a single atomic backend
  // call, so an admin can't repeat the "role set but nobody actually
  // reports to them" bug this feature exists to fix.
  const [deptByUser, setDeptByUser] = useState<Map<string, Department>>(new Map());
  const [sameDeptOnly, setSameDeptOnly] = useState(true);
  const [reportSearch, setReportSearch] = useState("");
  const [selectedReportIds, setSelectedReportIds] = useState<string[]>([]);
  const [confirmingAppoint, setConfirmingAppoint] = useState(false);
  const [appointSaving, setAppointSaving] = useState(false);
  const [appointResult, setAppointResult] = useState<string | null>(null);

  const [managers, setManagers] = useState<{ managerId: string; managerDisplayName?: string }[]>([]);
  const [people, setPeople] = useState<{ userId: string; userDisplayName?: string }[]>([]);

  const [roleTier, setRoleTierState] = useState<RoleTier | undefined>();
  const [pendingRole, setPendingRole] = useState<RoleTier | "">("");
  const [roleSaving, setRoleSaving] = useState(false);
  const [roleResult, setRoleResult] = useState<string | null>(null);
  const [confirmingRole, setConfirmingRole] = useState(false);
  // Role tier this user held before any admin ever changed it via this app
  // (org_audit_logs' oldest "role" row — see PermissionsService.
  // getOriginalRoleTier) — undefined means role has never been changed
  // here, so there's nothing to restore.
  const [originalRoleTier, setOriginalRoleTier] = useState<RoleTier | undefined>();
  const [restoringRole, setRestoringRole] = useState(false);
  const [confirmingRestoreRole, setConfirmingRestoreRole] = useState(false);

  const [auditLog, setAuditLog] = useState<
    { logId: string; field: string; oldValue?: string; newValue?: string; changedByDisplayName?: string; changedBy: string; createdAt: string }[]
  >([]);

  // Real Keycloak enabled/disabled flag (see api.bulkImport.getEmployeeStatus)
  // — undefined while loading/unknown, never guessed at.
  const [accountEnabled, setAccountEnabled] = useState<boolean | undefined>();
  const [deletionStatus, setDeletionStatus] = useState<"pending" | "processing" | undefined>();
  const [deletionScheduledFor, setDeletionScheduledFor] = useState<string | undefined>();
  const [statusSaving, setStatusSaving] = useState(false);
  const [statusResult, setStatusResult] = useState<string | null>(null);
  const [confirmingDeactivate, setConfirmingDeactivate] = useState(false);

  // Confirmed engineering decision (2026-08-26): certificate issuance is
  // admin-approval-gated now — this employee's courses that are passed/
  // completed but still waiting for an admin to approve real issuance (see
  // backend/src/certificates/certificate-approval.entity.ts).
  const [pendingApprovals, setPendingApprovals] = useState<CertificateApproval[]>([]);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [approvalResult, setApprovalResult] = useState<string | null>(null);

  // "ผลการสอบ" — one row per course this employee has ANY quiz attempt in
  // (see api.quizAttempts.results / backend QuizService.getResultsForUser),
  // same section/card pattern as "ใบประกาศนียบัตรรออนุมัติ" above.
  const [quizResults, setQuizResults] = useState<QuizResultRow[]>([]);
  const [quizResultsError, setQuizResultsError] = useState<string | null>(null);
  const [downloadingResultsPdf, setDownloadingResultsPdf] = useState(false);
  const [resultsPdfError, setResultsPdfError] = useState<string | null>(null);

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
      api.certificates.pendingApprovalsForUser(userId).catch(() => []),
      api.permissions.getOriginalRoleTier(userId).catch(() => ({ originalRoleTier: undefined })),
      api.admin.listAllUserDepartments().catch(() => []),
      api.quizAttempts.results(userId).catch(() => null),
    ]).then(([allUsers, dept, membership, role, mgrs, emps, audit, status, pending, original, allDepts, quizResultRows]) => {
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
      setDeletionStatus(status?.deletionStatus);
      setDeletionScheduledFor(status?.deletionScheduledFor);
      setPendingApprovals(pending);
      setQuizResults(quizResultRows ?? []);
      setQuizResultsError(quizResultRows === null ? "ไม่สามารถโหลดผลการสอบได้ กรุณาลองใหม่" : null);
      setOriginalRoleTier(original?.originalRoleTier);
      // Powers the "แสดงเฉพาะพนักงานแผนกเดียวกัน" default filter on the
      // "แต่งตั้งเป็นหัวหน้างาน" report picker below — a sensible default,
      // not an enforced restriction (admin can untick it to pick anyone).
      setDeptByUser(new Map(allDepts.map((d) => [d.userId, d.department])));
      setSelectedReportIds([]);
      setLoading(false);
    });
  };
  useEffect(load, [userId]);

  const approveCertificate = async (approvalId: string) => {
    setApprovingId(approvalId);
    setApprovalResult(null);
    try {
      await api.certificates.approve(approvalId);
      setApprovalResult("อนุมัติใบประกาศนียบัตรแล้ว");
      load();
    } catch (err: any) {
      setApprovalResult(`อนุมัติไม่สำเร็จ: ${err.message}`);
    } finally {
      setApprovingId(null);
    }
  };

  // Fetches the same "ผลการสอบ" rows below as a PDF and opens it — same
  // authenticated-blob pattern as CertificatesPage.openPdf (a plain <a
  // href> can't attach the Bearer token every backend route requires).
  const downloadResultsPdf = async () => {
    setResultsPdfError(null);
    setDownloadingResultsPdf(true);
    try {
      const blob = await api.quizAttempts.downloadResultsPdf(userId);
      const blobUrl = URL.createObjectURL(blob);
      window.open(blobUrl, "_blank");
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    } catch (err: any) {
      setResultsPdfError(err.message);
    } finally {
      setDownloadingResultsPdf(false);
    }
  };

  const scheduleDeletion = async () => {
    setStatusSaving(true);
    setStatusResult(null);
    try {
      const deletion = await api.bulkImport.scheduleDeletion(userId, {
        changedByDisplayName: session?.user?.name ?? undefined,
        targetUserDisplayName: userDisplayName,
      });
      setStatusResult(`ตั้งเวลาลบบัญชีแล้ว บัญชีถูกปิดทันทีและจะหายจากรายชื่อวันที่ ${new Date(deletion.scheduledFor).toLocaleString("th-TH")}`);
      setConfirmingDeactivate(false);
      load();
    } catch (err: any) {
      setStatusResult(`ตั้งเวลาลบไม่สำเร็จ: ${err.message}`);
    } finally {
      setStatusSaving(false);
    }
  };

  const cancelDeletion = async () => {
    setStatusSaving(true);
    setStatusResult(null);
    try {
      await api.bulkImport.cancelDeletion(userId, {
        changedByDisplayName: session?.user?.name ?? undefined,
        targetUserDisplayName: userDisplayName,
      });
      setStatusResult("ยกเลิกการลบบัญชีแล้ว");
      load();
    } catch (err: any) {
      setStatusResult(`ยกเลิกการลบไม่สำเร็จ: ${err.message}`);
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

  const toggleReportSelection = (candidateId: string) => {
    setSelectedReportIds((prev) =>
      prev.includes(candidateId) ? prev.filter((id) => id !== candidateId) : [...prev, candidateId]
    );
  };

  // Atomic "แต่งตั้งเป็นหัวหน้างาน" submit — see TeamService.
  // appointManagerWithReports's header comment for exactly what this fixes.
  // One call, one result: either both the Keycloak role tier and every
  // selected report's TeamMembership row are set, or the error explains
  // which half went through.
  const appointAsManager = async () => {
    if (selectedReportIds.length === 0) return;
    setAppointSaving(true);
    setAppointResult(null);
    try {
      const res = await api.team.appointManager(userId, {
        reportUserIds: selectedReportIds,
        managerDisplayName: userDisplayName,
        changedByDisplayName: session?.user?.name ?? undefined,
      });
      setAppointResult(`แต่งตั้งเป็นหัวหน้างานสำเร็จ พร้อมลูกทีม ${res.reports.length} คน`);
      setConfirmingAppoint(false);
      setSelectedReportIds([]);
      load();
    } catch (err: any) {
      setAppointResult(`แต่งตั้งไม่สำเร็จ: ${err.message}`);
    } finally {
      setAppointSaving(false);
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

  // "คืนค่าบทบาทเดิม" — reverts back to originalRoleTier (org_audit_logs'
  // oldest "role" row, see api.permissions.getOriginalRoleTier) through the
  // exact same setRoleTier mutation as a normal role change above, so the
  // revert itself is a real Keycloak role-mapping write that gets
  // audit-logged too, not a separate/weaker code path.
  const restoreOriginalRole = async () => {
    if (!originalRoleTier) return;
    setRestoringRole(true);
    setRoleResult(null);
    try {
      await api.permissions.setRoleTier(userId, {
        roleTier: originalRoleTier,
        changedByDisplayName: session?.user?.name ?? undefined,
        targetUserDisplayName: userDisplayName,
      });
      setRoleResult(`คืนค่าบทบาทเดิมเป็น ${ROLE_LABEL[originalRoleTier]} แล้ว`);
      setConfirmingRestoreRole(false);
      load();
    } catch (err: any) {
      setRoleResult(`คืนค่าบทบาทเดิมไม่สำเร็จ: ${err.message}`);
    } finally {
      setRestoringRole(false);
    }
  };

  if (loading) return <div className="p-8 text-sm text-muted">กำลังโหลด...</div>;

  // Candidates for the "แต่งตั้งเป็นหัวหน้างาน" report picker — real
  // employees only (api.team.listEmployees, the same real-Keycloak-role
  // source every other admin employee picker on this page already uses),
  // never the target user themselves, defaulting to their own department
  // (a sensible default, not an enforced restriction — untick to see
  // everyone).
  const reportCandidates = people
    .filter((p) => p.userId !== userId)
    .filter((p) => !sameDeptOnly || !department || deptByUser.get(p.userId) === department)
    .filter((p) => {
      const q = reportSearch.trim().toLowerCase();
      return !q || (p.userDisplayName ?? p.userId).toLowerCase().includes(q);
    });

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
          <p className="text-[11px] text-muted mt-3">
            หมายเหตุ: ช่อง &quot;ตำแหน่ง&quot; นี้เป็นแค่ป้ายชื่อตำแหน่งงาน (cosmetic label) สำหรับแสดงผลเท่านั้น —
            พิมพ์คำว่า &quot;หัวหน้างาน&quot; ที่นี่ <strong>ไม่ทำให้คนนี้กลายเป็นหัวหน้างานจริงในระบบ</strong> และจะไม่ปรากฏในรายชื่อ
            &quot;หัวหน้างาน&quot; ที่ใดเลย ถ้าต้องการแต่งตั้งเป็นหัวหน้างานจริง ให้ใช้ปุ่ม
            &quot;แต่งตั้งเป็นหัวหน้างาน&quot; ด้านล่าง
          </p>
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

        {/* Atomic "แต่งตั้งเป็นหัวหน้างาน" workflow — deliberately styled
            distinct from the plain white "หัวหน้างาน / Mentor" card above
            (this sets the real Keycloak role, that card only sets a
            reporting-line label) and from the red "บทบาทระบบ" box below
            (this always assigns >=1 direct report alongside the role change,
            that box changes the role alone). See TeamService.
            appointManagerWithReports for the data-model gap this fixes. */}
        <div className="rounded-2xl border-2 border-teal bg-tealbg p-6">
          <div className="flex items-center gap-2 mb-2">
            <UserPlus size={18} className="text-teal" />
            <span className="text-[14px] font-bold text-ink">แต่งตั้งเป็นหัวหน้างาน (Appoint as Manager)</span>
          </div>
          <p className="text-[12px] text-ink/80 mb-4">
            การกระทำเดียวที่ตั้งบทบาท &quot;หัวหน้างาน&quot; ใน Keycloak <strong>และ</strong> กำหนดลูกทีมอย่างน้อย 1 คนให้พร้อมกันทันที
            — ถ้าแต่งตั้งโดยไม่มีลูกทีมแม้แต่คนเดียว คนนี้จะไม่ปรากฏในรายชื่อ &quot;หัวหน้างาน&quot; ที่ใดในระบบเลย (บั๊กเดิมที่ฟีเจอร์นี้แก้)
            {roleTier === "manager" && <> ผู้ใช้นี้มีบทบาทหัวหน้างานอยู่แล้ว — ใช้ฟอร์มนี้เพื่อเพิ่มลูกทีมเพิ่มเติมได้</>}
          </p>

          <div className="flex items-center gap-3 mb-3 flex-wrap">
            <label className="flex items-center gap-1.5 text-[12px] text-ink cursor-pointer">
              <input type="checkbox" checked={sameDeptOnly} onChange={(e) => setSameDeptOnly(e.target.checked)} />
              แสดงเฉพาะพนักงานแผนกเดียวกัน{department ? ` (${department})` : ""}
            </label>
            <input
              value={reportSearch}
              onChange={(e) => setReportSearch(e.target.value)}
              placeholder="ค้นหาพนักงาน..."
              className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px]"
              style={{ width: 200 }}
            />
          </div>

          <div className="rounded-lg border border-gray-200 bg-white overflow-y-auto mb-3" style={{ maxHeight: 220 }}>
            {reportCandidates.length === 0 ? (
              <div className="px-3 py-3 text-[12px] text-muted text-center">
                {sameDeptOnly && department ? "ไม่พบพนักงานในแผนกเดียวกัน — ลองยกเลิกตัวกรองแผนก" : "ไม่พบพนักงาน"}
              </div>
            ) : (
              reportCandidates.map((p) => (
                <label
                  key={p.userId}
                  className="flex items-center gap-2 px-3 py-2 text-[12.5px] text-ink border-b border-gray-100 last:border-0 cursor-pointer hover:bg-tealbg"
                >
                  <input
                    type="checkbox"
                    checked={selectedReportIds.includes(p.userId)}
                    onChange={() => toggleReportSelection(p.userId)}
                  />
                  {p.userDisplayName ?? p.userId}
                </label>
              ))
            )}
          </div>

          {!confirmingAppoint ? (
            <button
              onClick={() => setConfirmingAppoint(true)}
              disabled={selectedReportIds.length === 0}
              className="rounded-lg px-4 py-2 bg-teal text-white text-[13px] font-semibold disabled:opacity-50"
            >
              แต่งตั้งเป็นหัวหน้างาน ({selectedReportIds.length} คนที่เลือก)
            </button>
          ) : (
            <div className="rounded-xl border border-teal bg-white p-4">
              <p className="text-[13px] text-ink mb-3">
                ยืนยันแต่งตั้ง <strong>{userDisplayName ?? userId}</strong> เป็นหัวหน้างาน พร้อมลูกทีม{" "}
                <strong>{selectedReportIds.length} คน</strong>? การกระทำนี้เปลี่ยนบทบาทระบบใน Keycloak และผูกลูกทีมทันที
              </p>
              <div className="flex gap-2">
                <button
                  onClick={appointAsManager}
                  disabled={appointSaving}
                  className="rounded-lg px-4 py-2 bg-teal text-white text-[13px] font-semibold disabled:opacity-50"
                >
                  {appointSaving ? "กำลังแต่งตั้ง..." : "ยืนยันแต่งตั้ง"}
                </button>
                <button
                  onClick={() => setConfirmingAppoint(false)}
                  className="rounded-lg px-4 py-2 border border-gray-200 text-[13px] font-semibold"
                >
                  ยกเลิก
                </button>
              </div>
            </div>
          )}
          {appointResult && <p className="text-xs text-muted mt-3">{appointResult}</p>}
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
                onClick={() => {
                  setConfirmingRole(true);
                  setConfirmingRestoreRole(false);
                }}
                disabled={!pendingRole}
                className="rounded-lg px-4 py-2 bg-red text-white text-[13px] font-semibold disabled:opacity-50"
              >
                เปลี่ยนบทบาท
              </button>
              {/* Only shown when org_audit_logs actually has a "role" change
                  recorded for this user AND that original value differs from
                  the current one — nothing to restore otherwise (see
                  PermissionsService.getOriginalRoleTier). Mutually exclusive
                  with the normal "เปลี่ยนบทบาท" confirm above (each open
                  closes the other) so the two confirm boxes can never both
                  be on screen at once. */}
              {originalRoleTier && originalRoleTier !== roleTier && !confirmingRestoreRole && (
                <button
                  onClick={() => {
                    setConfirmingRestoreRole(true);
                    setConfirmingRole(false);
                  }}
                  className="rounded-lg px-4 py-2 border border-teal text-teal text-[13px] font-semibold"
                >
                  คืนค่าบทบาทเดิม: {ROLE_LABEL[originalRoleTier]}
                </button>
              )}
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
          {confirmingRestoreRole && originalRoleTier && !confirmingRole && (
            <div className="rounded-xl border border-teal bg-white p-4 mt-3">
              <p className="text-[13px] text-ink mb-3">
                คืนค่าบทบาทของ <strong>{userDisplayName ?? userId}</strong> กลับเป็นค่าเดิมก่อนถูกแก้ไขครั้งแรก — จาก{" "}
                <strong>{roleTier ? ROLE_LABEL[roleTier] : "-"}</strong> เป็น <strong>{ROLE_LABEL[originalRoleTier]}</strong>?
                การกระทำนี้เปลี่ยนสิทธิ์เข้าถึงทั้งระบบของบัญชีนี้ทันที เหมือนการเปลี่ยนบทบาทปกติ
              </p>
              <div className="flex gap-2">
                <button
                  onClick={restoreOriginalRole}
                  disabled={restoringRole}
                  className="rounded-lg px-4 py-2 bg-teal text-white text-[13px] font-semibold disabled:opacity-50"
                >
                  {restoringRole ? "กำลังคืนค่า..." : "ยืนยันคืนค่าบทบาทเดิม"}
                </button>
                <button
                  onClick={() => setConfirmingRestoreRole(false)}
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
            <span className="text-[14px] font-bold text-ink">ลบผู้ใช้แบบรอ 15 วัน</span>
          </div>
          <p className="text-[12px] text-muted mb-4">
            สถานะปัจจุบัน:{" "}
            <strong>
              {deletionStatus
                ? deletionStatus === "processing"
                  ? "กำลังลบ"
                  : "รอลบ"
                : accountEnabled === undefined
                  ? "กำลังตรวจสอบ..."
                  : accountEnabled
                    ? "ใช้งานอยู่"
                    : "ปิดใช้งานแล้ว"}
            </strong>
            {deletionStatus && deletionScheduledFor && (
              <> — กำหนดลบวันที่ <strong>{new Date(deletionScheduledFor).toLocaleString("th-TH")}</strong></>
            )}
            {!deletionStatus && (
              <> — เมื่อยืนยัน บัญชีจะถูกปิดและยกเลิก session ทันที จากนั้นลบออกจาก Keycloak เมื่อครบ 15 วัน</>
            )}
            <br />ประวัติการเรียน คะแนน ใบรับรอง และ audit log จะยังคงอยู่เพื่อการตรวจสอบและข้อกำหนดการเก็บรักษาข้อมูล
          </p>
          {deletionStatus ? (
            <button
              onClick={cancelDeletion}
              disabled={statusSaving || deletionStatus === "processing"}
              className="rounded-lg px-4 py-2 bg-amber text-white text-[13px] font-semibold disabled:opacity-50"
            >
              {deletionStatus === "processing"
                ? "กำลังดำเนินการลบ"
                : statusSaving
                  ? "กำลังยกเลิก..."
                  : "ยกเลิกการลบ"}
            </button>
          ) : accountEnabled === false ? (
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
              ลบผู้ใช้
            </button>
          ) : (
            <div className="rounded-xl border border-red bg-white p-4">
              <p className="text-[13px] text-ink mb-3">
                ยืนยันลบผู้ใช้ <strong>{userDisplayName ?? userId}</strong>? บัญชีจะเข้าสู่ระบบไม่ได้ทันทีและจะแสดงสถานะ
                <strong> รอลบ</strong> เป็นเวลา 15 วัน ระหว่างนี้ผู้ดูแลระบบสามารถยกเลิกได้
              </p>
              <div className="flex gap-2">
                <button
                  onClick={scheduleDeletion}
                  disabled={statusSaving}
                  className="rounded-lg px-4 py-2 bg-red text-white text-[13px] font-semibold disabled:opacity-50"
                >
                  {statusSaving ? "กำลังตั้งเวลาลบ..." : "ยืนยันลบใน 15 วัน"}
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
          <div className="flex items-center gap-2 mb-2">
            <Award size={18} className="text-teal" />
            <span className="text-[14px] font-bold text-ink">ใบประกาศนียบัตรรออนุมัติ</span>
          </div>
          <p className="text-[12px] text-muted mb-4">
            พนักงานคนนี้ผ่าน/เรียนจบรายวิชาต่อไปนี้แล้ว แต่ยังไม่ได้รับใบประกาศนียบัตรจริง — ต้องให้แอดมินอนุมัติก่อนจึงจะออกใบประกาศนียบัตรและปรากฏในรายการของพนักงาน
          </p>
          {pendingApprovals.length === 0 ? (
            <div className="text-[12px] text-muted">ไม่มีรายการรออนุมัติ</div>
          ) : (
            <div className="flex flex-col gap-2">
              {pendingApprovals.map((a) => (
                <div
                  key={a.approvalId}
                  className="rounded-lg bg-[#F5F6F8] px-3 py-2.5 flex items-center justify-between gap-3 flex-wrap"
                >
                  <div className="text-[12.5px] text-ink">
                    <strong>{a.courseTitle}</strong>
                    <div className="text-[11px] text-muted mt-0.5">
                      ผ่านเมื่อ {new Date(a.eligibleAt).toLocaleString("th-TH")}
                    </div>
                  </div>
                  <button
                    onClick={() => approveCertificate(a.approvalId)}
                    disabled={approvingId === a.approvalId}
                    className="rounded-lg px-3 py-1.5 bg-teal text-white text-[12px] font-semibold disabled:opacity-50"
                  >
                    {approvingId === a.approvalId ? "กำลังอนุมัติ..." : "อนุมัติใบประกาศนียบัตร"}
                  </button>
                </div>
              ))}
            </div>
          )}
          {approvalResult && <p className="text-xs text-muted mt-3">{approvalResult}</p>}
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-6">
          <div className="flex items-center justify-between gap-3 mb-2 flex-wrap">
            <div className="flex items-center gap-2">
              <ClipboardCheck size={18} className="text-teal" />
              <span className="text-[14px] font-bold text-ink">ผลการสอบ</span>
            </div>
            <button
              onClick={downloadResultsPdf}
              disabled={downloadingResultsPdf || quizResults.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 border border-gray-200 text-[12px] font-semibold text-ink disabled:opacity-50"
            >
              <Download size={13} />
              {downloadingResultsPdf ? "กำลังสร้าง PDF..." : "Export PDF"}
            </button>
          </div>
          <p className="text-[12px] text-muted mb-4">
            คะแนนและผลสอบ (ผ่าน/ไม่ผ่าน) ของพนักงานคนนี้ ทุกรายวิชาที่มีการทำแบบทดสอบ
          </p>
          {resultsPdfError && <p className="text-[12px] text-red mb-3">ดาวน์โหลด PDF ไม่สำเร็จ: {resultsPdfError}</p>}
          {quizResultsError ? (
            <div className="text-[12px] text-red">{quizResultsError}</div>
          ) : quizResults.length === 0 ? (
            <div className="text-[12px] text-muted">พนักงานคนนี้ยังไม่มีประวัติการทำแบบทดสอบ</div>
          ) : (
            <div className="flex flex-col gap-2">
              {quizResults.map((r) => (
                <div
                  key={r.courseId}
                  className="rounded-lg bg-[#F5F6F8] px-3 py-2.5 flex items-center justify-between gap-3 flex-wrap"
                >
                  <div className="text-[12.5px] text-ink">
                    <strong>{r.courseCode ? `${r.courseCode} — ${r.courseTitle}` : r.courseTitle}</strong>
                    <div className="text-[11px] text-muted mt-0.5">
                      ทำล่าสุดเมื่อ {new Date(r.attemptedAt).toLocaleString("th-TH")} · ทำไปแล้ว {r.attemptsCount} ครั้ง
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[12.5px] font-semibold text-ink">
                      {r.score} / 100
                    </span>
                    <Pill tone={r.passed ? "teal" : "red"}>{r.passed ? "ผ่าน" : "ไม่ผ่าน"}</Pill>
                  </div>
                </div>
              ))}
            </div>
          )}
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
