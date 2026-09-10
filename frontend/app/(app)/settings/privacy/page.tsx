"use client";

import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { api, PdpaDataSubjectRequest, PdpaRequestType } from "@/lib/api";
import { Pill } from "@/components/ui/Pill";

// สิทธิ PDPA ของพนักงาน (ยื่นคำขอ access/erasure/rectification + ดูสถานะ) —
// ปิด gap ที่ backend (backend/src/pdpa/pdpa.module.ts) รองรับสิทธิ์นี้ครบมา
// นานแล้ว (POST/GET /pdpa/requests, /pdpa/requests/mine) แต่ไม่มีหน้าให้
// พนักงานใช้จริงเลยสักหน้า การรับทราบ Privacy Notice (PrivacyNoticeGate)
// เป็นคนละเรื่อง — นี่คือการ "ใช้สิทธิ" ต่อข้อมูลของตัวเอง ไม่ใช่แค่รับทราบ
const REQUEST_TYPE_LABEL: Record<PdpaRequestType, string> = {
  access: "ขอเข้าถึงข้อมูล (Access)",
  erasure: "ขอให้ลบข้อมูล (Erasure)",
  rectification: "ขอแก้ไขข้อมูลที่ไม่ถูกต้อง (Rectification)",
};

const STATUS_LABEL: Record<PdpaDataSubjectRequest["status"], { label: string; tone: "neutral" | "amber" | "teal" | "red" | "sky" }> = {
  pending: { label: "รอดำเนินการ", tone: "amber" },
  in_progress: { label: "กำลังดำเนินการ", tone: "sky" },
  completed: { label: "เสร็จสิ้น", tone: "teal" },
  rejected: { label: "ปฏิเสธคำขอ", tone: "red" },
};

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString("th-TH", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  } catch {
    return iso;
  }
}

export default function PrivacyRightsPage() {
  const [requests, setRequests] = useState<PdpaDataSubjectRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [requestType, setRequestType] = useState<PdpaRequestType>("access");
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    api.pdpa
      .listMine()
      .then(setRequests)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const handleSubmit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await api.pdpa.createRequest(requestType, details.trim() || undefined);
      setDetails("");
      load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <div className="flex items-center gap-2 mb-1">
        <ShieldCheck size={20} className="text-teal" />
        <h1 className="font-bold text-2xl text-ink">สิทธิ PDPA ของฉัน</h1>
      </div>
      <p className="text-[12.5px] text-muted mb-6">
        คุณมีสิทธิ์ขอเข้าถึง แก้ไข หรือขอให้ลบข้อมูลส่วนบุคคลของคุณในระบบนี้ตามกฎหมาย PDPA — ยื่นคำขอด้านล่าง แอดมินจะตรวจสอบและดำเนินการ
      </p>

      {error && <div className="text-[12px] text-red bg-redbg rounded-lg px-3 py-2 mb-4">{error}</div>}

      <div className="rounded-2xl border border-gray-200 bg-white p-5 mb-6">
        <div className="text-[13px] font-bold text-ink mb-3">ยื่นคำขอใหม่</div>
        <div className="flex flex-col gap-3">
          <select
            value={requestType}
            onChange={(e) => setRequestType(e.target.value as PdpaRequestType)}
            className="rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
          >
            {Object.entries(REQUEST_TYPE_LABEL).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <textarea
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder="รายละเอียดเพิ่มเติม (ไม่บังคับ) — เช่น ข้อมูลส่วนใดที่ต้องการให้แก้ไข"
            rows={3}
            className="rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
          />
          <button
            onClick={handleSubmit}
            disabled={submitting}
            className="self-start rounded-lg px-4 py-2 bg-teal text-white text-[12.5px] font-semibold disabled:opacity-50"
          >
            {submitting ? "กำลังส่ง..." : "ยื่นคำขอ"}
          </button>
        </div>
      </div>

      <div className="text-[13px] font-bold text-ink mb-3">คำขอที่ยื่นไว้ ({requests.length})</div>
      {loading ? (
        <div className="text-[12.5px] text-muted">กำลังโหลด...</div>
      ) : requests.length === 0 ? (
        <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center text-[12.5px] text-muted">
          ยังไม่มีคำขอที่ยื่นไว้
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {requests.map((r) => {
            const statusMeta = STATUS_LABEL[r.status];
            const checklistDone = r.erasureChecklist?.filter((c) => c.done).length ?? 0;
            const checklistTotal = r.erasureChecklist?.length ?? 0;
            return (
              <div key={r.requestId} className="rounded-xl border border-gray-200 bg-white p-4">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-[13px] font-semibold text-ink">{REQUEST_TYPE_LABEL[r.requestType]}</span>
                  <Pill tone={statusMeta.tone}>{statusMeta.label}</Pill>
                </div>
                <div className="text-[11.5px] text-muted">ยื่นเมื่อ {formatDate(r.requestedAt)}</div>
                {r.details && <div className="text-[12px] text-ink mt-2">{r.details}</div>}
                {r.requestType === "erasure" && checklistTotal > 0 && (
                  <div className="text-[11px] text-muted mt-2">ตรวจสอบข้อมูลแล้ว {checklistDone}/{checklistTotal} รายการ</div>
                )}
                {r.resolutionNote && (
                  <div className="text-[12px] text-ink mt-2 rounded-lg bg-[#F5F6F8] p-2.5">
                    <span className="font-semibold">หมายเหตุจากแอดมิน:</span> {r.resolutionNote}
                  </div>
                )}
                {r.handledAt && <div className="text-[11px] text-muted mt-1">ดำเนินการล่าสุด {formatDate(r.handledAt)}</div>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
