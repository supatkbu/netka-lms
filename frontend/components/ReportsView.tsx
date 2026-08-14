"use client";

import { useEffect, useState } from "react";
import { Download, FileBarChart } from "lucide-react";
import { api, ExecutiveSummary } from "@/lib/api";

const DATE_RANGES = [
  { value: "last-month", label: "เดือนล่าสุด" },
  { value: "last-quarter", label: "ไตรมาสล่าสุด" },
  { value: "last-year", label: "ปีล่าสุด" },
  { value: "all", label: "ทั้งหมด" },
];

// Client-side CSV export — the numbers are already real (from
// ExecutiveSummary), this just re-serializes what's already on screen.
// No backend report-generation/storage exists, so there's no "saved
// reports" history here, only an on-demand export of the current view.
function downloadCsv(filename: string, rows: (string | number)[][]) {
  const csv = rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// Shared by /executive/reports and /admin/reports — same data
// (GET /dashboard/executive, already @Roles("executive","admin")), so admin
// gets the same real KPI/department/course exports instead of a second
// report-generation system built from scratch.
export function ReportsView() {
  const [dateRange, setDateRange] = useState("last-quarter");
  const [summary, setSummary] = useState<ExecutiveSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api.dashboard.executive(dateRange).then(setSummary).finally(() => setLoading(false));
  }, [dateRange]);

  if (loading && !summary) return <div className="p-8 text-sm text-muted">กำลังโหลด...</div>;
  if (!summary) return null;

  const exportSummary = () =>
    downloadCsv(`summary-${dateRange}.csv`, [
      ["ตัวชี้วัด", "ค่า"],
      ["อัตราเรียนจบ", `${summary.completionRate}%`],
      ["ผู้เรียนที่ใช้งานอยู่", `${summary.activeLearners.active}/${summary.activeLearners.total}`],
      ["ชั่วโมงการเรียน", summary.learningHours],
      ["การปฏิบัติตามรายวิชาบังคับ", `${summary.mandatoryCompliance.rate}%`],
      ["อัตราสอบผ่าน", `${summary.assessmentPassRate}%`],
      ["ผู้เรียนที่เกินกำหนด", summary.overdueLearners],
      ["Certification Active", summary.certification.active],
      ["ใบประกาศนียบัตรใกล้หมดอายุ", summary.certification.expiring],
      ["Certification Expired", summary.certification.expired],
    ]);

  const exportDepartments = () =>
    downloadCsv(`department-performance-${dateRange}.csv`, [
      ["แผนก", "จำนวนลงทะเบียน", "อัตราเรียนจบ", "คะแนนเฉลี่ย", "ชั่วโมงการเรียน", "การปฏิบัติตามรายวิชาบังคับ"],
      ...summary.departmentPerformance.map((d) => [
        d.department, d.enrollmentCount, `${d.completionRate}%`, d.avgScore, d.learningHours, `${d.mandatoryComplianceRate}%`,
      ]),
    ]);

  const exportCourses = () =>
    downloadCsv(`course-performance-${dateRange}.csv`, [
      ["รหัสวิชา", "ชื่อรายวิชา", "ผู้เรียน", "อัตราเรียนจบ", "อัตราผ่าน"],
      ...summary.coursePerformance.map((c) => [c.code, c.title, c.learners, `${c.completionRate}%`, `${c.passRate}%`]),
    ]);

  const reports = [
    { title: "สรุป KPI", desc: "อัตราเรียนจบ ผู้เรียนที่ใช้งานอยู่ การปฏิบัติตามบังคับ และตัวชี้วัดหลัก", onExport: exportSummary },
    { title: "ผลการเรียนรู้แยกแผนก", desc: "Department Performance ranking ทั้งหมด", onExport: exportDepartments, disabled: summary.departmentPerformance.length === 0 },
    { title: "ผลการเรียนรู้แยกรายวิชา", desc: "Course Performance — ผู้เรียน, Completion, Pass Rate", onExport: exportCourses, disabled: summary.coursePerformance.length === 0 },
  ];

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="font-bold text-2xl text-ink">รายงาน / Analytics</h1>
          <p className="text-[13px] text-muted">ส่งออกข้อมูลการเรียนรู้เป็นไฟล์ CSV</p>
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

      <div className="flex flex-col gap-3">
        {reports.map((r) => (
          <div key={r.title} className="rounded-2xl border border-gray-200 bg-white p-5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="rounded-xl p-2.5 bg-tealbg">
                <FileBarChart size={18} className="text-teal" />
              </div>
              <div>
                <div className="text-[13.5px] font-bold text-ink">{r.title}</div>
                <div className="text-[11.5px] text-muted">{r.desc}</div>
              </div>
            </div>
            <button
              onClick={r.onExport}
              disabled={r.disabled}
              className="flex items-center gap-2 rounded-lg px-4 py-2 border border-gray-200 text-[12.5px] font-semibold disabled:opacity-40"
            >
              <Download size={14} /> ส่งออก CSV
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
