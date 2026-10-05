"use client";

import { useRouter, usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  LayoutGrid, BookOpen, Users, BarChart3, Search, LogOut, Award, ListChecks,
  TrendingUp, Building2, FileBarChart, ClipboardList, RefreshCw, ShieldCheck,
  MessageCircle, Activity, ShieldAlert, Plus, Menu, X, UserPlus,
  UserCog, Settings, Layers, Route as RouteIcon, FileQuestion, FlaskConical, Target, Sliders, Eye, CalendarClock, Sparkles,
  Megaphone, MessageSquare, GraduationCap, Grid3x3, Radar,
} from "lucide-react";
import { NavItem } from "@/components/ui/NavItem";
import { NetkaLogo } from "@/components/ui/NetkaLogo";
import { NotificationBell } from "@/components/ui/NotificationBell";
import { EmployeePreviewBanner } from "@/components/ui/EmployeePreviewBanner";
import { IdleSessionGuard } from "@/components/IdleSessionGuard";
import { PresenceHeartbeat } from "@/components/PresenceHeartbeat";
import { PrivacyNoticeGate } from "@/components/PrivacyNoticeGate";
import { Role } from "@/lib/role";
import { getAllowedViews, getAppRoles } from "@/lib/dashboard-model";
import { useEffectiveUserId } from "@/lib/useEffectiveUserId";

const ROLE_TABS: { role: Role; href: string; label: string }[] = [
  { role: "employee", href: "/dashboard", label: "พนักงาน" },
  { role: "manager", href: "/manager", label: "หัวหน้างาน" },
  { role: "executive", href: "/executive", label: "ผู้บริหาร" },
  { role: "admin", href: "/admin", label: "แอดมิน" },
];

type NavLeaf = { href: string; label: string; icon: any };
// Admin's 21 items are grouped into sections with a small header per group
// (see NETKA_IMPROVEMENTS.md §2.2); the other 3 roles stay a single
// ungrouped list (fewer than 8 items each, grouping wouldn't help) — same
// NavLeaf shape either way so the render loop below doesn't need two code
// paths.
type NavGroup = { group?: string; items: NavLeaf[] };

const NAV_BY_ROLE: Record<Role, NavGroup[]> = {
  employee: [
    {
      items: [
        { href: "/dashboard", label: "หน้าหลัก", icon: LayoutGrid },
        { href: "/catalog", label: "เลือกรายวิชา", icon: BookOpen },
        { href: "/discussion", label: "กระดานสนทนา", icon: MessageCircle },
        { href: "/certificates", label: "ใบประกาศนียบัตรของฉัน", icon: Award },
        { href: "/skills", label: "ทักษะของฉัน", icon: Sparkles },
        { href: "/settings/account", label: "โปรไฟล์ / ตั้งค่าบัญชี", icon: UserCog },
      ],
    },
  ],
  manager: [
    {
      items: [
        { href: "/manager", label: "แดชบอร์ดทีม", icon: LayoutGrid },
        { href: "/manager/members", label: "พนักงานในทีม", icon: Users },
        { href: "/manager/skills", label: "ทักษะของทีม", icon: Grid3x3 },
        { href: "/manager/coaching", label: "โค้ชชิ่งและฟีดแบ็ก", icon: MessageSquare },
        { href: "/manager/idp", label: "แผนพัฒนา", icon: ClipboardList },
        { href: "/manager/discussion", label: "กระดานสนทนา", icon: MessageCircle },
        { href: "/manager/discussion-dashboard", label: "ข้อมูลเชิงลึกกระดานสนทนา", icon: Activity },
        { href: "/manager/reports", label: "รายงานและการวิเคราะห์", icon: FileBarChart },
        { href: "/manager/announcements", label: "ประกาศถึงทีม", icon: Megaphone },
      ],
    },
  ],
  executive: [
    {
      items: [
        { href: "/executive", label: "แดชบอร์ดผู้บริหาร", icon: BarChart3 },
        { href: "/executive/learning-overview", label: "ภาพรวมการเรียนรู้", icon: TrendingUp },
        { href: "/executive/department-insights", label: "ข้อมูลเชิงลึกแผนก", icon: Building2 },
        { href: "/executive/skills", label: "ทักษะรายแผนก", icon: Radar },
        { href: "/executive/discussion", label: "กระดานสนทนา", icon: MessageCircle },
        { href: "/executive/discussion-insights", label: "ข้อมูลเชิงลึกกระดานสนทนา", icon: Activity },
        { href: "/executive/reports", label: "รายงาน", icon: FileBarChart },
      ],
    },
  ],
  admin: [
    { items: [{ href: "/admin", label: "ภาพรวมระบบ", icon: LayoutGrid }] },
    {
      group: "จัดการรายวิชา",
      items: [
        { href: "/admin/programs", label: "จัดการ Program", icon: Layers },
        { href: "/admin/learning-tracks", label: "จัดการ Learning Track", icon: RouteIcon },
        { href: "/admin/new-course", label: "สร้างรายวิชาใหม่", icon: Plus },
        { href: "/admin/assign-course", label: "มอบหมายรายวิชา", icon: UserCog },
        { href: "/admin/courses", label: "รายวิชาทั้งหมด", icon: ListChecks },
        { href: "/admin/reset-progress", label: "รีเซ็ตรายวิชาที่เรียน", icon: RefreshCw },
        { href: "/admin/enrollment-requests", label: "อนุมัติคำขอลงทะเบียน", icon: ClipboardList },
        { href: "/admin/training-sessions", label: "จัดการรอบอบรม (Onsite)", icon: CalendarClock },
        { href: "/admin/practical-review", label: "ตรวจงานปฏิบัติ (Lab/Assignment)", icon: FlaskConical },
        { href: "/admin/question-bank", label: "คลังคำถาม", icon: FileQuestion },
      ],
    },
    {
      group: "ทักษะและการพัฒนา",
      items: [
        { href: "/admin/skill-targets", label: "ตั้ง Target Level ทักษะ", icon: Target },
        { href: "/admin/skill-mapping", label: "Skill Mapping", icon: Sliders },
        { href: "/admin/skill-workspace", label: "ทักษะและการพัฒนา", icon: Sparkles },
      ],
    },
    {
      group: "ผู้ใช้และสิทธิ์",
      items: [
        { href: "/admin/users", label: "จัดการผู้ใช้/องค์กร", icon: Users },
        { href: "/admin/users/bulk-import", label: "นำเข้าพนักงานเป็นชุด", icon: UserPlus },
        { href: "/admin/permissions", label: "จัดการสิทธิ์รายบุคคล", icon: ShieldCheck },
        { href: "/admin/impersonation-log", label: "ประวัติการดูข้อมูลแทนผู้ใช้", icon: Eye },
        { href: "/admin/pdpa-requests", label: "คิวคำขอ PDPA", icon: ShieldCheck },
      ],
    },
    {
      group: "กระดานสนทนา",
      items: [
        { href: "/admin/discussion", label: "กระดานสนทนา", icon: MessageCircle },
        { href: "/admin/discussion-insights", label: "ข้อมูลเชิงลึกกระดานสนทนา", icon: Activity },
        { href: "/admin/discussion-moderation", label: "จัดการกระดานสนทนา", icon: ShieldAlert },
      ],
    },
    {
      group: "ระบบและรายงาน",
      items: [
        { href: "/admin/settings", label: "ตั้งค่าระบบ", icon: Settings },
        { href: "/admin/learning-results", label: "สรุปผลการเรียน/ผลสอบพนักงาน", icon: GraduationCap },
        { href: "/admin/reports", label: "รายงาน / Analytics", icon: FileBarChart },
      ],
    },
  ],
};

const ROLE_LABEL: Record<Role, string> = {
  employee: "👤 พนักงาน",
  manager: "🧑‍💼 หัวหน้างาน",
  executive: "📊 ผู้บริหาร",
  admin: "🛠️ แอดมิน",
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { data: session } = useSession();
  const isAdmin = !!session?.roles?.includes("admin");
  const appRoles = getAppRoles(session?.roles);
  const allowedViews = getAllowedViews(session?.roles);

  const [q, setQ] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => { setSidebarOpen(false); }, [pathname]);

  const activeTab: Role = pathname?.startsWith("/manager")
    ? "manager"
    : pathname?.startsWith("/executive")
    ? "executive"
    : pathname?.startsWith("/admin")
    ? "admin"
    : "employee";
  const effectiveUser = useEffectiveUserId(activeTab === "employee");
  useEffect(() => {
    // previewState.selected is a module-level singleton that only gets
    // cleared by the explicit "exit view-as" button (see onExit below). If
    // an admin instead navigates straight to the admin tab — e.g. clicking
    // "แอดมิน" — without clicking exit first, `enabled` here goes false
    // (derived from activeTab) but `selected` itself is untouched. Landing
    // on /admin is an implicit exit signal: clear it here too so a later
    // trip back to an employee-tab page doesn't silently resurrect
    // impersonation for whichever employee was last selected.
    if (activeTab === "admin" && effectiveUser.selected) {
      effectiveUser.setSelected(null);
    }
  }, [activeTab, effectiveUser.selected, effectiveUser.setSelected]);
  const viewedUserName =
    activeTab === "employee"
      ? effectiveUser.previewContext?.subjectName ?? session?.user?.name ?? "-"
      : session?.user?.name ?? "-";
  const viewedRoleLabel = activeTab === "employee" ? ROLE_LABEL.employee : ROLE_LABEL[activeTab];
  const navGroups = NAV_BY_ROLE[activeTab];
  const flatNav = navGroups.flatMap((g) => g.items);
  const activeHref = flatNav
    .filter((n) => pathname === n.href || pathname?.startsWith(n.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  const adminSearchConfig = pathname?.startsWith("/admin/discussion")
    ? { placeholder: "ค้นหากระทู้...", destination: "/admin/discussion" }
    : { placeholder: "ค้นหารายวิชา เช่น NDPP101, NLG101...", destination: "/admin/courses" };
  const searchDestination = activeTab === "admin" ? adminSearchConfig.destination : "/catalog";
  const searchPlaceholder = activeTab === "admin" ? adminSearchConfig.placeholder : "ค้นหารายวิชา เช่น NDPP101, NLG101...";
  const showSearch =
    (activeTab === "employee" || activeTab === "admin") &&
    !pathname?.startsWith("/admin/new-course") &&
    !pathname?.startsWith("/admin/permissions");
  const search = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(q ? `${searchDestination}?q=${encodeURIComponent(q)}` : searchDestination);
  };

  return (
    <div className="flex overflow-hidden" style={{ height: "100vh", background: "#f4f5f7" }}>
      <IdleSessionGuard />
      <PresenceHeartbeat />
      <PrivacyNoticeGate />
      {sidebarOpen && <div className="fixed inset-0 z-30 bg-black/40 md:hidden" onClick={() => setSidebarOpen(false)} />}
      <div
        className={`flex flex-col justify-between bg-white border-r border-gray-200 fixed md:static inset-y-0 left-0 z-40 transition-transform duration-200 md:translate-x-0 ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}`}
        style={{ width: 240 }}
      >
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="flex items-center justify-between px-5 py-5 shrink-0">
            <NetkaLogo height={44} />
            <button onClick={() => setSidebarOpen(false)} aria-label="ปิดเมนู" className="md:hidden text-muted"><X size={18} /></button>
          </div>
          <div className="px-3 flex flex-col gap-1 overflow-y-auto min-h-0">
            {navGroups.map((g, i) => (
              <div key={g.group ?? `ungrouped-${i}`} className={i > 0 ? "mt-2" : undefined}>
                {g.group && (
                  <div className="px-2.5 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wide text-gray-400">
                    {g.group}
                  </div>
                )}
                <div className="flex flex-col gap-1">
                  {g.items.map((n) => <NavItem key={n.href} icon={n.icon} label={n.label} href={n.href} active={n.href === activeHref} />)}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="p-4 m-3 rounded-xl shrink-0" style={{ background: "#f4f5f7" }}>
          <div className="text-[11px] text-muted mb-1">{effectiveUser.isPreviewing ? "ผู้ถูกดูแทน" : "กำลังดูข้อมูลของ"}</div>
          <div className="text-[12.5px] font-bold text-ink truncate" title={viewedUserName}>{viewedUserName}</div>
          <div className="text-[11.5px] font-semibold text-ink mt-0.5">{viewedRoleLabel}</div>
          <div className="text-[10.5px] text-muted mt-0.5" aria-label={isAdmin ? `ผู้ใช้เข้าถึงได้ ${allowedViews.length} มุมมอง` : `ผู้ใช้มี ${appRoles.length} บทบาทในระบบ LMS`}>
            {isAdmin && effectiveUser.isPreviewing
              ? `ผู้ดูแทน: ${effectiveUser.previewContext?.viewerName ?? "แอดมิน"} · บทบาทแอดมิน`
              : isAdmin
              ? `${allowedViews.length} มุมมองที่อนุญาต`
              : `${appRoles.length} บทบาทในระบบ LMS`}
          </div>
        </div>
      </div>

      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <div className="flex items-center justify-between px-3 md:px-6 py-4 border-b border-gray-200 bg-white gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button onClick={() => setSidebarOpen(true)} aria-label="เปิดเมนู" className="md:hidden text-ink shrink-0"><Menu size={20} /></button>
            {showSearch ? (
              <form onSubmit={search} className="hidden sm:flex items-center gap-2 rounded-lg px-3 py-1.5 max-w-full" style={{ background: "#f4f5f7", width: 340 }}>
                <Search size={16} className="text-muted" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={searchPlaceholder} className="bg-transparent outline-none w-full min-w-0 text-[13.5px]" />
              </form>
            ) : <div />}
          </div>
          <div className="flex items-center gap-2 md:gap-4 shrink-0">
            {effectiveUser.canPreview && activeTab === "employee" && !effectiveUser.isPreviewing && (
              <button
                type="button"
                onClick={() => {
                  const firstEmployee = effectiveUser.employees[0];
                  if (firstEmployee) {
                    effectiveUser.setSelected(firstEmployee.userId);
                    return;
                  }
                  effectiveUser.retryEmployeeList();
                }}
                disabled={effectiveUser.employeeListLoading}
                title={effectiveUser.employeeListError ?? "ดูข้อมูลในมุมมองพนักงาน"}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:bg-gray-50 disabled:cursor-wait disabled:opacity-60"
              >
                <Eye size={14} aria-hidden="true" />
                {effectiveUser.employeeListLoading
                  ? "กำลังโหลดรายชื่อ..."
                  : effectiveUser.employeeListError
                    ? "ลองโหลดพนักงานอีกครั้ง"
                    : "ดูแทนพนักงาน"}
              </button>
            )}
            {isAdmin && (
              <div className="hidden lg:flex rounded-lg p-1 gap-1" style={{ background: "#f4f5f7" }}>
                {ROLE_TABS.filter((t) => allowedViews.includes(t.role)).map((t) => <Link key={t.role} href={t.href} className="px-3 py-1 rounded-md text-xs font-semibold" style={{ background: activeTab === t.role ? "#fff" : "transparent", color: activeTab === t.role ? "#14213D" : "#6B7280", boxShadow: activeTab === t.role ? "0 1px 3px rgba(0,0,0,0.08)" : "none" }}>{t.label}</Link>)}
              </div>
            )}
            <NotificationBell userId={session?.userId} ownerName={session?.user?.name ?? undefined} />
            <button onClick={() => { window.location.href = "/api/auth/federated-logout"; }} className="rounded-full flex items-center justify-center text-white" style={{ width: 32, height: 32, background: "#14213D" }} title="ออกจากระบบ" aria-label="ออกจากระบบ"><LogOut size={14} /></button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto min-w-0">
          {/* Rendered once here (not per-page) so every current and future
              page under the employee nav gets it automatically — moved out
              of certificates/dashboard/catalog, which each used to import
              and render this independently and could silently forget it. */}
          {effectiveUser.isPreviewing && effectiveUser.previewContext && (
            <div className="px-4 md:px-8 pt-6 max-w-6xl mx-auto">
              <EmployeePreviewBanner
                employees={effectiveUser.employees}
                selected={effectiveUser.selected}
                onChange={effectiveUser.setSelected}
                previewContext={effectiveUser.previewContext}
                onExit={() => {
                  // Clearing the selection alone leaves the viewer sitting on
                  // whatever employee-tab page (e.g. /dashboard, /catalog)
                  // they were previewing from — activeTab is derived purely
                  // from pathname, so without navigating back the "exit
                  // view-as" click looked like it did nothing. Route back to
                  // wherever this viewer actually came from: admin → /admin
                  // (same as clicking the "แอดมิน" role tab), manager → their
                  // own /manager section (a plain manager has no /admin
                  // access at all, so sending them there would just be wrong).
                  effectiveUser.setSelected(null);
                  router.push(isAdmin ? "/admin" : "/manager");
                }}
              />
            </div>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}
