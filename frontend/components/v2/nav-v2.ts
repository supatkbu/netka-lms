import {
  LayoutGrid, ListChecks, Users, Layers, FileQuestion, CalendarClock, UserCog, ClipboardList,
  FlaskConical, GraduationCap, RefreshCw, Sliders, Target, Sparkles, ShieldCheck, Eye, Award,
  MessageCircle, ShieldAlert, Settings, FileBarChart,
} from "lucide-react";
import type { NavGroup, NavLeaf, NavSub } from "@/components/ui/SidebarNav";
import type { AdminOverview } from "@/lib/api";
import type { Role } from "@/lib/role";

// Redesign v2 navigation (spec §2, §6). Every href must resolve to an existing
// page: components/v2/nav-v2.routes.test.ts checks that for all roles.

export type TopNavLink = { label: string; href: string };
export type TopNavItem = { label: string; href?: string; children?: TopNavLink[] };

export const TOP_NAV_V2: Record<Exclude<Role, "admin">, TopNavItem[]> = {
  employee: [
    { label: "หน้าหลัก", href: "/dashboard" },
    { label: "คลังรายวิชา", href: "/catalog" },
    { label: "ทักษะของฉัน", href: "/skills" },
    { label: "ชุมชนถาม-ตอบ", href: "/discussion" },
    { label: "ใบประกาศ", href: "/certificates" },
  ],
  manager: [
    { label: "ภาพรวมทีม", href: "/manager" },
    { label: "สมาชิก", href: "/manager/members" },
    { label: "ทักษะทีม", href: "/manager/skills" },
    {
      label: "พัฒนาคน",
      children: [
        { label: "โค้ชชิ่งและฟีดแบ็ก", href: "/manager/coaching" },
        { label: "ตรวจงานปฏิบัติของทีม", href: "/manager/practical-review" },
        { label: "แผนพัฒนา", href: "/manager/idp" },
        { label: "ประกาศถึงทีม", href: "/manager/announcements" },
        { label: "รายงานและส่งออก", href: "/manager/reports" },
      ],
    },
    {
      label: "ชุมชน",
      children: [
        { label: "กระดานสนทนา", href: "/manager/discussion" },
        { label: "ข้อมูลเชิงลึก", href: "/manager/discussion-dashboard" },
      ],
    },
  ],
  executive: [
    { label: "ภาพรวมองค์กร", href: "/executive" },
    { label: "แผนกและทีม", href: "/executive/department-insights" },
    { label: "ทักษะองค์กร", href: "/executive/skills" },
    { label: "รายวิชา", href: "/executive/learning-overview" },
    {
      label: "รายงาน",
      children: [
        { label: "รายงานผู้บริหาร", href: "/executive/reports" },
        { label: "กระดานสนทนา", href: "/executive/discussion" },
        { label: "ข้อมูลเชิงลึกกระดานสนทนา", href: "/executive/discussion-insights" },
      ],
    },
  ],
};

export function flattenTopNav(items: TopNavItem[]): TopNavLink[] {
  return items.flatMap((i) => (i.children ? i.children : i.href ? [{ label: i.label, href: i.href }] : []));
}

/** Longest-prefix match so /manager/members/123 highlights "สมาชิก" and /manager only on /manager. */
export function findActiveTopNav(items: TopNavItem[], pathname: string | null | undefined): string | undefined {
  return flattenTopNav(items)
    .filter((l) => pathname === l.href || pathname?.startsWith(l.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

// Admin keeps a sidebar, regrouped into 7 sections (spec §6). Routes not yet
// folded into tabs/buttons of another page stay listed (marked in the label's
// position, not hidden) so nothing becomes unreachable.
export const ADMIN_NAV_V2: NavGroup[] = [
  {
    group: "ภาพรวม",
    items: [
      { href: "/admin", label: "งานวันนี้", icon: LayoutGrid },
      { href: "/admin/reports", label: "รายงานและ Analytics", icon: FileBarChart },
    ],
  },
  {
    group: "หลักสูตร",
    items: [
      { href: "/admin/courses", label: "รายวิชา", icon: ListChecks },
      { href: "/admin/programs", label: "Program และ Track", icon: Layers },
      { href: "/admin/question-bank", label: "คลังคำถาม", icon: FileQuestion },
      { href: "/admin/training-sessions", label: "รอบอบรม (Onsite/Blended)", icon: CalendarClock },
    ],
  },
  {
    group: "ผู้เรียน",
    items: [
      { href: "/admin/assign-course", label: "มอบหมายรายวิชา", icon: UserCog },
      { href: "/admin/enrollment-requests", label: "คำขอลงทะเบียน", icon: ClipboardList },
      { href: "/admin/practical-review", label: "ตรวจงานปฏิบัติ", icon: FlaskConical },
      { href: "/admin/learning-results", label: "ผลการเรียนและผลสอบ", icon: GraduationCap },
      { href: "/admin/certificate-approvals", label: "อนุมัติใบประกาศ", icon: Award },
      { href: "/admin/reset-progress", label: "รีเซ็ตความคืบหน้า", icon: RefreshCw },
    ],
  },
  {
    group: "ทักษะ",
    items: [
      { href: "/admin/skill-mapping", label: "Competency Framework", icon: Sliders },
      { href: "/admin/skill-targets", label: "เป้าหมายตามตำแหน่ง", icon: Target },
      { href: "/admin/skill-workspace", label: "ผลทักษะพนักงาน", icon: Sparkles },
      { href: "/admin/so-skill-assessment", label: "ผลทักษะ", icon: FileBarChart },
    ],
  },
  {
    group: "คนและสิทธิ์",
    items: [
      { href: "/admin/users", label: "ผู้ใช้และองค์กร", icon: Users },
      { href: "/admin/permissions", label: "สิทธิ์และบทบาท", icon: ShieldCheck },
      { href: "/admin/pdpa-requests", label: "คำขอ PDPA", icon: ShieldCheck },
      { href: "/admin/impersonation-log", label: "บันทึกการดูแทนผู้ใช้", icon: Eye },
    ],
  },
  {
    group: "ชุมชน",
    items: [
      { href: "/admin/discussion", label: "กระทู้และหมวดหมู่", icon: MessageCircle },
      { href: "/admin/discussion-moderation", label: "การรายงานและระงับสิทธิ์", icon: ShieldAlert },
    ],
  },
  {
    group: "ระบบ",
    items: [{ href: "/admin/settings", label: "ตั้งค่าระบบ", icon: Settings }],
  },
];

const isSub = (n: NavLeaf | NavSub): n is NavSub => "items" in n;

/** Adds open-work counts from GET /admin/overview to the admin sidebar. Overdue people and
 *  topics past SLA are urgent (red); everything else is an ordinary count. */
export function withAdminBadges(groups: NavGroup[], overview: AdminOverview | null): NavGroup[] {
  if (!overview) return groups;
  const q = overview.queue;
  const byHref: Record<string, { count: number; urgent?: boolean }> = {
    "/admin/learning-results": { count: q.overduePeople, urgent: true },
    "/admin/pdpa-requests": { count: q.pendingPdpaRequests, urgent: true },
    "/admin/discussion": { count: q.topicsOverSla, urgent: true },
    "/admin/enrollment-requests": { count: q.pendingEnrollmentRequests },
    "/admin/practical-review": { count: q.practicalToReview },
    "/admin/assign-course": { count: q.usersWithoutCourses },
    "/admin/courses": { count: q.draftCourses },
  };
  const add = (l: NavLeaf): NavLeaf => (byHref[l.href] ? { ...l, badge: byHref[l.href] } : l);
  return groups.map((g) => ({ ...g, items: g.items.map((n) => (isSub(n) ? { ...n, items: n.items.map(add) } : add(n))) }));
}

/** Every admin page, for the Ctrl+K palette (module constant so the palette's memo stays stable). */
export const ADMIN_PALETTE_MENU: { label: string; href: string; group?: string }[] = [
  ...ADMIN_NAV_V2.flatMap((g) =>
    g.items.filter((n): n is NavLeaf => !isSub(n)).map((l) => ({ label: l.label, href: l.href, group: g.group })),
  ),
  // Pages folded into another page (tabs / a button) are still found by search.
  { label: "Learning Track", href: "/admin/learning-tracks", group: "หลักสูตร" },
  { label: "นำเข้าผู้ใช้ (CSV)", href: "/admin/users/bulk-import", group: "คนและสิทธิ์" },
  { label: "ข้อมูลเชิงลึกกระทู้", href: "/admin/discussion-insights", group: "ชุมชน" },
];
