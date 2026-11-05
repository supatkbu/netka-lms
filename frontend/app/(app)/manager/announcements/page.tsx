"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { Megaphone, Send } from "lucide-react";
import { api, Announcement } from "@/lib/api";

// ประกาศ/ข่าวสารที่หัวหน้างานส่งถึงทีมตัวเองโดยตรง — ปิด gap ที่เดิมมีแต่
// feedback แบบ 1-ต่อ-1 (profile/feedback.entity.ts) ไม่มีช่องทาง broadcast
export default function ManagerAnnouncementsPage() {
  const { data: session } = useSession();
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sent, setSent] = useState<Announcement | null>(null);

  const load = () => {
    setLoading(true);
    api.announcements
      .mine()
      .then(setAnnouncements)
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const handleSend = async () => {
    if (!title.trim() || !body.trim()) return;
    setSending(true);
    setSendError(null);
    setSent(null);
    try {
      const created = await api.announcements.create(title.trim(), body.trim(), session?.user?.name ?? undefined);
      setSent(created);
      setTitle("");
      setBody("");
      load();
    } catch (err: any) {
      setSendError(err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="p-8 max-w-2xl mx-auto">
      <div className="flex items-center gap-2 mb-1">
        <Megaphone size={20} className="text-teal" />
        <div className="text-xl font-bold text-ink">ประกาศ / ข่าวสารถึงทีม</div>
      </div>
      <div className="text-[12.5px] text-muted mb-6">ส่งถึงลูกทีมที่ขึ้นตรงกับบัญชีของคุณทุกคน — ขึ้นแจ้งเตือน (กระดิ่ง) ให้แต่ละคนทันที (ถ้ายังไม่มีลูกทีมจะส่งไม่ได้)</div>

      <div className="rounded-xl border border-gray-200 p-4 mb-6">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="หัวข้อประกาศ"
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] mb-2"
        />
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={4}
          placeholder="เนื้อหาประกาศ"
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] mb-2"
        />
        {sendError && <div className="text-[12px] text-red mb-2">{sendError}</div>}
        {sent && (
          <div className="text-[12px] text-teal mb-2">
            ส่งประกาศ "{sent.title}" ถึงลูกทีม {sent.recipientCount} คนแล้ว
          </div>
        )}
        <button
          onClick={handleSend}
          disabled={sending || !title.trim() || !body.trim()}
          className="flex items-center gap-1.5 rounded-lg px-4 py-2 bg-primary text-primary-fg text-[12.5px] font-semibold disabled:opacity-50"
        >
          <Send size={13} /> {sending ? "กำลังส่ง..." : "ส่งประกาศ"}
        </button>
      </div>

      <div className="text-[13px] font-semibold text-ink mb-2">ประวัติที่เคยส่ง</div>
      {loading && <div className="text-[12.5px] text-muted">กำลังโหลด...</div>}
      {!loading && announcements.length === 0 && <div className="text-[12.5px] text-muted">ยังไม่เคยส่งประกาศ</div>}
      {announcements.map((a) => (
        <div key={a.announcementId} className="rounded-xl border border-gray-200 p-4 mb-2">
          <div className="text-[13px] font-semibold text-ink">{a.title}</div>
          <div className="text-[12.5px] text-ink mt-1 whitespace-pre-wrap">{a.body}</div>
          <div className="text-[11px] text-muted mt-2">
            {a.recipientCount > 0 ? `ถึงลูกทีม ${a.recipientCount} คน` : "ไม่มีผู้รับ (ส่งตอนยังไม่มีลูกทีม)"} — {a.createdAt ? new Date(a.createdAt).toLocaleString("th-TH") : ""}
          </div>
        </div>
      ))}
    </div>
  );
}
