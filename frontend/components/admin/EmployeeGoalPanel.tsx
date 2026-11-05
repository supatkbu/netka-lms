"use client";

import { useEffect, useState } from "react";
import { Target } from "lucide-react";
import { api, UserGoal } from "@/lib/api";

// Admin override for UserGoal (quarterly goal / weekly hours target) —
// previously self-only in practice (no admin path existed at all, and the
// route itself had zero role restriction). Reuses the exact same
// GET/PUT /profile/:userId/goal endpoints the employee dashboard uses.
export function EmployeeGoalPanel() {
  const [userId, setUserId] = useState("");
  const [people, setPeople] = useState<{ userId: string; userDisplayName?: string }[]>([]);
  useEffect(() => {
    api.team.listEmployees().then(setPeople);
  }, []);
  const [loading, setLoading] = useState(false);
  const [goal, setGoal] = useState<UserGoal | null>(null);
  const [quarterlyGoalText, setQuarterlyGoalText] = useState("");
  const [weeklyHoursGoal, setWeeklyHoursGoal] = useState(5);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const load = async () => {
    if (!userId.trim()) return;
    setLoading(true);
    setResult(null);
    try {
      const g = await api.profile.getGoal(userId.trim());
      setGoal(g);
      setQuarterlyGoalText(g.quarterlyGoalText ?? "");
      setWeeklyHoursGoal(g.weeklyHoursGoal ?? 5);
    } catch (err: any) {
      setResult(`โหลดไม่สำเร็จ: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const save = async () => {
    if (!userId.trim()) return;
    setSaving(true);
    setResult(null);
    try {
      await api.profile.setGoal(userId.trim(), { quarterlyGoalText: quarterlyGoalText.trim() || undefined, weeklyHoursGoal });
      setResult("บันทึกเป้าหมายแล้ว");
    } catch (err: any) {
      setResult(`บันทึกไม่สำเร็จ: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-6 mt-8">
      <div className="flex items-center gap-2 mb-4">
        <Target size={18} className="text-teal" />
        <span className="text-[14px] font-bold text-ink">แก้ไขเป้าหมายพนักงาน</span>
      </div>
      <p className="text-[12px] text-muted mb-4">แก้ไขเป้าหมายรายไตรมาสและชั่วโมงเรียนต่อสัปดาห์แทนพนักงานคนนี้</p>
      <div className="flex gap-3 items-end flex-wrap mb-4">
        <div>
          <label className="text-xs font-semibold text-ink block mb-1">User ID (พนักงาน)</label>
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
          {loading ? "กำลังโหลด..." : "โหลดเป้าหมายปัจจุบัน"}
        </button>
      </div>

      {goal && (
        <div className="flex gap-3 items-end flex-wrap">
          <div>
            <label className="text-xs font-semibold text-ink block mb-1">เป้าหมายรายไตรมาส</label>
            <input
              value={quarterlyGoalText}
              onChange={(e) => setQuarterlyGoalText(e.target.value)}
              placeholder="เช่น เรียนให้ครบ 3 รายวิชา"
              className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
              style={{ width: 320 }}
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-ink block mb-1">ชั่วโมงเรียนต่อสัปดาห์</label>
            <input
              type="number"
              min={0}
              value={weeklyHoursGoal}
              onChange={(e) => setWeeklyHoursGoal(Number(e.target.value))}
              className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
              style={{ width: 140 }}
            />
          </div>
          <button
            onClick={save}
            disabled={saving}
            className="rounded-lg px-4 py-2 bg-primary text-primary-fg text-[13px] font-semibold disabled:opacity-50"
          >
            {saving ? "กำลังบันทึก..." : "บันทึก"}
          </button>
        </div>
      )}
      {result && <p className="text-xs text-muted mt-3">{result}</p>}
    </div>
  );
}
