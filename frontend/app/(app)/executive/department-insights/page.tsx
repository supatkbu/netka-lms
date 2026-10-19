"use client";

import { useEffect, useState } from "react";
import { Building2 } from "lucide-react";
import { api, DEPARTMENTS, ExecutiveSummary } from "@/lib/api";
import { Pill } from "@/components/ui/Pill";

const DATE_RANGES = [
  { value: "last-month", label: "เดือนล่าสุด" },
  { value: "last-quarter", label: "ไตรมาสล่าสุด" },
  { value: "last-year", label: "ปีล่าสุด" },
  { value: "all", label: "ทั้งหมด" },
];

export default function DepartmentInsightsPage() {
  const [dateRange, setDateRange] = useState("last-quarter");
  const [department, setDepartment] = useState("");
  const [summary, setSummary] = useState<ExecutiveSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api.dashboard.executive(dateRange, department || undefined).then(setSummary).finally(() => setLoading(false));
  }, [dateRange, department]);

  if (loading && !summary) return <div className="p-8 text-sm text-muted">กำลังโหลด...</div>;
  if (!summary) return null;


  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="font-bold text-2xl text-ink">ข้อมูลเชิงลึกแผนก</h1>
          <p className="text-[13px] text-muted">ผลการเรียนรู้แยกตามแผนก</p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value)}
            className="rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
          >
            {DATE_RANGES.map((r) => (
              <option key={r.value} value={r.value}>{r.label}</option>
            ))}
          </select>
          <select
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
          >
            <option value="">แผนก: ทั้งหมด</option>
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white p-5 mb-6">
        <div className="flex items-center gap-2 mb-4">
          <Building2 size={16} className="text-teal" />
          <span className="text-[13.5px] font-bold text-ink">อัตราเรียนจบแยกแผนก</span>
        </div>
        {summary.departmentPerformance.length === 0 ? (
          <div className="text-[12px] text-muted">ยังไม่มีข้อมูล</div>
        ) : (
          <div className="flex flex-col gap-2">
            {summary.departmentPerformance.map((d) => (
              <div key={d.department} className="flex items-center gap-3">
                <div className="w-24 text-[11.5px] text-ink font-semibold shrink-0">{d.department}</div>
                <div className="flex-1 h-6 rounded-md bg-gray-100 overflow-hidden">
                  {/* No enrollments = no data: draw no bar at all (a sliver would read as a tiny real value). */}
                  {d.enrollmentCount > 0 && (
                    <div
                      className="h-full bg-teal rounded-md"
                      style={{ width: `${Math.min(100, Math.max(0, d.completionRate))}%` }}
                    />
                  )}
                </div>
                <div className="w-20 text-[11px] font-bold text-ink shrink-0 text-right">
                  {d.enrollmentCount > 0 ? `${d.completionRate}%` : <span className="font-normal text-muted">ไม่มีข้อมูล</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white p-5">
        <div className="text-[13.5px] font-bold text-ink mb-3">รายละเอียดแยกแผนก</div>
        {summary.departmentPerformance.length === 0 ? (
          <div className="text-[12px] text-muted">ยังไม่มีข้อมูล</div>
        ) : (
          <table className="w-full text-[12px]">
            <thead>
              <tr className="text-left text-muted border-b border-gray-100">
                <th className="pb-2">อันดับ</th>
                <th className="pb-2">แผนก</th>
                <th className="pb-2">จำนวนลงทะเบียน</th>
                <th className="pb-2">อัตราเรียนจบ</th>
                <th className="pb-2">คะแนนเฉลี่ย</th>
                <th className="pb-2">ชั่วโมงการเรียน</th>
                <th className="pb-2">ปฏิบัติตามรายวิชาบังคับ</th>
              </tr>
            </thead>
            <tbody>
              {summary.departmentPerformance.map((d, i) => (
                <tr key={d.department} className="border-b border-gray-50 last:border-0">
                  <td className="py-1.5 font-semibold text-ink">#{i + 1}</td>
                  <td className="py-1.5 font-semibold text-ink">{d.department}</td>
                  <td className="py-1.5">{d.enrollmentCount}</td>
                  {/* enrollmentCount === 0 ต้องแยกจาก "เรียนจบ 0%" จริงๆ —
                      ไม่งั้น "ยังไม่มีใครลงทะเบียนเลย" กับ "ลงทะเบียนแล้วแต่
                      ไม่มีใครผ่านสักคน" จะแสดงเป็น "0%" เหมือนกันทั้งคู่ */}
                  <td className="py-1.5">
                    {d.enrollmentCount === 0 ? (
                      <span className="text-muted">ยังไม่มีข้อมูล</span>
                    ) : (
                      <span className="text-teal font-semibold">{d.completionRate}%</span>
                    )}
                  </td>
                  <td className="py-1.5">{d.attemptCount === 0 ? <span className="text-muted">ยังไม่มีข้อมูล</span> : d.avgScore}</td>
                  <td className="py-1.5">{d.learningHours.toLocaleString()}</td>
                  {/* assignedCount === 0 คือ "ยังไม่ได้กำหนดวิชาบังคับให้แผนก
                      นี้เลย" ซึ่งเป็นคนละเรื่องกับ "กำหนดแล้วแต่ยังไม่ผ่าน"
                      — ทั้งสองกรณี mandatoryComplianceRate จะเท่ากับ 0 พอดี
                      (ตัวหารเป็น 0 ก็ได้ 0 เหมือนกัน) จึงต้องเช็ค assignedCount
                      แยกต่างหาก ไม่งั้นทุกแผนกจะโชว์ป้ายแดง "ไม่ผ่านเกณฑ์"
                      ทั้งที่จริงๆ ยังไม่มีกฎบังคับเรียนตั้งอยู่เลยสักข้อ */}
                  <td className="py-1.5">
                    {d.assignedCount === 0 ? (
                      <Pill tone="neutral">ยังไม่มีวิชาบังคับ</Pill>
                    ) : (
                      <Pill tone={d.mandatoryComplianceRate >= 80 ? "teal" : d.mandatoryComplianceRate >= 50 ? "amber" : "red"}>
                        {d.mandatoryComplianceRate}%
                      </Pill>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
