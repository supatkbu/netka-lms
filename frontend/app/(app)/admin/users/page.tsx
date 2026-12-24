"use client";

import { useUiV2 } from "@/lib/ui-v2";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Building2, GraduationCap, ListChecks, Search, Trash2, UserPlus } from "lucide-react";
import { useSession } from "next-auth/react";
import { api, Course, RoleTier } from "@/lib/api";
import { CreateEmployeePanel } from "@/components/admin/CreateEmployeePanel";
import { PendingSsoUsersPanel } from "@/components/admin/PendingSsoUsersPanel";
import { DepartmentAssignmentPanel } from "@/components/admin/DepartmentAssignmentPanel";
import { SupervisorAssignmentPanel } from "@/components/admin/SupervisorAssignmentPanel";
import { NewLoginsPanel } from "@/components/admin/NewLoginsPanel";
import { EmployeeGoalPanel } from "@/components/admin/EmployeeGoalPanel";
import { EmployeeIdpPanel } from "@/components/admin/EmployeeIdpPanel";
import { EmployeeFeedbackPanel } from "@/components/admin/EmployeeFeedbackPanel";
import { QuizAttemptCorrectionPanel } from "@/components/admin/QuizAttemptCorrectionPanel";
import { QuizSetAssignmentPanel } from "@/components/admin/QuizSetAssignmentPanel";
import { Pill } from "@/components/ui/Pill";
import { KebabMenu, KebabMenuItem } from "@/components/ui/KebabMenu";
import { useConfirm } from "@/components/ui/ConfirmDialog";

const TABS = [
  { key: "create", icon: UserPlus, label: "สร้างผู้ใช้ใหม่", desc: "เพิ่มพนักงานคนใหม่ทีละคน" },
  { key: "org", icon: Building2, label: "การจัดองค์กร", desc: "แผนก / หัวหน้างาน" },
  { key: "development", icon: GraduationCap, label: "การพัฒนาพนักงาน", desc: "เป้าหมาย / IDP / Feedback" },
  { key: "quiz", icon: ListChecks, label: "แก้ไขคะแนนแบบทดสอบ", desc: "ผลแบบทดสอบรายบุคคล" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

const ROLE_LABEL: Record<RoleTier, string> = {
  employee: "พนักงาน",
  manager: "หัวหน้างาน",
  executive: "ผู้บริหาร",
  admin: "แอดมิน",
};

interface DirectoryRow {
  userId: string;
  userDisplayName: string;
  roleTier: RoleTier;
  roles?: RoleTier[];
  department?: string;
  position?: string;
  enabled: boolean;
  online: boolean;
  deletionStatus?: "pending" | "processing";
  deletionScheduledFor?: string;
}

// Kept in sync with backend/src/presence/presence.service.ts's
// HEARTBEAT_INTERVAL_MS-driven ONLINE_WINDOW_MS (90s) — this page doesn't
// otherwise auto-refresh, so without a light poll here the "ออนไลน์" column
// would only ever reflect whoever was online at the moment this page loaded.
const DIRECTORY_REFRESH_INTERVAL_MS = 30 * 1000;

// Directory table (P3 of the admin/users brief) — previously there was no
// single place to see every real user in the system; each HR form below
// only offered a dropdown you had to already know the right name in. This
// joins api.permissions.listUsers() (every real Keycloak user + role tier)
// with department/team data client-side, purely for display — no new
// backend aggregation needed since all 3 lists are already small (dozens of
// users at this app's real scale).
function UserDirectory({ refreshKey }: { refreshKey: number }) {
  const { data: session } = useSession();
  const { confirm, confirmDialog } = useConfirm();
  const [rows, setRows] = useState<DirectoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  // ?q= comes from the admin command palette (Ctrl+K). Read once on mount, without
  // useSearchParams, which would force this page out of static prerendering.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q");
    if (q) setSearch(q);
  }, []);
  const [deletionActionUserId, setDeletionActionUserId] = useState<string | null>(null);
  const [deletionResult, setDeletionResult] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const load = (showLoading: boolean) => {
      if (showLoading) setLoading(true);
      Promise.all([
        api.permissions.listUsers(),
        api.admin.listAllUserDepartments(),
        api.team.listAllMemberships(),
        api.bulkImport.listPendingDeletions(),
      ]).then(
        ([users, depts, memberships, pendingDeletions]) => {
          if (cancelled) return;
          const deptByUser = new Map(depts.map((d) => [d.userId, d]));
          const membershipByUser = new Map(memberships.map((m) => [m.userId, m]));
          const deletionByUser = new Map(pendingDeletions.map((d) => [d.userId, d]));
          setRows(
            users.map((u) => {
              const dept = deptByUser.get(u.userId);
              const membership = membershipByUser.get(u.userId);
              const deletion = deletionByUser.get(u.userId);
              return {
                userId: u.userId,
                userDisplayName: u.userDisplayName,
                roleTier: u.roleTier,
                roles: u.roles,
                department: dept?.department,
                position: dept?.position ?? membership?.position,
                enabled: u.enabled,
                online: u.online,
                deletionStatus: deletion?.status,
                deletionScheduledFor: deletion?.scheduledFor,
              };
            })
          );
          if (showLoading) setLoading(false);
        }
      );
    };

    // refreshKey bumps after CreateEmployeePanel successfully creates someone,
    // so the newly created user shows up here without a manual page reload.
    load(true);

    // This page didn't otherwise auto-refresh — without this, "ออนไลน์"
    // would only ever reflect who was online at the moment the page loaded.
    // No loading spinner on these ticks; a full silent refetch is cheap
    // enough at this app's real scale (dozens of users).
    const interval = setInterval(() => load(false), DIRECTORY_REFRESH_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [refreshKey]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.userDisplayName.toLowerCase().includes(q) ||
        (r.position ?? "").toLowerCase().includes(q) ||
        (r.department ?? "").toLowerCase().includes(q)
    );
  }, [rows, search]);

  const scheduleDeletion = async (row: DirectoryRow) => {
    const ok = await confirm({
      title: `ลบผู้ใช้ ${row.userDisplayName}?`,
      message: "บัญชีจะถูกปิดทันทีและลบถาวรจาก Keycloak หลัง 15 วัน (ยกเลิกได้ก่อนครบกำหนด)",
      confirmLabel: "ตั้งเวลาลบ",
      destructive: true,
      requireText: row.userDisplayName,
    });
    if (!ok) return;
    setDeletionActionUserId(row.userId);
    setDeletionResult(null);
    try {
      const deletion = await api.bulkImport.scheduleDeletion(row.userId, {
        changedByDisplayName: session?.user?.name ?? undefined,
        targetUserDisplayName: row.userDisplayName,
      });
      setRows((current) =>
        current.map((item) =>
          item.userId === row.userId
            ? { ...item, enabled: false, deletionStatus: deletion.status, deletionScheduledFor: deletion.scheduledFor }
            : item
        )
      );
      setDeletionResult(`ตั้งเวลาลบ ${row.userDisplayName} แล้ว สามารถยกเลิกได้ก่อนครบ 15 วัน`);
    } catch (error: any) {
      setDeletionResult(`ตั้งเวลาลบไม่สำเร็จ: ${error.message}`);
    } finally {
      setDeletionActionUserId(null);
    }
  };

  const cancelDeletion = async (row: DirectoryRow) => {
    setDeletionActionUserId(row.userId);
    setDeletionResult(null);
    try {
      const result = await api.bulkImport.cancelDeletion(row.userId, {
        changedByDisplayName: session?.user?.name ?? undefined,
        targetUserDisplayName: row.userDisplayName,
      });
      setRows((current) =>
        current.map((item) =>
          item.userId === row.userId
            ? { ...item, enabled: result.enabled, deletionStatus: undefined, deletionScheduledFor: undefined }
            : item
        )
      );
      setDeletionResult(`ยกเลิกการลบ ${row.userDisplayName} แล้ว`);
    } catch (error: any) {
      setDeletionResult(`ยกเลิกการลบไม่สำเร็จ: ${error.message}`);
    } finally {
      setDeletionActionUserId(null);
    }
  };

  return (
    <div className="rounded-2xl border border-gray-200 bg-white overflow-hidden mb-8">
      <div className="px-5 py-3 border-b border-gray-200 flex items-center gap-2">
        <Search size={14} className="text-muted" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ค้นหาชื่อ / ตำแหน่ง / แผนก..."
          className="text-[14px] outline-none flex-1 min-h-[36px]"
        />
      </div>
      {deletionResult && <div className="px-5 py-2 border-b border-gray-100 text-[12px] text-muted">{deletionResult}</div>}
      {loading ? (
        <div className="px-5 py-8 text-center text-[12.5px] text-muted">กำลังโหลด...</div>
      ) : (
        <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-[14px]">
          <thead>
            <tr className="text-left text-muted border-b border-gray-100">
              <th className="px-5 py-3 whitespace-nowrap">ชื่อ</th>
              <th className="py-3 pr-4 whitespace-nowrap">บทบาท</th>
              <th className="py-3 pr-4 whitespace-nowrap">แผนก</th>
              <th className="py-3 pr-4">ตำแหน่ง</th>
              <th className="py-3 pr-4 whitespace-nowrap">สถานะ</th>
              <th className="py-3 pr-5 whitespace-nowrap">การดำเนินการ</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => (
              <tr key={r.userId} className="border-b border-line last:border-0">
                <td className="px-5 py-3 font-semibold text-ink">
                  {r.userDisplayName}
                  {r.deletionStatus ? (
                    <span className="ml-2">
                      <Pill tone="amber">
                        รอลบ {r.deletionScheduledFor ? new Date(r.deletionScheduledFor).toLocaleDateString("th-TH") : ""}
                      </Pill>
                    </span>
                  ) : !r.enabled && (
                    <span className="ml-2">
                      <Pill tone="red">ปิดใช้งาน</Pill>
                    </span>
                  )}
                </td>
                <td className="py-3 pr-4 whitespace-nowrap" title={r.roles && r.roles.length > 1 ? `มีหลายบทบาท: ${r.roles.map((x) => ROLE_LABEL[x]).join(", ")}` : undefined}><Pill tone="neutral">{ROLE_LABEL[r.roleTier]}</Pill>{r.roles && r.roles.length > 1 && <span className="ml-1 text-[12px] text-muted">+{r.roles.length - 1}</span>}</td>
                <td className="py-3 pr-4 text-muted whitespace-nowrap">{r.department ?? "-"}</td>
                <td className="py-3 pr-4 text-muted">{r.position ?? "-"}</td>
                <td className="py-3 pr-4 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span
                      className={`inline-block w-2 h-2 rounded-full ${r.online ? "bg-ok" : "bg-gray-300"}`}
                      aria-hidden="true"
                    />
                    <span className={r.online ? "text-teal font-semibold" : "text-muted"}>
                      {r.online ? "ออนไลน์" : "ออฟไลน์"}
                    </span>
                  </span>
                </td>
                <td className="py-3 pr-5 whitespace-nowrap">
                  <div className="flex items-center gap-3">
                    <Link href={`/admin/users/${r.userId}`} className="inline-flex min-h-[36px] items-center text-[14px] font-semibold text-teal hover:underline">
                      แก้ไข
                    </Link>
                    {r.deletionStatus ? (
                      <button
                        onClick={() => void cancelDeletion(r)}
                        disabled={deletionActionUserId === r.userId || r.deletionStatus === "processing"}
                        className="min-h-[36px] text-[14px] font-semibold text-amber disabled:opacity-50"
                      >
                        {r.deletionStatus === "processing" ? "กำลังลบ" : "ยกเลิกการลบ"}
                      </button>
                    ) : (
                      <KebabMenu label={`เมนูเพิ่มเติมของ ${r.userDisplayName}`}>
                        <KebabMenuItem tone="danger" onClick={() => void scheduleDeletion(r)} disabled={deletionActionUserId === r.userId}>
                          <Trash2 size={12} /> ลบผู้ใช้
                        </KebabMenuItem>
                      </KebabMenu>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-muted">ไม่พบผู้ใช้ที่ตรงกับคำค้นหา</td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
      )}
      {confirmDialog}
    </div>
  );
}

// Split out of /admin/new-course — these six blocks (department, supervisor,
// goals, IDP, feedback, quiz-score correction) have nothing to do with the
// course-creation wizard; they're HR/people-management tools an admin uses
// for an existing employee, not a step of publishing a course. See
// jaunty-sauteeing-crescent.md plan item 1.
// Bulk CSV import used to be its own sidebar entry; under ui_v2 it is a button here.
function BulkImportLink() {
  const uiV2 = useUiV2();
  if (!uiV2) return null;
  return (
    <Link href="/admin/users/bulk-import" className="mb-4 inline-flex min-h-[40px] items-center gap-2 rounded-[10px] bg-v2-muted px-4 text-[14px] font-medium hover:bg-v2-border">
      นำเข้าผู้ใช้ (CSV)
    </Link>
  );
}

export default function AdminUsersPage() {
  const [tab, setTab] = useState<TabKey>("create");
  const [courses, setCourses] = useState<Course[]>([]);
  const [directoryRefreshKey, setDirectoryRefreshKey] = useState(0);
  useEffect(() => {
    api.admin.listAllCourses().then(setCourses);
  }, []);

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <h1 className="font-bold text-2xl text-ink mb-1">จัดการผู้ใช้/องค์กร</h1>
      <p className="text-[13px] text-muted mb-4">
        สร้างผู้ใช้ใหม่ และเครื่องมือ HR สำหรับพนักงานที่มีอยู่แล้วในระบบ — แยกจากการสร้างรายวิชาใหม่
      </p>
      <BulkImportLink />

      <div className="mb-6">
        <NewLoginsPanel />
      </div>

      <PendingSsoUsersPanel onResolved={() => setDirectoryRefreshKey((k) => k + 1)} />

      <UserDirectory refreshKey={directoryRefreshKey} />

      <div className="flex flex-col sm:flex-row gap-2 mb-8">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className="flex-1 rounded-2xl border p-4 text-center transition-colors"
            style={{ borderColor: tab === t.key ? "rgb(var(--c-amber))" : "rgb(var(--c-line))", background: tab === t.key ? "rgb(var(--c-amberbg))" : "rgb(var(--c-card))" }}
          >
            <t.icon size={19} className="mx-auto mb-2" color={tab === t.key ? "rgb(var(--c-amber))" : "rgb(var(--c-ok))"} />
            <div className="text-[14px] font-bold text-ink">{t.label}</div>
            <div className="text-[12px] text-muted mt-0.5">{t.desc}</div>
          </button>
        ))}
      </div>

      {tab === "create" && <CreateEmployeePanel onCreated={() => setDirectoryRefreshKey((k) => k + 1)} />}

      {tab === "org" && (
        <div className="flex flex-col gap-8">
          <DepartmentAssignmentPanel />
          <SupervisorAssignmentPanel />
        </div>
      )}

      {tab === "development" && (
        <div>
          <EmployeeGoalPanel />
          <EmployeeIdpPanel />
          <EmployeeFeedbackPanel />
        </div>
      )}

      {tab === "quiz" && (
        <>
          <QuizSetAssignmentPanel courses={courses} />
          <QuizAttemptCorrectionPanel courses={courses} />
        </>
      )}
    </div>
  );
}
