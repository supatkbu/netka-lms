"use client";

import { useState } from "react";
import { Layers } from "lucide-react";
import { api, Course, QuizSetAssignments } from "@/lib/api";
import { courseLabel } from "@/lib/course-name";

const setLabel = (i: number) => `ชุด ${String.fromCharCode(65 + i)}`;

// Admin picks which question set (e.g. NET501 certification form A/B/C) each
// learner gets. Without a pin the backend draws a random set other than the
// learner's last one (QuizService.pickQuestionSetRange); a pin overrides that,
// and saving discards any in-progress attempt so the new set takes effect on
// the learner's next open.
export function QuizSetAssignmentPanel({ courses }: { courses: Course[] }) {
  const [courseId, setCourseId] = useState("");
  const [data, setData] = useState<QuizSetAssignments | null>(null);
  const [loading, setLoading] = useState(false);
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);

  const load = async (id = courseId) => {
    if (!id) return;
    setLoading(true);
    setResult(null);
    try {
      setData(await api.quizAttempts.setAssignments(id));
    } catch (err: any) {
      setData(null);
      setResult(`โหลดไม่สำเร็จ: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const assign = async (userId: string, value: string) => {
    if (!data) return;
    const setIndex = value === "" ? null : Number(value);
    setSavingUserId(userId);
    setResult(null);
    try {
      await api.quizAttempts.assignSet(data.courseId, userId, setIndex);
      setData({
        ...data,
        learners: data.learners.map((l) => (l.userId === userId ? { ...l, assignedSetIndex: setIndex } : l)),
      });
      setResult(setIndex == null ? "ยกเลิกการกำหนดชุดแล้ว — ระบบจะสุ่มชุดให้" : `กำหนด${setLabel(setIndex)}แล้ว — ใช้กับการเปิดแบบทดสอบครั้งถัดไปของผู้เรียน`);
    } catch (err: any) {
      setResult(`บันทึกไม่สำเร็จ: ${err.message}`);
    } finally {
      setSavingUserId(null);
    }
  };

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-6 mt-8">
      <div className="flex items-center gap-2 mb-4">
        <Layers size={18} className="text-teal" />
        <span className="text-[14px] font-bold text-ink">กำหนดชุดข้อสอบรายคน</span>
      </div>
      <p className="text-[12px] text-muted mb-4">
        สำหรับแบบทดสอบที่มีหลายชุด (เช่น ข้อสอบรับรองฟอร์ม A/B/C) — ถ้าไม่กำหนด ระบบจะสุ่มชุดที่ไม่ซ้ำกับครั้งก่อนให้เอง ถ้ากำหนด ผู้เรียนจะได้ชุดนั้นทุกครั้งจนกว่าจะเปลี่ยน
        และแบบทดสอบที่ผู้เรียนเปิดค้างไว้จะถูกยกเลิกเพื่อให้ใช้ชุดใหม่
      </p>
      <div className="flex gap-3 items-end flex-wrap mb-4">
        <div>
          <label className="text-xs font-semibold text-ink block mb-1">รายวิชา</label>
          <select
            value={courseId}
            onChange={(e) => {
              setCourseId(e.target.value);
              setData(null);
              load(e.target.value);
            }}
            className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] max-w-full"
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
        {loading && <span className="text-[12px] text-muted pb-2">กำลังโหลด...</span>}
      </div>

      {data && (
        <>
          <div className="text-[12px] text-muted mb-3">
            แบบทดสอบนี้มี {data.totalSets} ชุด (ชุดละ {data.questionsPerSet} ข้อ)
          </div>
          {data.totalSets < 2 ? (
            <div className="text-[12px] text-muted">แบบทดสอบนี้มีชุดเดียว ไม่ต้องกำหนดชุด</div>
          ) : data.learners.length === 0 ? (
            <div className="text-[12px] text-muted">ยังไม่มีผู้เรียนลงทะเบียนในรายวิชานี้</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="text-left text-muted border-b border-gray-100">
                    <th className="pb-2">ผู้เรียน</th>
                    <th className="pb-2">สอบแล้ว</th>
                    <th className="pb-2">ครั้งล่าสุด</th>
                    <th className="pb-2">ชุดที่ใช้สอบครั้งถัดไป</th>
                  </tr>
                </thead>
                <tbody>
                  {data.learners.map((l) => (
                    <tr key={l.userId} className="border-b border-gray-50 last:border-0">
                      <td className="py-1.5">{l.userDisplayName || l.userId}</td>
                      <td className="py-1.5">{l.attemptCount} ครั้ง</td>
                      <td className="py-1.5">
                        {l.lastAttemptedAt
                          ? `${l.lastSetIndex != null ? setLabel(l.lastSetIndex) : "-"} · ${l.lastScore}% · ${new Date(l.lastAttemptedAt).toLocaleDateString("th-TH")}`
                          : "-"}
                      </td>
                      <td className="py-1.5">
                        <select
                          value={l.assignedSetIndex ?? ""}
                          disabled={savingUserId === l.userId}
                          onChange={(e) => assign(l.userId, e.target.value)}
                          className="rounded-lg border border-gray-200 px-2 py-1 text-[12px] disabled:opacity-50"
                        >
                          <option value="">สุ่ม (ไม่ซ้ำครั้งก่อน)</option>
                          {Array.from({ length: data.totalSets }, (_, i) => (
                            <option key={i} value={i}>
                              {setLabel(i)}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {result && <p className="text-xs text-muted mt-3">{result}</p>}
    </div>
  );
}
