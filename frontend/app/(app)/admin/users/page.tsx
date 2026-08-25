"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Building2, GraduationCap, ListChecks, Search, UserPlus } from "lucide-react";
import { api, Course, RoleTier } from "@/lib/api";
import { CreateEmployeePanel } from "@/components/admin/CreateEmployeePanel";
import { DepartmentAssignmentPanel } from "@/components/admin/DepartmentAssignmentPanel";
import { SupervisorAssignmentPanel } from "@/components/admin/SupervisorAssignmentPanel";
import { EmployeeGoalPanel } from "@/components/admin/EmployeeGoalPanel";
import { EmployeeIdpPanel } from "@/components/admin/EmployeeIdpPanel";
import { EmployeeFeedbackPanel } from "@/components/admin/EmployeeFeedbackPanel";
import { QuizAttemptCorrectionPanel } from "@/components/admin/QuizAttemptCorrectionPanel";
import { Pill } from "@/components/ui/Pill";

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
  department?: string;
  position?: string;
  enabled: boolean;
}

// Directory table (P3 of the admin/users brief) — previously there was no
// single place to see every real user in the system; each HR form below
// only offered a dropdown you had to already know the right name in. This
// joins api.permissions.listUsers() (every real Keycloak user + role tier)
// with department/team data client-side, purely for display — no new
// backend aggregation needed since all 3 lists are already small (dozens of
// users at this app's real scale).
function UserDirectory({ refreshKey }: { refreshKey: number }) {
  const [rows, setRows] = useState<DirectoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  useEffect(() => {
    setLoading(true);
    Promise.all([api.permissions.listUsers(), api.admin.listAllUserDepartments(), api.team.listAllMemberships()]).then(
      ([users, depts, memberships]) => {
        const deptByUser = new Map(depts.map((d) => [d.userId, d]));
        const membershipByUser = new Map(memberships.map((m) => [m.userId, m]));
        setRows(
          users.map((u) => {
            const dept = deptByUser.get(u.userId);
            const membership = membershipByUser.get(u.userId);
            return {
              userId: u.userId,
              userDisplayName: u.userDisplayName,
              roleTier: u.roleTier,
              department: dept?.department,
              position: dept?.position ?? membership?.position,
              enabled: u.enabled,
            };
          })
        );
        setLoading(false);
      }
    );
    // refreshKey bumps after CreateEmployeePanel successfully creates someone,
    // so the newly created user shows up here without a manual page reload.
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

  return (
    <div className="rounded-2xl border border-gray-200 bg-white overflow-hidden mb-8">
      <div className="px-5 py-3 border-b border-gray-200 flex items-center gap-2">
        <Search size={14} className="text-muted" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ค้นหาชื่อ / ตำแหน่ง / แผนก..."
          className="text-[12.5px] outline-none flex-1"
        />
      </div>
      {loading ? (
        <div className="px-5 py-8 text-center text-[12.5px] text-muted">กำลังโหลด...</div>
      ) : (
        <table className="w-full text-[12.5px]">
          <thead>
            <tr className="text-left text-muted border-b border-gray-100">
              <th className="px-5 py-2">ชื่อ</th>
              <th className="py-2">บทบาท</th>
              <th className="py-2">แผนก</th>
              <th className="py-2">ตำแหน่ง</th>
              <th className="py-2 pr-5">การดำเนินการ</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => (
              <tr key={r.userId} className="border-b border-[#F0F0EC] last:border-0">
                <td className="px-5 py-2.5 font-semibold text-ink">
                  {r.userDisplayName}
                  {!r.enabled && (
                    <span className="ml-2">
                      <Pill tone="red">ปิดใช้งาน</Pill>
                    </span>
                  )}
                </td>
                <td className="py-2.5"><Pill tone="neutral">{ROLE_LABEL[r.roleTier]}</Pill></td>
                <td className="py-2.5 text-muted">{r.department ?? "-"}</td>
                <td className="py-2.5 text-muted">{r.position ?? "-"}</td>
                <td className="py-2.5 pr-5">
                  <Link href={`/admin/users/${r.userId}`} className="text-[11.5px] font-semibold text-teal">
                    แก้ไข
                  </Link>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="px-5 py-8 text-center text-muted">ไม่พบผู้ใช้ที่ตรงกับคำค้นหา</td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </div>
  );
}

// Split out of /admin/new-course — these six blocks (department, supervisor,
// goals, IDP, feedback, quiz-score correction) have nothing to do with the
// course-creation wizard; they're HR/people-management tools an admin uses
// for an existing employee, not a step of publishing a course. See
// jaunty-sauteeing-crescent.md plan item 1.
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
      <p className="text-[13px] text-muted mb-6">
        สร้างผู้ใช้ใหม่ และเครื่องมือ HR สำหรับพนักงานที่มีอยู่แล้วในระบบ — แยกจากการสร้างรายวิชาใหม่
      </p>

      <UserDirectory refreshKey={directoryRefreshKey} />

      <div className="flex gap-2 mb-8">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className="flex-1 rounded-2xl border p-4 text-center transition-colors"
            style={{ borderColor: tab === t.key ? "#C88A00" : "#E5E7EB", background: tab === t.key ? "#FBF1DC" : "#fff" }}
          >
            <t.icon size={19} className="mx-auto mb-2" color={tab === t.key ? "#C88A00" : "#0F766E"} />
            <div className="text-[11.5px] font-bold text-ink">{t.label}</div>
            <div className="text-[9.5px] text-muted mt-0.5">{t.desc}</div>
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

      {tab === "quiz" && <QuizAttemptCorrectionPanel courses={courses} />}
    </div>
  );
}
