"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { MessageSquare } from "lucide-react";
import { api, FeedbackNote, TeamDashboardSummary } from "@/lib/api";
import { ManagerPreviewBanner } from "@/components/ui/ManagerPreviewBanner";
import { useEffectiveManagerId } from "@/lib/useEffectiveManagerId";
import { safeDisplayName } from "@/lib/displayName";

type TeamFeedback = FeedbackNote & { recipientDisplayName?: string };

// Real FeedbackNote history (backend/src/profile) — the same composer that
// used to live inline on the Team Dashboard page, now its own page with a
// real history list alongside it (previously only the employee-facing
// /path page could see past feedback; a manager had no way to review what
// they'd already said).
export default function CoachingFeedbackPage() {
  const { data: session } = useSession();
  const { managerId, isPreviewing, managers, selected, setSelected } = useEffectiveManagerId();

  const [feedback, setFeedback] = useState<TeamFeedback[]>([]);
  const [members, setMembers] = useState<TeamDashboardSummary["members"]>([]);
  const [loading, setLoading] = useState(true);

  const [targetId, setTargetId] = useState("");
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const load = () => {
    if (!managerId) return;
    setLoading(true);
    Promise.all([api.profile.listFeedbackForTeam(managerId), api.team.getDashboard(managerId, "all")])
      .then(([fb, dash]) => {
        setFeedback(fb);
        setMembers(dash.members);
      })
      .finally(() => setLoading(false));
  };
  useEffect(load, [managerId]);

  const submit = async () => {
    if (!managerId || !targetId || !text.trim()) return;
    setSaving(true);
    setResult(null);
    try {
      const target = members.find((m) => m.userId === targetId);
      await api.profile.createFeedback({
        authorId: managerId,
        authorDisplayName: session?.user?.name ?? undefined,
        authorRole: "manager",
        recipientId: targetId,
        text: text.trim(),
      });
      setResult(`ส่งฟีดแบ็กถึง ${safeDisplayName(target?.userDisplayName)} แล้ว`);
      setText("");
      load();
    } catch (err: any) {
      setResult(`ไม่สำเร็จ: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  if (!managerId || loading) return <div className="p-8 text-sm text-muted">กำลังโหลด...</div>;

  return (
    <div className="p-8 max-w-4xl mx-auto">
      {isPreviewing && <ManagerPreviewBanner managers={managers} selected={selected} onChange={setSelected} />}
      <h1 className="font-bold text-2xl text-ink mb-1">โค้ชชิ่งและฟีดแบ็ก</h1>
      <p className="text-[13px] text-muted mb-5">ส่งฟีดแบ็กและดูประวัติฟีดแบ็กที่เคยให้กับสมาชิกในทีม</p>

      <div className="rounded-2xl border border-gray-200 bg-white p-5 mb-6">
        <div className="text-[13.5px] font-bold text-ink mb-3">ให้ฟีดแบ็กใหม่</div>
        <div className="flex gap-2 flex-wrap items-end">
          <div>
            <label className="text-[11px] font-semibold text-ink block mb-1">พนักงาน</label>
            <select value={targetId} onChange={(e) => setTargetId(e.target.value)} className="rounded-lg border border-gray-200 px-2 py-1.5 text-[12.5px]" style={{ width: 200 }}>
              <option value="">เลือกพนักงาน...</option>
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>{safeDisplayName(m.userDisplayName)}</option>
              ))}
            </select>
          </div>
          <div className="flex-1" style={{ minWidth: 260 }}>
            <label className="text-[11px] font-semibold text-ink block mb-1">ข้อความฟีดแบ็ก</label>
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="เช่น ทำงานได้ดีในโปรเจกต์ล่าสุด ควรพัฒนาด้าน..."
              className="w-full rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px]"
            />
          </div>
          <button onClick={submit} disabled={saving || !targetId || !text.trim()} className="rounded-lg px-4 py-2 bg-teal text-white text-[12.5px] font-bold disabled:opacity-50">
            {saving ? "กำลังบันทึก..." : "บันทึก"}
          </button>
        </div>
        {result && <p className="text-[12px] text-muted mt-2">{result}</p>}
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white p-5">
        <div className="flex items-center gap-2 mb-3">
          <MessageSquare size={16} className="text-teal" />
          <span className="text-[13.5px] font-bold text-ink">ประวัติฟีดแบ็ก ({feedback.length})</span>
        </div>
        <div className="flex flex-col gap-3 overflow-y-auto pr-1" style={{ maxHeight: 480 }}>
          {feedback.map((f) => (
            <div key={f.feedbackId} className="rounded-lg bg-[#F5F6F8] px-4 py-3">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[12.5px] font-semibold text-ink">ถึง {safeDisplayName(f.recipientDisplayName)}</span>
                <span className="text-[11px] text-muted">{new Date(f.createdAt).toLocaleString("th-TH")}</span>
              </div>
              <p className="text-[12.5px] text-ink mb-1.5">{f.text}</p>
              {/* Real two-way status — the recipient must click "ยอมรับ" on
                  their own /path page (see ProfileService.acknowledgeFeedback);
                  this isn't assumed just because the note was sent. */}
              {f.acknowledged ? (
                <span className="text-[10.5px] font-semibold text-teal">
                  ✓ พนักงานรับทราบแล้ว {f.acknowledgedAt && `(${new Date(f.acknowledgedAt).toLocaleDateString("th-TH")})`}
                </span>
              ) : (
                <span className="text-[10.5px] font-semibold text-amber">ยังไม่ได้รับการยืนยันจากพนักงาน</span>
              )}
            </div>
          ))}
          {feedback.length === 0 && <div className="text-[12.5px] text-muted text-center py-6">ยังไม่มีประวัติฟีดแบ็ก</div>}
        </div>
      </div>
    </div>
  );
}
