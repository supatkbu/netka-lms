"use client";

import Link from "next/link";
import {
  AlertTriangle, Ban, BookOpen, Flag, ListChecks, Plus, RefreshCw, ShieldAlert, ShieldCheck, Sliders, Users,
} from "lucide-react";
import { api, Course, CourseStatus } from "@/lib/api";
import { useAsyncData } from "@/hooks/useAsyncData";
import { SkeletonCards, SkeletonRows } from "@/components/ui/Skeleton";
import { useUiV2 } from "@/lib/ui-v2";
import { AdminHomeV2 } from "@/components/v2/AdminHomeV2";

const STATUS_LABEL: Record<CourseStatus, string> = {
  draft: "ร่าง",
  review: "รอตรวจสอบ",
  ready: "พร้อมเผยแพร่",
  published: "เผยแพร่แล้ว",
  needs_revision: "ต้องแก้ไข",
};

function StatCard({ icon: Icon, label, value, tone }: { icon: any; label: string; value: number | string; tone?: "amber" | "red" | "teal" }) {
  const color = tone === "red" ? "rgb(var(--c-red))" : tone === "amber" ? "rgb(var(--c-amber))" : tone === "teal" ? "rgb(var(--c-ok))" : "rgb(var(--c-ink))";
  return (
    <div className="rounded-2xl p-4 border border-gray-200 bg-white">
      <div className="flex items-center gap-1.5 text-[11.5px] text-muted">
        <Icon size={13} /> {label}
      </div>
      <div className="text-2xl font-bold mt-1" style={{ color }}>{value}</div>
    </div>
  );
}

function QuickLink({ href, icon: Icon, label, desc }: { href: string; icon: any; label: string; desc: string }) {
  return (
    <Link href={href} className="rounded-2xl border border-gray-200 bg-white p-4 hover:shadow-sm transition-shadow flex items-start gap-3">
      <div className="rounded-xl p-2 bg-tealbg shrink-0">
        <Icon size={17} className="text-teal" />
      </div>
      <div>
        <div className="text-[13px] font-semibold text-ink">{label}</div>
        <div className="text-[11px] text-muted mt-0.5">{desc}</div>
      </div>
    </Link>
  );
}

interface AdminOverviewData {
  courses: Course[];
  userCounts: Record<string, number>;
  openReports: number;
  activeSuspensions: number;
}

// v2: one read-only call, everything computed on the server (see backend admin-overview).
function AdminOverviewV2Page() {
  const { data, loading, loadError } = useAsyncData(() => api.admin.overview(), []);
  if (loading) return (
    <div className="mx-auto max-w-[1360px] px-4 py-6 md:px-6">
      <SkeletonCards count={3} className="mb-6" />
      <SkeletonRows count={5} />
    </div>
  );
  if (loadError || !data) return <div role="alert" className="p-8 text-sm text-red">โหลดข้อมูลไม่สำเร็จ: {loadError ?? "ไม่พบข้อมูล"}</div>;
  return <AdminHomeV2 overview={data} />;
}

export default function AdminOverviewPage() {
  const uiV2 = useUiV2();
  return uiV2 ? <AdminOverviewV2Page /> : <AdminOverviewV1Page />;
}

function AdminOverviewV1Page() {
  const { data, loading, loadError } = useAsyncData<AdminOverviewData>(async () => {
    const [c, users, reports, suspensions] = await Promise.all([
      api.admin.listAllCourses(),
      api.permissions.listUsers(),
      api.discussion.moderation.listReports("open"),
      api.discussion.moderation.suspensions(),
    ]);
    const counts: Record<string, number> = {};
    for (const u of users) counts[u.roleTier] = (counts[u.roleTier] ?? 0) + 1;
    const now = new Date();
    return {
      courses: c,
      userCounts: counts,
      openReports: reports.length,
      activeSuspensions: suspensions.filter((s) => !s.suspendedUntil || new Date(s.suspendedUntil) > now).length,
    };
  }, []);
  const courses = data?.courses ?? [];
  const userCounts = data?.userCounts ?? {};
  const openReports = data?.openReports ?? 0;
  const activeSuspensions = data?.activeSuspensions ?? 0;

  if (loading) return (
    <div className="p-8 max-w-6xl mx-auto">
      <SkeletonCards count={4} className="mb-6" />
      <SkeletonRows count={5} />
    </div>
  );
  if (loadError) return <div className="p-8 text-sm text-red">โหลดข้อมูลไม่สำเร็จ: {loadError}</div>;

  const byStatus = (Object.keys(STATUS_LABEL) as CourseStatus[]).map((s) => ({
    status: s,
    count: courses.filter((c) => c.status === s).length,
  }));
  const needsAttention = courses.filter((c) => c.status === "review" || c.status === "needs_revision").length;
  const totalUsers = Object.values(userCounts).reduce((s, v) => s + v, 0);

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <h1 className="font-bold text-2xl text-ink mb-1">ภาพรวมระบบ</h1>
      <p className="text-[13px] text-muted mb-6">สรุปสถานะรายวิชา ผู้ใช้งาน และกระดานสนทนาทั้งหมด</p>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <StatCard icon={BookOpen} label="รายวิชาทั้งหมด" value={courses.length} />
        <StatCard icon={AlertTriangle} label="รายวิชาที่ต้องตรวจสอบ" value={needsAttention} tone={needsAttention > 0 ? "amber" : undefined} />
        <StatCard icon={Users} label="ผู้ใช้งานในระบบ" value={totalUsers} />
        <StatCard icon={Flag} label="รายงานกระดานสนทนาที่รอดำเนินการ" value={openReports} tone={openReports > 0 ? "red" : undefined} />
      </div>

      <div className="grid grid-cols-2 gap-5 mb-6">
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="text-[13.5px] font-bold text-ink mb-3">รายวิชาแยกตามสถานะ</div>
          <div className="flex flex-col gap-2">
            {byStatus.map((s) => (
              <div key={s.status} className="flex justify-between text-[12.5px]">
                <span className="text-ink">{STATUS_LABEL[s.status]}</span>
                <span className="text-muted">{s.count}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="text-[13.5px] font-bold text-ink mb-3">ผู้ใช้งานแยกตามบทบาท</div>
          <div className="flex flex-col gap-2">
            {(["employee", "manager", "executive", "admin"] as const).map((tier) => (
              <div key={tier} className="flex justify-between text-[12.5px]">
                <span className="text-ink">
                  {tier === "employee" ? "พนักงาน" : tier === "manager" ? "หัวหน้างาน" : tier === "executive" ? "ผู้บริหาร" : "แอดมิน"}
                </span>
                <span className="text-muted">{userCounts[tier] ?? 0}</span>
              </div>
            ))}
            <div className="flex justify-between text-[12.5px] pt-2 border-t border-gray-100">
              <span className="text-ink flex items-center gap-1"><Ban size={12} className="text-red" /> ถูกระงับสิทธิ์กระดานสนทนา</span>
              <span className="text-muted">{activeSuspensions}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="text-[13.5px] font-bold text-ink mb-3">ทางลัด</div>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        <QuickLink href="/admin/new-course" icon={Plus} label="สร้างรายวิชาใหม่" desc="รหัส เช่น NDPP103" />
        <QuickLink href="/admin/courses" icon={ListChecks} label="รายวิชาทั้งหมด" desc="แก้ไขสถานะและข้อมูลรายวิชา" />
        <QuickLink href="/admin/reset-progress" icon={RefreshCw} label="รีเซ็ตรายวิชาที่เรียน" desc="รีเซ็ตความคืบหน้าให้พนักงาน" />
        <QuickLink href="/admin/permissions" icon={ShieldCheck} label="จัดการสิทธิ์รายบุคคล" desc="grant/revoke สิทธิ์เฉพาะราย" />
        <QuickLink href="/admin/discussion-moderation" icon={ShieldAlert} label="จัดการกระดานสนทนา" desc="หมวดหมู่ รายงาน การระงับสิทธิ์" />
        <QuickLink href="/admin/settings" icon={Sliders} label="การตั้งค่า" desc="เกณฑ์แจ้งเตือนของผู้บริหาร" />
      </div>
    </div>
  );
}
