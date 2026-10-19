"use client";

import { useEffect, useMemo, useState } from "react";
import { MessageSquare, Pencil, Trash2 } from "lucide-react";
import { api, FeedbackNote } from "@/lib/api";

// Admin override for FeedbackNote — previously write-once (create only, no
// edit/delete existed for ANYONE including the original author). This adds
// genuinely new capability, admin-only, for correcting or removing a note.
export function EmployeeFeedbackPanel() {
  const [userId, setUserId] = useState("");
  const [notes, setNotes] = useState<FeedbackNote[] | null>(null);
  // Recipient can be an employee or a manager (per this panel's own
  // description below) — union of both real lists, deduped.
  const [employees, setEmployees] = useState<{ userId: string; userDisplayName?: string }[]>([]);
  const [managers, setManagers] = useState<{ managerId: string; managerDisplayName?: string }[]>([]);
  useEffect(() => {
    api.team.listEmployees().then(setEmployees);
    api.team.listManagers().then(setManagers);
  }, []);
  const people = useMemo(() => {
    const byId = new Map<string, string | undefined>();
    for (const e of employees) byId.set(e.userId, e.userDisplayName);
    for (const m of managers) byId.set(m.managerId, m.managerDisplayName);
    return Array.from(byId.entries()).map(([userId, userDisplayName]) => ({ userId, userDisplayName }));
  }, [employees, managers]);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const [newText, setNewText] = useState("");
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [saving, setSaving] = useState(false);

  const load = async () => {
    if (!userId.trim()) return;
    setLoading(true);
    setResult(null);
    try {
      setNotes(await api.profile.listFeedback(userId.trim()));
    } catch (err: any) {
      setResult(`โหลดไม่สำเร็จ: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const create = async () => {
    if (!userId.trim() || !newText.trim()) return;
    setCreating(true);
    setResult(null);
    try {
      await api.profile.createFeedback({ authorId: "admin", authorRole: "manager", recipientId: userId.trim(), text: newText.trim() });
      setNewText("");
      await load();
      setResult("บันทึก Feedback แล้ว");
    } catch (err: any) {
      setResult(`บันทึกไม่สำเร็จ: ${err.message}`);
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (note: FeedbackNote) => {
    setEditingId(note.feedbackId);
    setEditText(note.text);
  };

  const saveEdit = async () => {
    if (!editingId) return;
    setSaving(true);
    setResult(null);
    try {
      await api.profile.updateFeedback(editingId, editText.trim());
      setEditingId(null);
      await load();
    } catch (err: any) {
      setResult(`แก้ไขไม่สำเร็จ: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (feedbackId: string) => {
    if (!window.confirm("ลบ Feedback นี้ถาวร?")) return;
    setResult(null);
    try {
      await api.profile.deleteFeedback(feedbackId);
      await load();
    } catch (err: any) {
      setResult(`ลบไม่สำเร็จ: ${err.message}`);
    }
  };

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-6 mt-8">
      <div className="flex items-center gap-2 mb-4">
        <MessageSquare size={18} className="text-teal" />
        <span className="text-[14px] font-bold text-ink">จัดการ Feedback แทนพนักงาน/หัวหน้างาน</span>
      </div>
      <p className="text-[12px] text-muted mb-4">ดู แก้ไข หรือลบบันทึก Feedback ที่ให้กับพนักงานหรือหัวหน้างานคนใดก็ได้</p>
      <div className="flex gap-3 items-end flex-wrap mb-4">
        <div>
          <label className="text-xs font-semibold text-ink block mb-1">User ID (ผู้รับ Feedback)</label>
          <select
            value={people.some((p) => p.userId === userId) ? userId : ""}
            onChange={(e) => e.target.value && setUserId(e.target.value)}
            className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] mb-1.5"
            style={{ width: 320 }}
          >
            <option value="">— เลือกจากรายชื่อที่มี —</option>
            {people.map((p) => (
              <option key={p.userId} value={p.userId}>
                {p.userDisplayName ?? p.userId}
              </option>
            ))}
          </select>
          <input
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            placeholder="หรือพิมพ์ user id เอง"
            className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
            style={{ width: 320 }}
          />
        </div>
        <button
          onClick={load}
          disabled={loading || !userId.trim()}
          className="rounded-lg px-4 py-2 border border-gray-200 text-[13px] font-semibold disabled:opacity-50"
        >
          {loading ? "กำลังโหลด..." : "โหลด Feedback"}
        </button>
      </div>

      {notes && (
        <>
          {notes.length === 0 ? (
            <div className="text-[12px] text-muted mb-4">ยังไม่มี Feedback สำหรับผู้ใช้นี้</div>
          ) : (
            <div className="flex flex-col gap-2 mb-4">
              {notes.map((note) => (
                <div key={note.feedbackId} className="rounded-lg border border-gray-100 px-3 py-2">
                  {editingId === note.feedbackId ? (
                    <div className="flex flex-col gap-2">
                      <textarea
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        className="rounded-lg border border-gray-200 px-3 py-2 text-[12.5px] w-full"
                        rows={2}
                      />
                      <div className="flex gap-2">
                        <button onClick={saveEdit} disabled={saving} className="rounded-lg px-3 py-1.5 bg-primary text-primary-fg text-[11.5px] font-semibold disabled:opacity-50">
                          {saving ? "กำลังบันทึก..." : "บันทึก"}
                        </button>
                        <button onClick={() => setEditingId(null)} className="rounded-lg px-3 py-1.5 border border-gray-200 text-[11.5px] font-semibold">
                          ยกเลิก
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-[11px] text-muted mb-1">
                          {note.authorDisplayName ?? note.authorId} ({note.authorRole === "manager" ? "หัวหน้างาน" : "Mentor"}) ·{" "}
                          {new Date(note.createdAt).toLocaleDateString("th-TH")}
                        </div>
                        <div className="text-[12.5px] text-ink">{note.text}</div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button onClick={() => startEdit(note)} className="rounded-lg p-1.5 hover:bg-gray-100" aria-label="แก้ไข Feedback">
                          <Pencil size={14} className="text-muted" />
                        </button>
                        <button onClick={() => remove(note.feedbackId)} className="rounded-lg p-1.5 hover:bg-gray-100" aria-label="ลบ Feedback">
                          <Trash2 size={14} className="text-red" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-3 items-end flex-wrap border-t border-gray-100 pt-4">
            <div className="flex-1" style={{ minWidth: 280 }}>
              <label className="text-xs font-semibold text-ink block mb-1">Feedback ใหม่ (ในนามแอดมิน)</label>
              <textarea
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
                rows={2}
                placeholder="พิมพ์ข้อความ Feedback..."
              />
            </div>
            <button
              onClick={create}
              disabled={creating || !newText.trim()}
              className="rounded-lg px-4 py-2 bg-primary text-primary-fg text-[13px] font-semibold disabled:opacity-50"
            >
              {creating ? "กำลังส่ง..." : "ส่ง Feedback"}
            </button>
          </div>
        </>
      )}
      {result && <p className="text-xs text-muted mt-3">{result}</p>}
    </div>
  );
}
