"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, Search, Sparkles, X } from "lucide-react";
import { api, type SkillAssessmentCourseOption, type SkillAssessmentQuery, type SkillAssessmentResponse } from "@/lib/api";
import { AttemptSkillEvidence } from "@/components/skills/AttemptSkillEvidence";

const STATUS_LABEL = {
  strong: "มีทักษะ",
  partial: "มีบางส่วน",
  gap: "ยังขาด",
  insufficient: "ข้อมูลไม่พอ",
} as const;

const fmtDate = (value: string) => new Date(value).toLocaleString("th-TH", {
  timeZone: "Asia/Bangkok", dateStyle: "medium", timeStyle: "short",
});

export default function SkillAssessmentPage() {
  const [courseId, setCourseId] = useState("");
  const [courses, setCourses] = useState<SkillAssessmentCourseOption[]>([]);
  const [search, setSearch] = useState("");
  const [result, setResult] = useState<"" | "passed" | "failed">("");
  const [skillStatus, setSkillStatus] = useState<"" | "strong" | "partial" | "gap" | "insufficient">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [tab, setTab] = useState<"people" | "skills">("people");
  const [data, setData] = useState<SkillAssessmentResponse | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const query = useMemo<SkillAssessmentQuery>(() => ({
    courseId,
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(result ? { result } : {}),
    ...(skillStatus ? { skillStatus } : {}),
  }), [courseId, from, to, search, result, skillStatus]);

  useEffect(() => {
    let active = true;
    api.skillAssessments.courses()
      .then((options) => {
        if (!active) return;
        setCourses(options);
        setCourseId((current) => options.some((course) => course.courseId === current)
          ? current
          : options.find((course) => course.code === "PDPA-EXAM" || course.code === "PDPA-EXAM-2569")?.courseId ?? options[0]?.courseId ?? "");
      })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "โหลดรายการแบบทดสอบไม่สำเร็จ"); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!courseId) return;
    let active = true;
    setLoading(true);
    setError(null);
    const timer = setTimeout(() => {
      api.skillAssessments.get(query)
        .then((response) => { if (active) setData(response); })
        .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "โหลดรายงานไม่สำเร็จ"); })
        .finally(() => { if (active) setLoading(false); });
    }, search ? 250 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [query, search]);

  const selected = data?.learners.find((row) => row.userId === selectedUserId) ?? null;
  const selectedCourse = courses.find((course) => course.courseId === courseId) ?? null;

  const exportReport = async () => {
    setExporting(true);
    try {
      const blob = await api.skillAssessments.exportXlsx(query);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `skill-assessment-${courseId}-${new Date().toISOString().slice(0, 10)}.xlsx`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "ส่งออกรายงานไม่สำเร็จ");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl p-6 lg:p-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2"><Sparkles className="text-teal" size={22} /><h1 className="text-2xl font-bold text-ink">ผลทักษะ</h1></div>
          <p className="mt-1 text-sm text-muted">ดูผลสอบล่าสุดของแต่ละคนและทักษะที่ควรพัฒนา จากหลักฐานคำตอบจริงในแบบทดสอบ</p>
        </div>
        <button type="button" onClick={exportReport} disabled={exporting || loading} className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-ink disabled:opacity-50">
          <Download size={16} />{exporting ? "กำลังส่งออก..." : "ส่งออก Excel"}
        </button>
      </div>

      <section className="mb-5 grid gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm md:grid-cols-6">
        <label className="text-xs font-semibold text-muted md:col-span-2">เลือกแบบทดสอบ
          <select aria-label="เลือกแบบทดสอบ" value={courseId} onChange={(e) => setCourseId(e.target.value)} className="mt-1 block w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-ink">
            {courses.map((course) => <option key={course.courseId} value={course.courseId}>{course.code ? `${course.code} — ` : ""}{course.title}{!course.evidenceAvailable ? " (ยังไม่มีข้อมูลทักษะ)" : ""}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-muted">ผลสอบ
          <select value={result} onChange={(e) => setResult(e.target.value as typeof result)} className="mt-1 block w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"><option value="">ทั้งหมด</option><option value="passed">ผ่าน</option><option value="failed">ไม่ผ่าน</option></select>
        </label>
        <label className="text-xs font-semibold text-muted">สถานะทักษะ
          <select value={skillStatus} onChange={(e) => setSkillStatus(e.target.value as typeof skillStatus)} className="mt-1 block w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"><option value="">ทั้งหมด</option>{Object.entries(STATUS_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        </label>
        <label className="text-xs font-semibold text-muted">ตั้งแต่<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 block w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" /></label>
        <label className="text-xs font-semibold text-muted">ถึง<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 block w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" /></label>
        <label className="relative md:col-span-6"><Search className="absolute left-3 top-2.5 text-gray-400" size={16} /><input aria-label="ค้นหาพนักงาน" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหาชื่อหรืออีเมล" className="w-full rounded-lg border border-gray-200 py-2 pl-9 pr-3 text-sm" /></label>
      </section>

      {selectedCourse && !selectedCourse.evidenceAvailable && <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{selectedCourse.attemptCount > 0 ? "วิชานี้ยังไม่มีหลักฐานทักษะระดับข้อสอบ จึงแสดงคะแนนและผลสอบได้ แต่ยังวิเคราะห์ทักษะที่ขาดไม่ได้" : "วิชานี้ยังไม่มีผู้เข้าสอบและยังไม่มีหลักฐานทักษะระดับข้อสอบ"}</div>}

      {error && <div role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      <section className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          ["ผู้เข้าสอบ", data?.summary.peopleAttempted ?? 0], ["ผ่าน", data?.summary.passed ?? 0],
          ["ไม่ผ่าน", data?.summary.failed ?? 0], ["อัตราผ่าน", `${data?.summary.passRate ?? 0}%`],
          ["จุดที่ยังขาด", data?.summary.gaps ?? 0],
        ].map(([label, value]) => <div key={label} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm"><div className="text-xs text-muted">{label}</div><div className="mt-1 text-2xl font-bold text-ink">{value}</div></div>)}
      </section>

      <div className="mb-3 flex gap-2 border-b border-gray-200">
        <button type="button" onClick={() => setTab("people")} className={`px-4 py-2 text-sm font-semibold ${tab === "people" ? "border-b-2 border-teal text-teal" : "text-muted"}`}>รายบุคคล</button>
        <button type="button" onClick={() => setTab("skills")} className={`px-4 py-2 text-sm font-semibold ${tab === "skills" ? "border-b-2 border-teal text-teal" : "text-muted"}`}>ภาพรวมทักษะ</button>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-white shadow-sm">
        {loading ? <div className="p-10 text-center text-sm text-muted">กำลังโหลด...</div> : tab === "people" ? (
          <table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-gray-50 text-xs text-muted"><tr><th className="p-3">พนักงาน</th><th className="p-3">คะแนน</th><th className="p-3">ผลสอบ</th><th className="p-3">วันที่สอบ</th><th className="p-3">สรุปทักษะ</th><th className="p-3"></th></tr></thead>
            <tbody>{data?.learners.map((row) => <tr key={row.quizAttemptId} className="border-t border-gray-100"><td className="p-3"><div className="font-semibold text-ink">{row.employeeName}</div><div className="text-xs text-muted">{row.email}</div></td><td className="p-3 font-semibold">{Math.round(row.score * 10) / 10}%</td><td className={`p-3 font-semibold ${row.passed ? "text-green-700" : "text-red-700"}`}>{row.passed ? "ผ่าน" : "ไม่ผ่าน"}</td><td className="p-3 text-muted">{fmtDate(row.attemptedAt)}</td><td className="p-3"><div className="flex flex-wrap gap-1">{row.evidence.slice(0, 3).map((item) => <span key={`${item.skill}-${item.subSkill}`} className="rounded-full bg-gray-100 px-2 py-1 text-xs">{item.skill}: {STATUS_LABEL[item.status]}</span>)}{!row.evidenceAvailable && <span className="text-xs text-muted">ไม่มีหลักฐานทักษะ</span>}</div></td><td className="p-3"><button type="button" onClick={() => setSelectedUserId(row.userId)} className="whitespace-nowrap text-sm font-semibold text-teal">ดูรายละเอียด</button></td></tr>)}</tbody>
          </table>
        ) : (
          <table className="w-full min-w-[780px] text-left text-sm"><thead className="bg-gray-50 text-xs text-muted"><tr><th className="p-3">ทักษะ</th><th className="p-3">ทักษะย่อย</th><th className="p-3">ผู้มีหลักฐาน</th><th className="p-3">คะแนนเฉลี่ย</th><th className="p-3">ยังขาด</th><th className="p-3">อัตราจุดขาด</th></tr></thead>
            <tbody>{data?.skills.map((row) => <tr key={`${row.skill}-${row.subSkill}`} className="border-t border-gray-100"><td className="p-3 font-semibold text-ink">{row.skill}</td><td className="p-3">{row.subSkill}</td><td className="p-3">{row.learnersAssessed}</td><td className="p-3">{row.averagePercentage}%</td><td className="p-3 text-red-700">{row.gap}</td><td className="p-3 font-semibold">{row.gapRate}%</td></tr>)}</tbody>
          </table>
        )}
        {!loading && ((tab === "people" && !data?.learners.length) || (tab === "skills" && !data?.skills.length)) && <div className="p-10 text-center text-sm text-muted">ยังไม่พบข้อมูลตามตัวกรองนี้</div>}
      </div>

      {selected && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="รายละเอียดผลทักษะ"><div className="max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5"><div className="mb-4 flex items-start justify-between"><div><h2 className="text-lg font-bold text-ink">{selected.employeeName}</h2><p className="text-sm text-muted">คะแนนล่าสุด {selected.score}% · {selected.passed ? "ผ่าน" : "ไม่ผ่าน"} · {fmtDate(selected.attemptedAt)}</p></div><button type="button" aria-label="ปิด" onClick={() => setSelectedUserId(null)} className="rounded-lg p-2 hover:bg-gray-100"><X size={18} /></button></div><AttemptSkillEvidence groups={selected.evidence} /><section className="mt-5 border-t border-gray-100 pt-4" aria-label="ประวัติการสอบ"><h3 className="mb-2 text-sm font-bold text-ink">ประวัติการสอบทั้งหมด</h3><div className="space-y-2">{(data?.attemptsByUser[selected.userId] ?? []).map((attempt) => <div key={attempt.quizAttemptId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-gray-50 px-3 py-2 text-sm"><span>{fmtDate(String(attempt.attemptedAt))}</span><span className="font-semibold">{attempt.score}% · {attempt.passed ? "ผ่าน" : "ไม่ผ่าน"}</span><span className="text-xs text-muted">หลักฐาน {attempt.evidence.length} ทักษะ</span></div>)}</div></section></div></div>}
    </div>
  );
}
