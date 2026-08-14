"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Layers, ListVideo } from "lucide-react";
import { api, Course, CourseLevel, ExecutiveSummary, LearningFormat } from "@/lib/api";

const DATE_RANGES = [
  { value: "last-month", label: "เดือนล่าสุด" },
  { value: "last-quarter", label: "ไตรมาสล่าสุด" },
  { value: "last-year", label: "ปีล่าสุด" },
  { value: "all", label: "ทั้งหมด" },
];

const LEVEL_ORDER: CourseLevel[] = ["101", "201", "301", "401", "501"];
const LEVEL_LABEL: Record<CourseLevel, string> = {
  "101": "101 · Foundation",
  "201": "201 · Practitioner",
  "301": "301 · Specialist",
  "401": "401 · Professional",
  "501": "501 · Expert",
};
const FORMAT_ORDER: LearningFormat[] = ["Video", "Document", "Workshop", "Quiz", "Project"];
// Compliance-training benchmark — same 80% bar this app's quizzes already use
// as passScore (see the courses fixed this session), reused here as the
// completion-rate target so a leader sees "above/below target" at a glance
// instead of a bare percentage with no reference point.
const TARGET_COMPLETION = 80;
function targetColor(rate: number): string {
  if (rate >= TARGET_COMPLETION) return "#0F766E"; // teal — meets target
  if (rate >= TARGET_COMPLETION * 0.6) return "#B45309"; // amber — behind but not critical
  return "#B3261E"; // red — well below target
}

// Weighted average — a course with 40 learners should move the group's
// average far more than one with 2, so this weights by real learner count
// rather than treating every course's completionRate as equally significant.
function weightedAvg(rows: { completionRate: number; learners: number }[]): number {
  const totalLearners = rows.reduce((s, r) => s + r.learners, 0);
  if (totalLearners === 0) return 0;
  return Math.round((rows.reduce((s, r) => s + r.completionRate * r.learners, 0) / totalLearners) * 10) / 10;
}

export default function LearningOverviewPage() {
  const [dateRange, setDateRange] = useState("last-quarter");
  const [summary, setSummary] = useState<ExecutiveSummary | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([api.dashboard.executive(dateRange), api.courses.list()])
      .then(([s, c]) => {
        setSummary(s);
        setCourses(c);
      })
      .finally(() => setLoading(false));
  }, [dateRange]);

  if (loading && !summary) return <div className="p-8 text-sm text-muted">กำลังโหลด...</div>;
  if (!summary) return null;

  const courseById = new Map(courses.map((c) => [c.courseId, c]));
  // Only courses this dateRange actually has learner data for — coursePerformance
  // already reflects the same real, filtered enrollment set as the rest of
  // the Executive summary, so this stays consistent with the date filter.
  const perfWithMeta = summary.coursePerformance
    .map((p) => ({ ...p, course: courseById.get(p.courseId) }))
    .filter((p) => p.course);

  const byLevel = LEVEL_ORDER.map((level) => {
    const rows = perfWithMeta.filter((p) => p.course!.level === level);
    return { level, learners: rows.reduce((s, r) => s + r.learners, 0), completionRate: weightedAvg(rows), courseCount: rows.length };
  }).filter((l) => l.courseCount > 0);

  const byFormat = FORMAT_ORDER.map((format) => {
    const rows = perfWithMeta.filter((p) => p.course!.formats?.includes(format));
    return { format, learners: rows.reduce((s, r) => s + r.learners, 0), completionRate: weightedAvg(rows), courseCount: rows.length };
  }).filter((f) => f.courseCount > 0);

  const lowestCompleting = [...perfWithMeta]
    .filter((p) => p.learners > 0)
    .sort((a, b) => a.completionRate - b.completionRate)
    .slice(0, 6);

  const maxLevelRate = Math.max(1, ...byLevel.map((l) => l.completionRate));
  const maxFormatRate = Math.max(1, ...byFormat.map((f) => f.completionRate));

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="font-bold text-2xl text-ink">ภาพรวมการเรียนรู้</h1>
          <p className="text-[13px] text-muted">
            มุมมองเจาะลึกเฉพาะการเรียนรู้ — แยกตามระดับและรูปแบบรายวิชา ไม่ซ้ำกับ KPI องค์กรในแดชบอร์ดผู้บริหาร
          </p>
        </div>
        <select
          value={dateRange}
          onChange={(e) => setDateRange(e.target.value)}
          className="rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
        >
          {DATE_RANGES.map((r) => (
            <option key={r.value} value={r.value}>{r.label}</option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-5 mb-6">
        <div className="rounded-2xl p-5 border border-gray-200 bg-white">
          <div className="text-[13.5px] font-bold text-ink mb-1 flex items-center gap-1.5">
            <Layers size={15} className="text-teal" /> อัตราเรียนจบแยกตามระดับรายวิชา
          </div>
          <p className="text-[11px] text-muted mb-3">ถ่วงน้ำหนักตามจำนวนผู้เรียนจริงต่อรายวิชา · เป้าหมาย {TARGET_COMPLETION}%</p>
          {byLevel.length === 0 ? (
            <div className="text-[12px] text-muted py-4 text-center">ยังไม่มีข้อมูล</div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {byLevel.map((l) => (
                <div key={l.level} className="flex items-center gap-3">
                  <div className="w-28 text-[11.5px] text-ink font-semibold shrink-0">{LEVEL_LABEL[l.level]}</div>
                  <div className="flex-1 h-6 rounded-md bg-gray-100 overflow-hidden">
                    <div
                      className="h-full bg-teal rounded-md"
                      style={{ width: `${Math.max(2, (l.completionRate / maxLevelRate) * 100)}%` }}
                    />
                  </div>
                  {/* ตัวเลข % แยกออกมานอกหลอดเสมอ — เดิมวางไว้ในหลอดสี ซึ่งมี
                      ความกว้างขั้นต่ำ 6% เพื่อให้เห็นหลอดแม้ completionRate จะ
                      เป็น 0 แต่ที่ความกว้างแค่ 6% ตัวเลขไม่พอที่จะแสดงครบใน
                      พื้นที่ overflow-hidden ทำให้ "0%" เหลือแค่ "%" — แยกออก
                      มาแก้ปัญหานี้ถาวรไม่ว่าหลอดจะแคบแค่ไหน */}
                  <div className="w-10 text-[11px] font-bold shrink-0 text-right" style={{ color: targetColor(l.completionRate) }}>
                    {l.completionRate}%
                  </div>
                  <div className="w-20 text-[10.5px] text-muted shrink-0 text-right">{l.learners} ผู้เรียน</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl p-5 border border-gray-200 bg-white">
          <div className="text-[13.5px] font-bold text-ink mb-1 flex items-center gap-1.5">
            <ListVideo size={15} className="text-teal" /> อัตราเรียนจบแยกตามรูปแบบการเรียน
          </div>
          <p className="text-[11px] text-muted mb-3">รายวิชาหนึ่งอาจนับได้หลายรูปแบบพร้อมกัน · เป้าหมาย {TARGET_COMPLETION}%</p>
          {byFormat.length === 0 ? (
            <div className="text-[12px] text-muted py-4 text-center">ยังไม่มีข้อมูล</div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {byFormat.map((f) => (
                <div key={f.format} className="flex items-center gap-3">
                  <div className="w-28 text-[11.5px] text-ink font-semibold shrink-0">{f.format}</div>
                  <div className="flex-1 h-6 rounded-md bg-gray-100 overflow-hidden">
                    <div
                      className="h-full bg-amber rounded-md"
                      style={{ width: `${Math.max(2, (f.completionRate / maxFormatRate) * 100)}%` }}
                    />
                  </div>
                  <div className="w-10 text-[11px] font-bold shrink-0 text-right" style={{ color: targetColor(f.completionRate) }}>
                    {f.completionRate}%
                  </div>
                  <div className="w-20 text-[10.5px] text-muted shrink-0 text-right">{f.learners} ผู้เรียน</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white p-5">
        <div className="flex items-center gap-2 mb-1">
          <AlertTriangle size={15} className="text-red" />
          <span className="text-[13.5px] font-bold text-ink">รายวิชาที่อัตราเรียนจบต่ำที่สุด</span>
        </div>
        <p className="text-[11px] text-muted mb-3">
          เฉพาะรายวิชาที่มีผู้เรียนจริงในช่วงเวลาที่เลือก — ตัวเลขต่ำสุด 6 อันดับแรก · เป้าหมาย {TARGET_COMPLETION}%
        </p>
        {lowestCompleting.length === 0 ? (
          <div className="text-[12px] text-muted py-4 text-center">ยังไม่มีข้อมูล</div>
        ) : (
          <div className="flex flex-col gap-2">
            {lowestCompleting.map((p) => (
              <Link
                key={p.courseId}
                href={`/admin/courses`}
                className="flex items-center justify-between rounded-lg px-3 py-2 hover:bg-gray-50 text-[12.5px] gap-3"
              >
                <div className="min-w-0">
                  <div>
                    <span className="font-semibold text-ink">{p.code}</span>
                    <span className="text-muted"> — {p.title}</span>
                    <span className="text-muted"> · {p.learners} ผู้เรียน</span>
                  </div>
                  {/* แผนกที่ได้รับผลกระทบจริง (จาก targetAudience ที่ sync กับ
                      แผนกจริงแล้ว) — บอกว่า "ใคร" ในองค์กรเสี่ยงจากอัตราเรียน
                      จบต่ำนี้ ไม่ใช่แค่ชื่อคอร์สลอยๆ ที่ต้องเดาเอง */}
                  {p.course?.targetAudience && p.course.targetAudience.length > 0 && (
                    <div className="text-[10.5px] text-muted truncate mt-0.5">
                      แผนกที่เกี่ยวข้อง: {p.course.targetAudience.join(", ")}
                    </div>
                  )}
                </div>
                <span className="font-bold shrink-0" style={{ color: targetColor(p.completionRate) }}>
                  {p.completionRate}%
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
