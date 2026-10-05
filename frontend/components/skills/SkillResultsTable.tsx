"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Download, Search } from "lucide-react";
import { api, SkillSummaryResponse, SkillSummaryRow, SkillSummaryStatus } from "@/lib/api";
import { LEVEL_MEANING } from "./levels";

const STATUS_BADGE: Record<SkillSummaryStatus, { label: string; cls: string }> = {
  ok: { label: "ดูผลได้", cls: "bg-green-50 text-green-800" },
  no_department: { label: "ยังไม่มีแผนก", cls: "bg-amber-50 text-amber-800" },
  no_policy: { label: "แผนกยังไม่มีนโยบาย", cls: "bg-amber-50 text-amber-800" },
};

function ResultCell({ row }: { row: SkillSummaryRow }) {
  if (row.status !== "ok") {
    return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_BADGE[row.status].cls}`}>{STATUS_BADGE[row.status].label}</span>;
  }
  const pct = row.profileSize ? Math.round((row.atTarget / row.profileSize) * 100) : 0;
  return (
    <div className="flex items-center gap-2 min-w-[140px]">
      <div className="h-2 flex-1 rounded-full bg-gray-100 overflow-hidden">
        <div className="h-full bg-teal" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-[11.5px] tabular-nums text-ink whitespace-nowrap">
        {row.atTarget}/{row.profileSize}
      </span>
    </div>
  );
}

// แอดมิน: ผลทักษะของพนักงานทุกคนในตารางเดียว — คนที่ยังดูผลไม่ได้แสดงเหตุผล
// (ไม่มีแผนก / แผนกไม่มีนโยบาย) พร้อมทางไปแก้ข้อมูล
export function SkillResultsTable({ onOpen, onGoPolicy }: { onOpen: (userId: string) => void; onGoPolicy: () => void }) {
  const [data, setData] = useState<SkillSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [department, setDepartment] = useState("");
  const [status, setStatus] = useState<"" | SkillSummaryStatus>("");
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    api.skillWorkspace
      .adminSummary()
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const departments = useMemo(
    () => [...new Set((data?.rows ?? []).map((r) => r.department).filter((d): d is string => !!d))].sort(),
    [data]
  );

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data?.rows ?? []).filter(
      (r) =>
        (!needle || r.name.toLowerCase().includes(needle) || (r.email ?? "").toLowerCase().includes(needle)) &&
        (!department || (department === "__none__" ? !r.department : r.department === department)) &&
        (!status || r.status === status)
    );
  }, [data, q, department, status]);

  const exportXlsx = async () => {
    setExporting(true);
    try {
      const blob = await api.skillWorkspace.exportAdminSummary();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `skill-results-${new Date().toISOString().slice(0, 10)}.xlsx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  if (loading) return <div className="text-[12.5px] text-muted">กำลังคำนวณผลทักษะของพนักงานทุกคน...</div>;
  if (error && !data) return <div className="text-[12px] text-red bg-redbg rounded-lg px-3 py-2">โหลดไม่สำเร็จ: {error}</div>;
  if (!data) return null;

  const { totals } = data;
  const cards = [
    { label: "พนักงานทั้งหมด", value: totals.employees, onClick: () => setStatus("") },
    { label: "ดูผลทักษะได้", value: totals.ok, onClick: () => setStatus("ok") },
    { label: "ยังไม่มีแผนก", value: totals.noDepartment, onClick: () => setStatus("no_department"), warn: true },
    { label: "แผนกยังไม่มีนโยบาย", value: totals.noPolicy, onClick: () => setStatus("no_policy"), warn: true },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {cards.map((c) => (
          <button
            key={c.label}
            onClick={c.onClick}
            className="rounded-xl border border-gray-200 bg-white p-3 text-left hover:border-teal"
          >
            <div className="text-[11.5px] text-muted">{c.label}</div>
            <div className={`text-2xl font-bold tabular-nums ${c.warn && c.value > 0 ? "text-amber-700" : "text-ink"}`}>{c.value}</div>
          </button>
        ))}
      </div>

      {(totals.noDepartment > 0 || totals.noPolicy > 0) && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[12px] text-amber-900 flex flex-col gap-1">
          <b>ทำไมบางคนยังไม่มีผลทักษะ</b>
          {totals.noDepartment > 0 && (
            <span>
              • {totals.noDepartment} คนยังไม่ได้ตั้งแผนก — ตั้งได้ที่{" "}
              <Link href="/admin/users" className="underline font-semibold">
                จัดการผู้ใช้
              </Link>
            </span>
          )}
          {totals.noPolicy > 0 && (
            <span>
              • {totals.noPolicy} คนอยู่ในแผนกที่ยังไม่มีนโยบายทักษะ ({data.departmentsWithoutPolicy.join(", ")}) —{" "}
              <button onClick={onGoPolicy} className="underline font-semibold">
                ตั้งค่านโยบายแผนก
              </button>
            </span>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <label className="relative flex-1 min-w-[200px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="ค้นหาชื่อหรืออีเมล"
            aria-label="ค้นหาพนักงาน"
            className="w-full rounded-lg border border-gray-200 pl-8 pr-3 py-2 text-[12.5px]"
          />
        </label>
        <select
          value={department}
          onChange={(e) => setDepartment(e.target.value)}
          aria-label="กรองตามแผนก"
          className="rounded-lg border border-gray-200 px-2.5 py-2 text-[12.5px]"
        >
          <option value="">ทุกแผนก</option>
          {departments.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
          <option value="__none__">(ยังไม่มีแผนก)</option>
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as "" | SkillSummaryStatus)}
          aria-label="กรองตามสถานะ"
          className="rounded-lg border border-gray-200 px-2.5 py-2 text-[12.5px]"
        >
          <option value="">ทุกสถานะ</option>
          <option value="ok">ดูผลได้</option>
          <option value="no_department">ยังไม่มีแผนก</option>
          <option value="no_policy">แผนกยังไม่มีนโยบาย</option>
        </select>
        <button
          onClick={exportXlsx}
          disabled={exporting || data.rows.length === 0}
          className="flex items-center gap-2 rounded-lg px-4 py-2 bg-teal text-white text-[12.5px] font-semibold disabled:opacity-40"
        >
          <Download size={14} /> {exporting ? "กำลังสร้างไฟล์..." : "ส่งออก Excel"}
        </button>
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white overflow-x-auto">
        <table className="w-full text-[12.5px]">
          <thead>
            <tr className="text-left text-muted border-b border-gray-200">
              <th className="py-2 px-3 font-semibold">พนักงาน</th>
              <th className="py-2 px-3 font-semibold">แผนก</th>
              <th className="py-2 px-3 font-semibold" title="จำนวนทักษะที่ถึงระดับเป้าหมาย / ทักษะที่ต้องมีทั้งหมด">
                ทักษะที่ถึงเป้า
              </th>
              <th className="py-2 px-3 font-semibold text-right" title="ค่าเฉลี่ยระดับ L0–L5 ของทักษะที่ต้องมี">
                ระดับเฉลี่ย
              </th>
              <th className="py-2 px-3 font-semibold">ทักษะที่ยังขาด</th>
              <th className="py-2 px-3 font-semibold">หัวหน้าประเมิน</th>
              <th className="py-2 px-3"></th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="py-6 text-center text-muted">
                  ไม่พบพนักงานตามเงื่อนไข
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.userId} className="border-b border-gray-100 hover:bg-[#F5F6F8] cursor-pointer" onClick={() => onOpen(r.userId)}>
                <td className="py-2 px-3">
                  <div className="font-semibold text-ink">{r.name}</div>
                  <div className="text-[11px] text-muted">{r.position || r.email || ""}</div>
                </td>
                <td className="py-2 px-3 text-ink">{r.department ?? <span className="text-muted">—</span>}</td>
                <td className="py-2 px-3">
                  <ResultCell row={r} />
                </td>
                <td className="py-2 px-3 text-right tabular-nums" title={r.avgLevel !== null ? LEVEL_MEANING[Math.round(r.avgLevel)] : undefined}>
                  {r.avgLevel !== null ? `L${r.avgLevel}` : "–"}
                </td>
                <td className="py-2 px-3 text-[11.5px] max-w-[260px]" title={r.missingSkills.join(", ")}>
                  {r.status !== "ok" ? (
                    "–"
                  ) : r.missingSkills.length === 0 ? (
                    <span className="text-green-700">ครบตามเป้า</span>
                  ) : (
                    <span className="text-ink">
                      {r.missingSkills.slice(0, 3).join(", ")}
                      {r.missingSkills.length > 3 && <span className="text-muted"> +{r.missingSkills.length - 3}</span>}
                    </span>
                  )}
                </td>
                <td className="py-2 px-3 text-[11.5px]">
                  {r.status !== "ok" ? "–" : r.managerAssessed ? <span className="text-green-700">ประเมินแล้ว</span> : <span className="text-muted">ยังไม่ประเมิน</span>}
                </td>
                <td className="py-2 px-3 text-right">
                  <span className="text-teal text-[11.5px] font-semibold whitespace-nowrap">ดูรายละเอียด →</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <details className="rounded-xl border border-gray-200 bg-white p-3 text-[12px]">
        <summary className="cursor-pointer font-semibold text-ink">ระดับ L0–L5 หมายถึงอะไร และคิดอย่างไร</summary>
        <ul className="mt-2 flex flex-col gap-0.5 text-muted">
          {Object.entries(LEVEL_MEANING).map(([lv, meaning]) => (
            <li key={lv}>
              <b className="text-ink">L{lv}</b> — {meaning}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-muted">
          ผลการเรียน (คอร์ส แบบทดสอบ งานปฏิบัติ) ให้ระดับได้สูงสุด L3 · L4–L5 ต้องมาจากหัวหน้าประเมิน · ถ้าหัวหน้าประเมินแล้ว ใช้ผลประเมินล่าสุดของหัวหน้า
        </p>
      </details>
    </div>
  );
}
