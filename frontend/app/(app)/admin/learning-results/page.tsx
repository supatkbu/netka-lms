"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Download, GraduationCap, Search, X } from "lucide-react";
import {
  api,
  LearningExamResult,
  LearningResultsQuery,
  LearningResultsResponse,
  LearningStatus,
} from "@/lib/api";

const STATUS_OPTIONS: { value: LearningStatus; label: string }[] = [
  { value: "in-progress", label: "กำลังเรียน" },
  { value: "passed", label: "ผ่าน" },
  { value: "overdue", label: "เกินกำหนด" },
  { value: "withdrawn", label: "ถอนตัว" },
];
const EXAM_OPTIONS: { value: LearningExamResult; label: string }[] = [
  { value: "passed", label: "สอบผ่าน" },
  { value: "failed", label: "สอบไม่ผ่าน" },
  { value: "not-attempted", label: "ยังไม่สอบ" },
];
const STATUS_LABEL = Object.fromEntries(STATUS_OPTIONS.map((o) => [o.value, o.label])) as Record<LearningStatus, string>;
const STATUS_STYLE: Record<LearningStatus, string> = {
  "in-progress": "bg-blue-50 text-blue-700",
  passed: "bg-green-50 text-green-700",
  overdue: "bg-red-50 text-red-700",
  withdrawn: "bg-gray-100 text-gray-600",
};
const EXAM_LABEL: Record<LearningExamResult, string> = { passed: "ผ่าน", failed: "ไม่ผ่าน", "not-attempted": "-" };
const EXAM_STYLE: Record<LearningExamResult, string> = {
  passed: "text-green-700",
  failed: "text-red-700",
  "not-attempted": "text-muted",
};

const fmtDate = (v?: string) => (v ? new Date(v).toLocaleDateString("th-TH", { timeZone: "Asia/Bangkok" }) : "-");
const fmtScore = (v?: number) => (v === undefined || v === null ? "-" : `${Math.round(v * 10) / 10}%`);

const selectClass = "rounded-lg border border-gray-200 px-3 py-2 text-[12.5px] bg-white";

// Admin-wide per-employee x course learning + exam results, with the same
// filters applied to both the on-screen table and the server-built .xlsx
// export (GET /admin/learning-results[/export]).
export default function AdminLearningResultsPage() {
  const [query, setQuery] = useState<LearningResultsQuery>({ dateField: "enrolled" });
  const [data, setData] = useState<LearningResultsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [searchText, setSearchText] = useState("");

  // Debounced so typing a name doesn't refetch on every keystroke.
  useEffect(() => {
    const t = setTimeout(() => {
      const q = searchText.trim() || undefined;
      setQuery((prev) => (prev.q === q ? prev : { ...prev, q }));
    }, 350);
    return () => clearTimeout(t);
  }, [searchText]);

  useEffect(() => {
    setLoading(true);
    setError(null);
    api.learningResults
      .list(query)
      .then(setData)
      .catch((err: any) => setError(err.message))
      .finally(() => setLoading(false));
  }, [query]);

  const update = (patch: Partial<LearningResultsQuery>) => setQuery((q) => ({ ...q, ...patch }));

  const exportXlsx = async () => {
    setExporting(true);
    setError(null);
    try {
      const blob = await api.learningResults.exportXlsx(query);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `learning-results-${new Date().toISOString().slice(0, 10)}.xlsx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  const summary = data?.summary;
  const cards = summary
    ? [
        { label: "พนักงาน", value: summary.employees },
        { label: "การลงทะเบียน", value: summary.enrollments },
        { label: "เรียนผ่าน", value: summary.passed },
        { label: "กำลังเรียน", value: summary.inProgress },
        { label: "เกินกำหนด", value: summary.overdue },
        { label: "สอบผ่าน / ไม่ผ่าน", value: `${summary.examPassed} / ${summary.examFailed}` },
      ]
    : [];

  return (
    <div className="p-4 sm:p-8 max-w-7xl mx-auto">
      <div className="flex items-start justify-between mb-6 flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-xl p-2.5 bg-tealbg">
            <GraduationCap size={20} className="text-teal" />
          </div>
          <div>
            <h1 className="font-bold text-2xl text-ink">สรุปผลการเรียน/ผลสอบพนักงาน</h1>
            <p className="text-[13px] text-muted">ผลการเรียนและผลสอบรายบุคคลแยกตามรายวิชา ส่งออกเป็นไฟล์ Excel ตามตัวกรองที่เลือก</p>
          </div>
        </div>
        <button
          onClick={exportXlsx}
          disabled={exporting || !data || data.rows.length === 0}
          className="flex items-center gap-2 rounded-lg px-4 py-2 bg-teal text-white text-[12.5px] font-semibold disabled:opacity-40"
        >
          <Download size={14} /> {exporting ? "กำลังสร้างไฟล์..." : "ส่งออก Excel"}
        </button>
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white p-4 mb-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <label className="flex flex-col gap-1 text-[11.5px] text-muted sm:col-span-2">
          ค้นหาพนักงาน (ชื่อ / อีเมล)
          <span className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="พิมพ์ชื่อหรืออีเมล..."
              className={`${selectClass} w-full pl-8 pr-8`}
              aria-label="ค้นหาพนักงานด้วยชื่อหรืออีเมล"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => setSearchText("")}
                aria-label="ล้างคำค้นหา"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-ink"
              >
                <X size={14} />
              </button>
            )}
          </span>
        </label>
        <label className="flex flex-col gap-1 text-[11.5px] text-muted sm:col-span-2">
          พนักงาน
          <select className={selectClass} value={query.userId ?? ""} onChange={(e) => update({ userId: e.target.value || undefined })}>
            <option value="">ทั้งหมด</option>
            {data?.options.employees.map((emp) => (
              <option key={emp.userId} value={emp.userId}>
                {emp.name}
                {emp.department ? ` — ${emp.department}` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11.5px] text-muted">
          แผนก
          <select className={selectClass} value={query.department ?? ""} onChange={(e) => update({ department: e.target.value || undefined })}>
            <option value="">ทั้งหมด</option>
            {data?.options.departments.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11.5px] text-muted">
          รายวิชา
          <select className={selectClass} value={query.courseId ?? ""} onChange={(e) => update({ courseId: e.target.value || undefined })}>
            <option value="">ทั้งหมด</option>
            {data?.options.courses.map((c) => (
              <option key={c.courseId} value={c.courseId}>{c.title}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11.5px] text-muted">
          สถานะการเรียน
          <select className={selectClass} value={query.status ?? ""} onChange={(e) => update({ status: (e.target.value || undefined) as LearningStatus })}>
            <option value="">ทั้งหมด</option>
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11.5px] text-muted">
          ผลสอบ
          <select className={selectClass} value={query.exam ?? ""} onChange={(e) => update({ exam: (e.target.value || undefined) as LearningExamResult })}>
            <option value="">ทั้งหมด</option>
            {EXAM_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11.5px] text-muted">
          ช่วงวันที่ตาม
          <select className={selectClass} value={query.dateField} onChange={(e) => update({ dateField: e.target.value as "enrolled" | "attempted" })}>
            <option value="enrolled">วันที่ลงทะเบียน</option>
            <option value="attempted">วันที่สอบล่าสุด</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11.5px] text-muted">
          ตั้งแต่วันที่
          <input type="date" className={selectClass} value={query.from ?? ""} onChange={(e) => update({ from: e.target.value || undefined })} />
        </label>
        <label className="flex flex-col gap-1 text-[11.5px] text-muted">
          ถึงวันที่
          <input type="date" className={selectClass} value={query.to ?? ""} onChange={(e) => update({ to: e.target.value || undefined })} />
        </label>
        <div className="flex items-end">
          <button
            onClick={() => {
              setSearchText("");
              setQuery({ dateField: "enrolled" });
            }}
            className="rounded-lg px-3 py-2 border border-gray-200 text-[12.5px] font-semibold w-full">
            ล้างตัวกรอง
          </button>
        </div>
      </div>

      {error && <div className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-[12.5px] text-red-700">{error}</div>}

      {cards.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-4">
          {cards.map((c) => (
            <div key={c.label} className="rounded-2xl border border-gray-200 bg-white p-4">
              <div className="text-[11.5px] text-muted">{c.label}</div>
              <div className="text-xl font-bold text-ink">{c.value}</div>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-2xl border border-gray-200 bg-white overflow-x-auto">
        {loading ? (
          <div className="p-8 text-sm text-muted">กำลังโหลด...</div>
        ) : !data || data.rows.length === 0 ? (
          <div className="p-8 text-sm text-muted">ไม่พบข้อมูลตามตัวกรองที่เลือก</div>
        ) : (
          <table className="w-full text-[12.5px]">
            <thead className="bg-gray-50 text-left text-muted">
              <tr>
                <th className="px-3 py-2 font-semibold">พนักงาน</th>
                <th className="px-3 py-2 font-semibold">แผนก</th>
                <th className="px-3 py-2 font-semibold">รายวิชา</th>
                <th className="px-3 py-2 font-semibold">สถานะ</th>
                <th className="px-3 py-2 font-semibold text-right">ความคืบหน้า</th>
                <th className="px-3 py-2 font-semibold text-right">คะแนนล่าสุด</th>
                <th className="px-3 py-2 font-semibold text-right">คะแนนสูงสุด</th>
                <th className="px-3 py-2 font-semibold text-right">ครั้งที่สอบ</th>
                <th className="px-3 py-2 font-semibold">ผลสอบ</th>
                <th className="px-3 py-2 font-semibold">วันที่สอบล่าสุด</th>
                <th className="px-3 py-2 font-semibold">ลงทะเบียน</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={`${r.userId}-${r.courseId}`} className="border-t border-gray-100">
                  <td className="px-3 py-2">
                    <Link href={`/admin/users/${r.userId}`} className="font-semibold text-ink hover:underline">
                      {r.employeeName}
                    </Link>
                    {r.email && <div className="text-[11px] text-muted">{r.email}</div>}
                  </td>
                  <td className="px-3 py-2">{r.department ?? "-"}</td>
                  <td className="px-3 py-2">
                    {r.courseTitle}
                    {r.courseCode && <div className="text-[11px] text-muted">{r.courseCode}</div>}
                  </td>
                  <td className="px-3 py-2">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[r.status]}`}>{STATUS_LABEL[r.status]}</span>
                  </td>
                  <td className="px-3 py-2 text-right">{r.progressPercent}%</td>
                  <td className="px-3 py-2 text-right">{fmtScore(r.latestScore)}</td>
                  <td className="px-3 py-2 text-right">{fmtScore(r.bestScore)}</td>
                  <td className="px-3 py-2 text-right">{r.attemptsCount}</td>
                  <td className={`px-3 py-2 font-semibold ${EXAM_STYLE[r.exam]}`}>{EXAM_LABEL[r.exam]}</td>
                  <td className="px-3 py-2">{fmtDate(r.lastAttemptAt)}</td>
                  <td className="px-3 py-2">{fmtDate(r.enrolledAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
