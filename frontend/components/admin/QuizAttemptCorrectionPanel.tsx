"use client";

import { useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { api, Course, QuizAttemptRecord } from "@/lib/api";
import { courseLabel } from "@/lib/course-name";

// Admin-only quiz attempt correction — previously no edit path existed for
// anyone (attempt rows were only ever created by a real submit()). Backend
// re-derives pass/fail and re-applies the same enrollment/certificate
// consequences a real submit() would (see quiz.service.ts's correctAttempt),
// so this isn't just editing a number on a report.
export function QuizAttemptCorrectionPanel({ courses }: { courses: Course[] }) {
  const [userId, setUserId] = useState("");
  const [courseId, setCourseId] = useState("");
  const [attempts, setAttempts] = useState<QuizAttemptRecord[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editScore, setEditScore] = useState(0);
  const [editPassed, setEditPassed] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    if (!userId.trim() || !courseId) return;
    setLoading(true);
    setResult(null);
    try {
      setAttempts(await api.quizAttempts.forUserCourse(userId.trim(), courseId));
    } catch (err: any) {
      setResult(`โหลดไม่สำเร็จ: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const startEdit = (a: QuizAttemptRecord) => {
    setEditingId(a.quizAttemptId);
    setEditScore(a.score);
    setEditPassed(a.passed);
  };

  const saveEdit = async () => {
    if (!editingId) return;
    setSaving(true);
    setResult(null);
    try {
      await api.quizAttempts.correct(editingId, { score: editScore, passed: editPassed });
      setEditingId(null);
      await load();
      setResult("แก้ไขคะแนนแล้ว — สถานะรายวิชาและใบประกาศนียบัตร (ถ้ามี) ถูกปรับให้ตรงกับผลใหม่แล้ว");
    } catch (err: any) {
      setResult(`แก้ไขไม่สำเร็จ: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-6 mt-8">
      <div className="flex items-center gap-2 mb-4">
        <ClipboardCheck size={18} className="text-teal" />
        <span className="text-[14px] font-bold text-ink">แก้ไขคะแนนแบบทดสอบ</span>
      </div>
      <p className="text-[12px] text-muted mb-4">
        แก้ไขคะแนน/ผลการทดสอบของผู้เรียนย้อนหลัง (เช่น กรณีตรวจให้คะแนนผิดพลาด) — ระบบจะปรับสถานะรายวิชาและออกใบประกาศนียบัตรให้ตรงกับผลที่แก้ไขโดยอัตโนมัติ
      </p>
      <div className="flex gap-3 items-end flex-wrap mb-4">
        <div>
          <label className="text-xs font-semibold text-ink block mb-1">User ID (ผู้เรียน)</label>
          <input
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            placeholder="Keycloak user id"
            className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
            style={{ width: 280 }}
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-ink block mb-1">รายวิชา</label>
          <select
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
            className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
            style={{ width: 320 }}
          >
            <option value="">— เลือกรายวิชา —</option>
            {courses.map((c) => (
              <option key={c.courseId} value={c.courseId}>
                {courseLabel(c)}
              </option>
            ))}
          </select>
        </div>
        <button
          onClick={load}
          disabled={loading || !userId.trim() || !courseId}
          className="rounded-lg px-4 py-2 border border-gray-200 text-[13px] font-semibold disabled:opacity-50"
        >
          {loading ? "กำลังโหลด..." : "โหลดประวัติการทำแบบทดสอบ"}
        </button>
      </div>

      {attempts && (
        <>
          {attempts.length === 0 ? (
            <div className="text-[12px] text-muted">ยังไม่มีประวัติการทำแบบทดสอบของผู้ใช้นี้ในรายวิชานี้</div>
          ) : (
            <table className="w-full text-[12px]">
              <thead>
                <tr className="text-left text-muted border-b border-gray-100">
                  <th className="pb-2">วันที่ทำ</th>
                  <th className="pb-2">คะแนน</th>
                  <th className="pb-2">ผล</th>
                  <th className="pb-2"></th>
                </tr>
              </thead>
              <tbody>
                {attempts.map((a) => (
                  <tr key={a.quizAttemptId} className="border-b border-gray-50 last:border-0">
                    <td className="py-1.5">{new Date(a.attemptedAt).toLocaleString("th-TH")}</td>
                    {editingId === a.quizAttemptId ? (
                      <>
                        <td className="py-1.5">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={editScore}
                            onChange={(e) => setEditScore(Number(e.target.value))}
                            className="rounded-lg border border-gray-200 px-2 py-1 text-[12px]"
                            style={{ width: 70 }}
                          />
                        </td>
                        <td className="py-1.5">
                          <label className="flex items-center gap-1.5 text-[12px]">
                            <input type="checkbox" checked={editPassed} onChange={(e) => setEditPassed(e.target.checked)} /> ผ่าน
                          </label>
                        </td>
                        <td className="py-1.5 flex gap-2">
                          <button onClick={saveEdit} disabled={saving} className="rounded-lg px-3 py-1 bg-primary text-primary-fg text-[11.5px] font-semibold disabled:opacity-50">
                            {saving ? "กำลังบันทึก..." : "บันทึก"}
                          </button>
                          <button onClick={() => setEditingId(null)} className="rounded-lg px-3 py-1 border border-gray-200 text-[11.5px] font-semibold">
                            ยกเลิก
                          </button>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="py-1.5">{a.score}%</td>
                        <td className="py-1.5">{a.passed ? "ผ่าน" : "ไม่ผ่าน"}</td>
                        <td className="py-1.5">
                          <button onClick={() => startEdit(a)} className="rounded-lg px-3 py-1 border border-gray-200 text-[11.5px] font-semibold">
                            แก้ไข
                          </button>
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
      {result && <p className="text-xs text-muted mt-3">{result}</p>}
    </div>
  );
}
