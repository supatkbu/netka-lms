"use client";

import { useEffect, useState } from "react";
import { UserCheck } from "lucide-react";
import { api } from "@/lib/api";

type Row = Awaited<ReturnType<typeof api.team.newLogins>>[number];

const ROLE_LABEL: Record<string, string> = { employee: "พนักงาน", manager: "หัวหน้างาน", executive: "ผู้บริหาร", admin: "ผู้ดูแลระบบ" };

function formatThai(iso: string): string {
  return new Date(iso).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" });
}

// Who signed in for the first time recently, and what is still missing for each
// (roster match, department, supervisor) so an admin knows who needs attention.
export function NewLoginsPanel() {
  const [days, setDays] = useState(14);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setRows(null);
    setError(null);
    api.team.newLogins(days).then(setRows).catch((e) => setError(e?.message ?? "โหลดข้อมูลไม่สำเร็จ"));
  };
  useEffect(load, [days]);

  const needAttention = rows?.filter((r) => r.issues.length > 0).length ?? 0;

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2">
          <UserCheck size={18} />
          <h3 className="text-[15px] font-bold">พนักงานที่เพิ่ง login ครั้งแรก</h3>
          {rows && (
            <span className="text-[12px] text-muted">
              {rows.length} คน{needAttention > 0 ? ` · ต้องตรวจ ${needAttention} คน` : ""}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-lg border border-gray-200 px-2 py-1 text-[13px]">
            <option value={1}>1 วันล่าสุด</option>
            <option value={7}>7 วันล่าสุด</option>
            <option value={14}>14 วันล่าสุด</option>
            <option value={30}>30 วันล่าสุด</option>
          </select>
          <button onClick={load} className="rounded-lg border border-gray-200 px-3 py-1 text-[13px] font-semibold">
            รีเฟรช
          </button>
        </div>
      </div>
      {error && <div className="text-[13px] text-red-600">{error}</div>}
      {!rows && !error && <div className="text-[13px] text-muted">กำลังโหลด...</div>}
      {rows && rows.length === 0 && <div className="text-[13px] text-muted">ไม่มีพนักงานที่ login ครั้งแรกในช่วงนี้</div>}
      {rows && rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-left text-muted border-b border-gray-100">
                <th className="py-2 pr-3">ชื่อ</th>
                <th className="py-2 pr-3">login ครั้งแรก</th>
                <th className="py-2 pr-3">สิทธิ์</th>
                <th className="py-2 pr-3">แผนก</th>
                <th className="py-2 pr-3">หัวหน้า</th>
                <th className="py-2">สถานะ</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.userId} className="border-b border-gray-50 align-top">
                  <td className="py-2 pr-3">
                    <div className="font-semibold">{r.name}</div>
                    <div className="text-[12px] text-muted">{r.email ?? ""}</div>
                  </td>
                  <td className="py-2 pr-3 whitespace-nowrap">{formatThai(r.firstLoginAt)}</td>
                  <td className="py-2 pr-3">{r.role ? ROLE_LABEL[r.role] ?? r.role : "—"}</td>
                  <td className="py-2 pr-3">{r.department ?? "—"}</td>
                  <td className="py-2 pr-3">{r.supervisor ?? "—"}</td>
                  <td className="py-2">
                    {r.issues.length === 0 ? (
                      <span className="text-green-700">ครบแล้ว</span>
                    ) : (
                      <ul className="text-amber-700">
                        {r.issues.map((i) => (
                          <li key={i}>• {i}</li>
                        ))}
                      </ul>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
