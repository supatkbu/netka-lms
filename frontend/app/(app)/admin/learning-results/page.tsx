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
  QuizAttemptDetail,
  QuizEventRecord,
  QuizAttemptRecord,
} from "@/lib/api";
import { AttemptSkillEvidence } from "@/components/skills/AttemptSkillEvidence";
import { groupAttemptEvidence } from "@/lib/skill-assessment";
import { ThaiDateInput } from "@/components/ui/ThaiDateInput";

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
// วัน/เดือน/ปี พ.ศ. + HH:mm เวลาไทย เช่น 19/11/2569 14:35 (ไม่มีค่า = "-")
const fmtDateTime = (v?: string) => {
  if (!v) return "-";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "-";
  const parts = new Intl.DateTimeFormat("th-TH-u-ca-buddhist", {
    timeZone: "Asia/Bangkok", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(d);
  const p = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
  return `${p("day")}/${p("month")}/${p("year")} ${p("hour")}:${p("minute")}`;
};
const fmtScore = (v?: number) => (v === undefined || v === null ? "-" : `${Math.round(v * 10) / 10}%`);

const INTEGRITY_LABEL = { ok: "ปกติ", watch: "ควรดู", review: "ควรทบทวน" } as const;
const INTEGRITY_STYLE = { ok: "bg-green-50 text-green-700", watch: "bg-amber-50 text-amber-700", review: "bg-red-50 text-red-700" } as const;
const EVENT_NAME: Record<string, string> = {
  tab_hidden: "ซ่อนแท็บ", tab_visible: "กลับมาที่แท็บ", window_blur: "หน้าต่างเสียโฟกัส", window_focus: "หน้าต่างได้โฟกัส",
  fullscreen_exit: "ออกจากเต็มจอ", fullscreen_enter: "เข้าเต็มจอ", copy_attempt: "พยายามคัดลอก", context_menu: "คลิกขวา",
  print_attempt: "พยายามพิมพ์", printscreen_key: "กด PrintScreen", shortcut_blocked: "คีย์ลัดที่ถูกปิด",
  devtools_shortcut: "คีย์ลัดเครื่องมือนักพัฒนา", multi_screen_detected: "ตรวจพบหลายจอ", question_timeout: "หมดเวลาข้อ", question_time: "เวลาที่ใช้ต่อข้อ",
};

// บันทึกเหตุการณ์ระหว่างสอบของพนักงาน 1 คน x 1 วิชา (อ่านอย่างเดียว) — เป็นสัญญาณให้ผู้ตรวจดู ไม่ใช่การตัดสินว่าโกง
function ExamEventsModal({ userId, courseId, title, name, onClose }: { userId: string; courseId: string; title: string; name: string; onClose: () => void }) {
  const [events, setEvents] = useState<QuizEventRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.quiz.events(courseId, userId).then(setEvents).catch((e) => setError(e instanceof Error ? e.message : "โหลดบันทึกไม่สำเร็จ"));
  }, [userId, courseId]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="บันทึกเหตุการณ์ระหว่างสอบ">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl bg-white">
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-3.5">
          <div>
            <div className="text-[14px] font-bold text-ink">บันทึกเหตุการณ์ระหว่างสอบ</div>
            <div className="text-[12px] text-muted">{name} · {title}</div>
          </div>
          <button onClick={onClose} aria-label="ปิด" className="p-1 text-muted hover:text-ink"><X size={18} /></button>
        </div>
        <div className="overflow-auto p-5">
          <p className="mb-3 text-[12px] text-muted">เหตุการณ์ที่เบราว์เซอร์รายงานระหว่างทำข้อสอบ ไม่มีผลต่อคะแนน และเหตุการณ์อาจเกิดโดยไม่ตั้งใจได้ ควรให้ผู้ตรวจพิจารณาประกอบก่อนตัดสินใด ๆ</p>
          {error && <div role="alert" className="text-[13px] text-red-700">{error}</div>}
          {!events && !error && <div className="text-[13px] text-muted">กำลังโหลด…</div>}
          {events && events.length === 0 && <div className="text-[13px] text-muted">ไม่มีบันทึกเหตุการณ์</div>}
          {events && events.length > 0 && (
            <table className="w-full text-[12.5px]">
              <thead className="text-left text-muted">
                <tr><th className="py-1.5 pr-3 font-semibold">เวลา</th><th className="py-1.5 pr-3 font-semibold">เหตุการณ์</th><th className="py-1.5 pr-3 font-semibold">นับ</th><th className="py-1.5 font-semibold">รายละเอียด</th></tr>
              </thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.eventId} className="border-t border-gray-100">
                    <td className="py-1.5 pr-3 whitespace-nowrap">{fmtDateTime(e.occurredAt)}</td>
                    <td className="py-1.5 pr-3">{EVENT_NAME[e.type] ?? e.type}</td>
                    <td className="py-1.5 pr-3">{e.counted ? "นับ" : <span className="text-muted">ไม่นับ</span>}</td>
                    <td className="py-1.5 text-muted">{e.detail ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

const selectClass = "rounded-lg border border-gray-200 px-3 py-2 text-[12.5px] bg-white";

// Admin-wide per-employee x course learning + exam results, with the same
// filters applied to both the on-screen table and the server-built .xlsx
// export (GET /admin/learning-results[/export]).
function AttemptDetailModal({ userId, courseId, title, name, onClose }: { userId: string; courseId: string; title: string; name: string; onClose: () => void }) {
  const [attempts, setAttempts] = useState<QuizAttemptRecord[] | null>(null);
  const [detail, setDetail] = useState<QuizAttemptDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const open = (id: string) => {
    setDetail(null);
    api.quizAttempts.detail(id).then(setDetail).catch((e) => setErr(e?.message ?? "โหลดรายข้อไม่สำเร็จ"));
  };

  useEffect(() => {
    api.quizAttempts
      .forUserCourse(userId, courseId)
      .then((list) => {
        setAttempts(list);
        if (list[0]) open(list[0].quizAttemptId);
      })
      .catch((e) => setErr(e?.message ?? "โหลดข้อมูลไม่สำเร็จ"));
  }, [userId, courseId]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">ผลสอบรายข้อ</h2>
            <p className="text-xs text-muted">{name} · {title}</p>
          </div>
          <button onClick={onClose} aria-label="ปิด"><X size={18} /></button>
        </div>
        {err && <p className="text-sm text-red-600">{err}</p>}
        {attempts && attempts.length === 0 && <p className="text-sm text-muted">ยังไม่มีการสอบ</p>}
        {attempts && attempts.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-2">
            {attempts.map((a, idx) => (
              <button
                key={a.quizAttemptId}
                onClick={() => open(a.quizAttemptId)}
                className={`rounded-full border px-3 py-1 text-xs ${detail?.quizAttemptId === a.quizAttemptId ? "border-ink bg-ink text-white" : "border-gray-300"}`}
              >
                ครั้งที่ {attempts.length - idx} · {a.score}% · {a.passed ? "ผ่าน" : "ไม่ผ่าน"}
              </button>
            ))}
          </div>
        )}
        {detail && (
          <div className="mb-3 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm">
            <span className="font-semibold">ออกจากหน้าจอระหว่างสอบ: </span>
            <span>{detail.tabSwitchCount == null ? "ไม่มีข้อมูลบันทึก" : `${detail.tabSwitchCount} ครั้ง`}</span>
          </div>
        )}
        {detail && <div className="mb-4"><AttemptSkillEvidence groups={groupAttemptEvidence(detail.skillBreakdown)} /></div>}
        {detail && !detail.detailAvailable && (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">การสอบครั้งนี้ทำก่อนเริ่มเก็บคำตอบรายข้อ จึงไม่มีรายละเอียดรายข้อ</p>
        )}
        {detail?.items.map((it) => (
          <div key={it.no} className={`mb-2 rounded-lg border p-3 text-sm ${it.correct ? "border-green-200 bg-green-50" : "border-red-200 bg-red-50"}`}>
            <div className="font-semibold">ข้อ {it.no}. {it.questionText} <span className="text-xs">({it.correct ? "ถูก" : "ผิด"})</span></div>
            <ul className="mt-1 space-y-0.5 text-[13px]">
              {it.choices.map((c, ci) => (
                <li key={ci} className={ci === it.correctIndex ? "font-semibold text-green-700" : ci === it.selectedIndex ? "font-semibold text-red-700" : ""}>
                  {ci === it.selectedIndex ? "● " : "○ "}{c}
                  {ci === it.correctIndex && " ✓ เฉลย"}
                </li>
              ))}
            </ul>
            {it.selectedIndex === null && <p className="mt-1 text-xs text-red-700">ไม่ได้ตอบ</p>}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AdminLearningResultsPage() {
  const [query, setQuery] = useState<LearningResultsQuery>({ dateField: "enrolled" });
  const [data, setData] = useState<LearningResultsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [detailRow, setDetailRow] = useState<{ userId: string; courseId: string; title: string; name: string } | null>(null);
  const [eventsRow, setEventsRow] = useState<{ userId: string; courseId: string; title: string; name: string } | null>(null);
  const [searchText, setSearchText] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  // Debounced so typing a name doesn't refetch on every keystroke. Once an
  // employee is picked from the dropdown the userId filter takes over and
  // the box just shows their name, so it must not also become a q filter.
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery((prev) => {
        const q = prev.userId ? undefined : searchText.trim() || undefined;
        return prev.q === q ? prev : { ...prev, q };
      });
    }, 350);
    return () => clearTimeout(t);
  }, [searchText]);

  // options.employees is built from the unfiltered rows, so the dropdown
  // always lists everyone regardless of the other filters.
  const employees = data?.options.employees ?? [];
  const needle = searchText.trim().toLocaleLowerCase("th");
  const matches = (
    !needle || query.userId
      ? employees
      : employees.filter(
          (emp) => emp.name.toLocaleLowerCase("th").includes(needle) || (emp.email ?? "").toLocaleLowerCase().includes(needle)
        )
  ).slice(0, 100);

  const pickEmployee = (emp: { userId: string; name: string }) => {
    setSearchText(emp.name);
    setMenuOpen(false);
    setQuery((prev) => ({ ...prev, userId: emp.userId, q: undefined }));
  };
  const clearEmployee = () => {
    setSearchText("");
    setMenuOpen(false);
    setQuery((prev) => ({ ...prev, userId: undefined, q: undefined }));
  };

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
        { label: "ผลสอบล่าสุด ผ่าน / ไม่ผ่าน (คน×วิชา)", value: `${summary.examPassed} / ${summary.examFailed}` },
        { label: "ครั้งที่สอบ ผ่าน / ไม่ผ่าน", value: `${summary.attemptsPassed} / ${summary.attemptsFailed}` },
        { label: "อัตราสอบผ่าน (ทุกครั้งที่สอบ)", value: summary.attemptPassRate === null ? "—" : `${summary.attemptPassRate}%` },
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
        <div className="flex flex-col gap-1 text-[11.5px] text-muted sm:col-span-2">
          <label htmlFor="employee-search">ค้นหาพนักงาน (ชื่อ / อีเมล)</label>
          <div className="relative" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setMenuOpen(false)}>
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              id="employee-search"
              type="text"
              role="combobox"
              autoComplete="off"
              aria-expanded={menuOpen && matches.length > 0}
              aria-controls="employee-search-list"
              aria-activedescendant={menuOpen && matches[activeIndex] ? `employee-opt-${matches[activeIndex].userId}` : undefined}
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                setActiveIndex(0);
                setMenuOpen(true);
                if (query.userId) update({ userId: undefined });
              }}
              onFocus={() => setMenuOpen(true)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setMenuOpen(true);
                  setActiveIndex((i) => Math.min(i + 1, matches.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActiveIndex((i) => Math.max(i - 1, 0));
                } else if (e.key === "Enter" && menuOpen && matches[activeIndex]) {
                  e.preventDefault();
                  pickEmployee(matches[activeIndex]);
                } else if (e.key === "Escape") {
                  setMenuOpen(false);
                }
              }}
              placeholder="พิมพ์ชื่อหรืออีเมล หรือเลือกจากรายการ..."
              className={`${selectClass} w-full pl-8 pr-8`}
              aria-label="ค้นหาพนักงานด้วยชื่อหรืออีเมล"
            />
            {(searchText || query.userId) && (
              <button
                type="button"
                onClick={clearEmployee}
                aria-label="ล้างคำค้นหา"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-ink"
              >
                <X size={14} />
              </button>
            )}
            {menuOpen && matches.length > 0 && (
              <ul
                id="employee-search-list"
                role="listbox"
                aria-label="รายชื่อพนักงาน"
                className="absolute z-20 mt-1 w-full max-h-72 overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg py-1"
              >
                {matches.map((emp, i) => (
                  <li
                    key={emp.userId}
                    id={`employee-opt-${emp.userId}`}
                    role="option"
                    aria-selected={query.userId === emp.userId}
                    tabIndex={-1}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pickEmployee(emp)}
                    onMouseEnter={() => setActiveIndex(i)}
                    className={`px-3 py-2 cursor-pointer ${i === activeIndex ? "bg-tealbg" : ""}`}
                  >
                    <div className="text-[12.5px] font-semibold text-ink">{emp.name}</div>
                    <div className="text-[11px] text-muted">
                      {[emp.email, emp.department].filter(Boolean).join(" · ") || "-"}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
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
          <ThaiDateInput className={selectClass} value={query.from ?? ""} onChange={(e) => update({ from: e.target.value || undefined })} />
        </label>
        <label className="flex flex-col gap-1 text-[11.5px] text-muted">
          ถึงวันที่
          <ThaiDateInput className={selectClass} value={query.to ?? ""} onChange={(e) => update({ to: e.target.value || undefined })} />
        </label>
        <div className="flex items-end">
          <button
            onClick={() => {
              setSearchText("");
              setMenuOpen(false);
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
          <table className="w-full text-[12.5px] whitespace-nowrap">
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
                <th className="px-3 py-2 font-semibold">วัน-เวลาที่สอบผ่าน</th>
                <th className="px-3 py-2 font-semibold">ลงทะเบียน</th>
                <th className="px-3 py-2 font-semibold">รายข้อ</th>
                <th className="px-3 py-2 font-semibold">ตรวจการสอบ</th>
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
                    <div className="max-w-[280px] truncate" title={r.courseTitle}>{r.courseTitle}</div>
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
                  <td className="px-3 py-2 whitespace-nowrap">{fmtDateTime(r.passedAt)}</td>
                  <td className="px-3 py-2">{fmtDate(r.enrolledAt)}</td>
                  <td className="px-3 py-2">
                    {r.attemptsCount > 0 ? (
                      <button
                        className="text-[12px] font-semibold text-ink underline"
                        onClick={() => setDetailRow({ userId: r.userId, courseId: r.courseId, title: r.courseTitle, name: r.employeeName })}
                      >
                        ดูรายข้อ
                      </button>
                    ) : "-"}
                  </td>
                  <td className="px-3 py-2">
                    {r.examIntegrity ? (
                      <div>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${INTEGRITY_STYLE[r.examIntegrity.level]}`}>
                          {INTEGRITY_LABEL[r.examIntegrity.level]}
                        </span>
                        <div className="mt-1 text-[11px] text-muted whitespace-nowrap">
                          ออกจากหน้าจอ {r.examIntegrity.tabSwitches} · ออกจากเต็มจอ {r.examIntegrity.fullscreenExits} · คัดลอก/จับภาพ {r.examIntegrity.copyAttempts} · {r.examIntegrity.multiScreen ? "ต่อหลายจอ" : "จอเดียว"}
                        </div>
                        <button
                          className="text-[12px] font-semibold text-ink underline"
                          onClick={() => setEventsRow({ userId: r.userId, courseId: r.courseId, title: r.courseTitle, name: r.employeeName })}
                        >
                          ดูบันทึก
                        </button>
                      </div>
                    ) : <span className="text-muted">-</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {detailRow && <AttemptDetailModal {...detailRow} onClose={() => setDetailRow(null)} />}
      {eventsRow && <ExamEventsModal {...eventsRow} onClose={() => setEventsRow(null)} />}
    </div>
  );
}
