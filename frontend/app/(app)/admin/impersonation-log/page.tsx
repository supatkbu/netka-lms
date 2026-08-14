"use client";

import { useEffect, useState } from "react";
import { Eye } from "lucide-react";
import { api } from "@/lib/api";

interface ImpersonationLogRow {
  logId: string;
  adminUserId: string;
  adminDisplayName?: string;
  targetUserId: string;
  targetDisplayName?: string;
  route?: string;
  createdAt: string;
}

// Read-only view of the impersonation_audit_logs table (see
// backend/src/audit/impersonation-audit-log.entity.ts) — the mitigation for
// "any admin can view any employee's data with no finer-grained permission
// gating": this doesn't restrict who can impersonate, it makes every
// impersonation event fully visible/reviewable after the fact. Mirrors the
// "ประวัติการแก้ไข" audit list styling already used on
// admin/users/[userId]/page.tsx, just as its own top-level page since this
// log spans every employee, not one person's record.
export default function ImpersonationLogPage() {
  const [rows, setRows] = useState<ImpersonationLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    api.audit
      .listImpersonation()
      .then(setRows)
      .catch((err: any) => setLoadError(err.message ?? "โหลดข้อมูลไม่สำเร็จ"))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <div className="flex items-center gap-2 mb-2">
        <Eye size={20} className="text-teal" />
        <h1 className="font-bold text-2xl text-ink">ประวัติการดูข้อมูลแทนผู้ใช้ (View As)</h1>
      </div>
      <p className="text-[12.5px] text-muted mb-6">
        บันทึกทุกครั้งที่แอดมินเลือกดูมุมมองพนักงานคนใดคนหนึ่งผ่านฟีเจอร์ "กำลังดูมุมมองพนักงานในฐานะแอดมิน" —
        หนึ่งแถวต่อการสลับพนักงานหนึ่งครั้ง ไม่ใช่ทุกคำขอ API ระหว่างที่กำลังดูอยู่
      </p>

      {loadError && (
        <div className="rounded-xl px-4 py-2.5 mb-4 bg-redbg text-red text-[12.5px]">{loadError}</div>
      )}

      <div className="rounded-2xl border border-gray-200 bg-white p-6">
        {loading ? (
          <div className="text-[12.5px] text-muted">กำลังโหลด...</div>
        ) : rows.length === 0 ? (
          <div className="text-[12.5px] text-muted">ยังไม่มีประวัติการดูข้อมูลแทนผู้ใช้</div>
        ) : (
          <div className="flex flex-col gap-2 overflow-y-auto" style={{ maxHeight: 560 }}>
            {rows.map((r) => (
              <div key={r.logId} className="rounded-lg bg-[#F5F6F8] px-3 py-2 text-[12px]">
                <div className="text-ink">
                  <strong>{r.adminDisplayName ?? r.adminUserId}</strong> ดูข้อมูลของ{" "}
                  <strong>{r.targetDisplayName ?? r.targetUserId}</strong>
                  {r.route ? <span className="text-muted"> · หน้า {r.route}</span> : null}
                </div>
                <div className="text-[10.5px] text-muted mt-0.5">
                  {new Date(r.createdAt).toLocaleString("th-TH")}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
