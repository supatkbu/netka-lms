"use client";

import { useEffect, useState } from "react";
import { Download, ShieldCheck } from "lucide-react";
import { api, PdpaDataSubjectRequest, PdpaRequestStatus } from "@/lib/api";
import { Pill } from "@/components/ui/Pill";
import { safeDisplayName } from "@/lib/displayName";

// คิวคำขอ PDPA (admin) — access/erasure/rectification ที่พนักงานยื่นเข้ามา
// จาก /settings/privacy ปิด gap ที่ backend (backend/src/pdpa/pdpa.module.ts)
// รองรับ list/get/update/export มานานแล้วแต่ไม่มีหน้าจัดการเลย
const REQUEST_TYPE_LABEL: Record<PdpaDataSubjectRequest["requestType"], string> = {
  access: "ขอเข้าถึงข้อมูล",
  erasure: "ขอให้ลบข้อมูล",
  rectification: "ขอแก้ไขข้อมูล",
};

const STATUS_LABEL: Record<PdpaRequestStatus, { label: string; tone: "neutral" | "amber" | "teal" | "red" | "sky" }> = {
  pending: { label: "รอดำเนินการ", tone: "amber" },
  in_progress: { label: "กำลังดำเนินการ", tone: "sky" },
  completed: { label: "เสร็จสิ้น", tone: "teal" },
  rejected: { label: "ปฏิเสธคำขอ", tone: "red" },
};

const STATUS_FILTERS: { value: PdpaRequestStatus | ""; label: string }[] = [
  { value: "", label: "ทั้งหมด" },
  { value: "pending", label: "รอดำเนินการ" },
  { value: "in_progress", label: "กำลังดำเนินการ" },
  { value: "completed", label: "เสร็จสิ้น" },
  { value: "rejected", label: "ปฏิเสธคำขอ" },
];

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString("th-TH", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  } catch {
    return iso;
  }
}

function RequestCard({
  request,
  requesterName,
  onUpdated,
}: {
  request: PdpaDataSubjectRequest;
  requesterName: string;
  onUpdated: (updated: PdpaDataSubjectRequest) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [status, setStatus] = useState<PdpaRequestStatus>(request.status);
  const [note, setNote] = useState(request.resolutionNote ?? "");
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const statusMeta = STATUS_LABEL[request.status];

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const updated = await api.pdpa.updateRequest(request.requestId, { status, resolutionNote: note });
      onUpdated(updated);
      setExpanded(false);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleChecklistToggle = async (table: string) => {
    setError(null);
    try {
      const updated = await api.pdpa.updateRequest(request.requestId, { checklistTable: table });
      onUpdated(updated);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    setError(null);
    try {
      const data = await api.pdpa.exportRequestData(request.requestId);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `pdpa-export-${request.requestId}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-[13px] font-semibold text-ink">{requesterName} — {REQUEST_TYPE_LABEL[request.requestType]}</div>
          <div className="text-[11.5px] text-muted">ยื่นเมื่อ {formatDate(request.requestedAt)}</div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Pill tone={statusMeta.tone}>{statusMeta.label}</Pill>
          <button
            onClick={() => setExpanded((v) => !v)}
            className="rounded-lg border border-gray-200 px-3 py-1.5 text-[11.5px] font-semibold text-ink hover:bg-gray-50"
          >
            {expanded ? "ปิด" : "จัดการ"}
          </button>
        </div>
      </div>

      {request.details && <div className="text-[12px] text-ink mt-2">{request.details}</div>}

      {expanded && (
        <div className="mt-3 pt-3 border-t border-gray-200 flex flex-col gap-3">
          {error && <div className="text-[11.5px] text-red bg-redbg rounded-lg px-2.5 py-1.5">{error}</div>}

          {request.requestType === "erasure" && request.erasureChecklist && (
            <div>
              <div className="text-[11.5px] font-semibold text-ink mb-1.5">
                ตรวจสอบทีละตาราง ({request.erasureChecklist.filter((c) => c.done).length}/{request.erasureChecklist.length})
              </div>
              <div className="flex flex-col gap-1">
                {request.erasureChecklist.map((row) => (
                  <label key={row.table} className="flex items-center gap-2 text-[12px] text-ink">
                    <input type="checkbox" checked={row.done} disabled={row.done} onChange={() => handleChecklistToggle(row.table)} />
                    <span className={row.done ? "line-through text-muted" : ""}>{row.table}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {request.requestType === "access" && (
            <button
              onClick={handleExport}
              disabled={request.status !== "in_progress" || exporting}
              title={request.status !== "in_progress" ? "ต้องตั้งสถานะเป็นกำลังดำเนินการก่อนจึงดาวน์โหลดได้" : undefined}
              className="self-start inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-[11.5px] font-semibold text-ink hover:bg-gray-50 disabled:opacity-40"
            >
              <Download size={13} aria-hidden="true" /> {exporting ? "กำลังสร้างไฟล์..." : "ดาวน์โหลดข้อมูล (JSON)"}
            </button>
          )}

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as PdpaRequestStatus)}
            className="rounded-lg border border-gray-200 px-3 py-2 text-[12px]"
          >
            {(["pending", "in_progress", "completed", "rejected"] as PdpaRequestStatus[]).map((s) => (
              <option key={s} value={s}>{STATUS_LABEL[s].label}</option>
            ))}
          </select>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="หมายเหตุการดำเนินการ (จะแสดงให้ผู้ยื่นคำขอเห็น)"
            rows={2}
            className="rounded-lg border border-gray-200 px-3 py-2 text-[12px]"
          />
          <button
            onClick={handleSave}
            disabled={saving}
            className="self-start rounded-lg px-4 py-1.5 bg-teal text-white text-[12px] font-semibold disabled:opacity-50"
          >
            {saving ? "กำลังบันทึก..." : "บันทึก"}
          </button>
        </div>
      )}
    </div>
  );
}

export default function AdminPdpaRequestsPage() {
  const [requests, setRequests] = useState<PdpaDataSubjectRequest[]>([]);
  const [nameById, setNameById] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<PdpaRequestStatus | "">("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    setError(null);
    Promise.all([api.pdpa.listRequests(filter || undefined), api.permissions.listUsers()])
      .then(([reqs, users]) => {
        setRequests(reqs);
        setNameById(Object.fromEntries(users.map((u) => [u.userId, u.userDisplayName])));
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, [filter]);

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <div className="flex items-center gap-2 mb-1">
        <ShieldCheck size={20} className="text-teal" />
        <h1 className="font-bold text-2xl text-ink">คิวคำขอ PDPA</h1>
      </div>
      <p className="text-[12.5px] text-muted mb-4">
        คำขอใช้สิทธิ PDPA (เข้าถึง/ลบ/แก้ไขข้อมูล) ที่พนักงานยื่นเข้ามา — ทุกการดูและแก้ไขถูกบันทึก audit log อัตโนมัติ
      </p>

      <div className="flex items-center gap-2 mb-4">
        {STATUS_FILTERS.map((f) => (
          <button
            key={f.value}
            onClick={() => setFilter(f.value)}
            className={`rounded-lg px-3 py-1.5 text-[11.5px] font-semibold ${
              filter === f.value ? "bg-ink text-white" : "border border-gray-200 text-ink hover:bg-gray-50"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && <div className="text-[12px] text-red bg-redbg rounded-lg px-3 py-2 mb-4">{error}</div>}

      {loading ? (
        <div className="text-[12.5px] text-muted">กำลังโหลด...</div>
      ) : requests.length === 0 ? (
        <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center text-[12.5px] text-muted">ไม่มีคำขอในหมวดนี้</div>
      ) : (
        <div className="flex flex-col gap-3">
          {requests.map((r) => (
            <RequestCard
              key={r.requestId}
              request={r}
              requesterName={safeDisplayName(nameById[r.userId])}
              onUpdated={(updated) => setRequests((prev) => prev.map((p) => (p.requestId === updated.requestId ? updated : p)))}
            />
          ))}
        </div>
      )}
    </div>
  );
}
