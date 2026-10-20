"use client";

import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowUpCircle,
  AtSign,
  Award,
  Bell,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  HelpCircle,
  Hourglass,
  Megaphone,
  MessageSquare,
  Rss,
  ShieldAlert,
  Timer,
  UserCheck,
  Users,
  XCircle,
} from "lucide-react";
import { api, Notification } from "@/lib/api";

const ICON_BY_TYPE = {
  due_soon: Clock,
  overdue: AlertCircle,
  manager_overdue: Users,
  course_assigned: BookOpen,
  discussion_reply: MessageSquare,
  discussion_mention: AtSign,
  discussion_verified: CheckCircle2,
  discussion_more_info_requested: HelpCircle,
  discussion_followed_product_new_topic: Rss,
  discussion_sla_breach: Timer,
  discussion_kb_promoted: Award,
  discussion_content_moderated: ShieldAlert,
  announcement: Megaphone,
  // Workflow 28 ("การประเมินโดยหัวหน้า") — พนักงานเรียนจบหลักสูตร, รอหัวหน้าเปิด Manager Assessment
  course_completed_manager: UserCheck,
  // Workflow 30 ("Content Review") — มีวิชาส่งมาให้ตรวจ / ผล Review ออกแล้ว
  content_review_requested: ClipboardCheck,
  content_review_result: ClipboardCheck,
  // Workflow 29 ("การออก Certificate") ขั้นตอน "แจ้งผู้เรียน"
  certificate_issued: Award,
  // Onsite Training Sessions (ONSITE_TRAINING_SESSION_DESIGN.md §4.3)
  training_session_booked: CalendarClock,
  training_session_waitlisted: Hourglass,
  training_session_promoted: ArrowUpCircle,
  training_session_cancelled: XCircle,
} as const;

export function NotificationBell({ userId: suppliedUserId, ownerName }: { userId?: string; ownerName?: string }) {
  const { data: session } = useSession();
  const router = useRouter();
  const userId = suppliedUserId ?? session?.userId;
  const notificationOwner = ownerName ?? session?.user?.name ?? "ผู้ใช้ปัจจุบัน";
  const [items, setItems] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  const load = () => {
    if (!userId) return;
    api.notifications.forUser(userId).then((res) => {
      setItems(res.items);
      setUnreadCount(res.unreadCount);
    });
  };

  useEffect(load, [userId]);

  useEffect(() => {
    if (!open) return;
    const onClickOutside = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [open]);

  const handleOpen = () => {
    setOpen((o) => !o);
    if (!open) load();
  };

  // Discussion now has a separate copy per role zone (/discussion,
  // /manager/discussion, /executive/discussion, /admin/discussion) — a
  // notification click must land in the viewer's own zone, not always the
  // bare employee route, or non-employees would 404/bounce via middleware.
  const discussionBasePath = () => {
    const roles = session?.roles ?? [];
    if (roles.includes("admin")) return "/admin/discussion";
    if (roles.includes("executive")) return "/executive/discussion";
    if (roles.includes("manager")) return "/manager/discussion";
    return "/discussion";
  };

  const handleItemClick = async (n: Notification) => {
    if (!n.read) {
      await api.notifications.markRead(n.notificationId);
      setItems((cur) => cur.map((x) => (x.notificationId === n.notificationId ? { ...x, read: true } : x)));
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    if (n.topicId) {
      setOpen(false);
      router.push(`${discussionBasePath()}/${n.topicId}`);
    } else if (n.type === "course_completed_manager") {
      // ผู้รับคือหัวหน้างาน (ดู NotificationsService.notifyManagerCourseCompleted)
      // — /learning/:courseId เป็นหน้าของ "ผู้เรียน" เอง ไม่ใช่ที่เปิด Manager
      // Assessment ได้ ต้องไปหน้าทีมแทน (Workflow 28 ขั้นตอน 3 "หัวหน้าเปิด
      // Manager Assessment")
      setOpen(false);
      router.push("/manager");
    } else if ((n.type === "content_review_requested" || n.type === "content_review_result") && n.courseId) {
      // Workflow 30 ("Content Review") — พาไปตรง step "ตรวจสอบเนื้อหา" ของ
      // course-authoring wizard พร้อม courseId ที่เกี่ยวข้อง (ดู
      // app/(app)/admin/new-course/page.tsx's ?courseId=&step=review deep link)
      setOpen(false);
      router.push(`/admin/new-course?courseId=${n.courseId}&step=review`);
    } else if (n.courseId) {
      // due_soon/overdue/course_assigned all carry courseId — previously
      // none of them navigated anywhere on click.
      setOpen(false);
      router.push(`/learning/${n.courseId}`);
    }
  };

  return (
    <div ref={boxRef} className="relative">
      <button onClick={handleOpen} className="relative" aria-expanded={open} aria-label={`การแจ้งเตือนของ ${notificationOwner}${unreadCount > 0 ? ` ${unreadCount} รายการที่ยังไม่ได้อ่าน` : " ไม่มีรายการที่ยังไม่ได้อ่าน"}`}>
        <Bell size={19} className="text-gray-700" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 -right-1.5 rounded-full bg-primary-solid text-white text-[10px] font-bold flex items-center justify-center"
            style={{ minWidth: 16, height: 16, padding: "0 3px" }}
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-8 w-80 rounded-xl border border-gray-200 bg-white shadow-lg z-50 max-h-96 overflow-y-auto">
          <div className="px-4 py-3 border-b border-gray-100 text-[13px] font-bold text-ink">การแจ้งเตือนของ {notificationOwner}</div>
          {items.length === 0 ? (
            <div className="px-4 py-6 text-[12px] text-muted text-center">ไม่มีการแจ้งเตือน</div>
          ) : (
            items.map((n) => {
              const Icon = ICON_BY_TYPE[n.type];
              return (
                <button
                  key={n.notificationId}
                  onClick={() => handleItemClick(n)}
                  className={`w-full text-left px-4 py-2.5 border-b border-gray-50 flex items-start gap-2.5 hover:bg-gray-50 ${
                    n.read ? "opacity-60" : ""
                  }`}
                >
                  <Icon size={14} className={n.type === "overdue" ? "text-red mt-0.5" : "text-teal mt-0.5"} />
                  <div className="min-w-0">
                    <div className="text-[12px] text-ink leading-snug">{n.message}</div>
                    <div className="text-[10.5px] text-muted mt-0.5">
                      {new Date(n.createdAt).toLocaleDateString("th-TH")}
                    </div>
                  </div>
                  {!n.read && <span className="w-2 h-2 rounded-full bg-ok shrink-0 mt-1 ml-auto" />}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
