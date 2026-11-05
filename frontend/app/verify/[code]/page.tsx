"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { CheckCircle2, XCircle } from "lucide-react";
import { api } from "@/lib/api";

type VerifyResult = Awaited<ReturnType<typeof api.certificates.verify>>;

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

// Public certificate verification (Workflow 29) — reachable without login
// (see middleware.ts's matcher exclusion) so a third party holding only the
// printed certificate/code can confirm it's real, the same trust anyone
// would place in the physical/PDF document itself.
export default function VerifyCertificatePage() {
  const params = useParams<{ code: string }>();
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.certificates
      .verify(params.code)
      .then(setResult)
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [params.code]);

  return (
    <div className="min-h-screen flex items-center justify-center p-6" style={{ background: "#101828" }}>
      <div className="w-full max-w-md rounded-2xl bg-white p-7">
        <div className="text-center mb-5">
          <div className="text-[13px] font-bold text-teal tracking-wide">NETKA ACADEMY</div>
          <div className="text-[15px] font-semibold text-ink mt-1">ตรวจสอบใบประกาศนียบัตร</div>
        </div>

        {loading && <div className="text-center text-[13px] text-muted py-8">กำลังตรวจสอบ...</div>}

        {!loading && error && (
          <div className="text-center py-6">
            <XCircle size={40} className="text-red mx-auto mb-3" />
            <div className="text-[13.5px] font-semibold text-ink mb-1">ไม่สามารถยืนยันได้</div>
            <div className="text-[12.5px] text-muted">{error}</div>
          </div>
        )}

        {!loading && result && (
          <div>
            <div className="text-center py-4">
              {result.revoked || result.expired ? (
                <XCircle size={40} className="text-red mx-auto mb-3" />
              ) : (
                <CheckCircle2 size={40} className="text-teal mx-auto mb-3" />
              )}
              <span
                className={`inline-block text-[11px] font-bold px-3 py-1 rounded-full ${
                  result.revoked || result.expired ? "bg-redbg text-red" : "bg-tealbg text-teal"
                }`}
              >
                {/* Checked before `expired` — a revoked certificate is the
                    more specific/important fact to surface (it was pulled
                    back after a progress reset, see
                    CertificatesService.revokeForCourseReset), not just "old" */}
                {result.revoked
                  ? "ใบประกาศนียบัตรถูกเพิกถอนแล้ว"
                  : result.expired
                    ? "ใบประกาศนียบัตรหมดอายุแล้ว"
                    : "ใบประกาศนียบัตรถูกต้อง"}
              </span>
            </div>

            <div className="border-t border-gray-200 mt-3 pt-4 flex flex-col gap-2.5 text-[13px]">
              <Row label="ผู้ได้รับ" value={result.userDisplayName} />
              <Row label="รายวิชา" value={result.courseTitle} />
              <Row label="เลขที่ใบประกาศนียบัตร" value={result.certificateNumber} />
              <Row label="วันที่ผ่านการทดสอบ" value={formatDate(result.issuedAt)} />
              <Row label="ใช้ได้ถึง" value={formatDate(result.expiresAt)} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted">{label}</span>
      <span className="font-semibold text-ink text-right">{value}</span>
    </div>
  );
}
