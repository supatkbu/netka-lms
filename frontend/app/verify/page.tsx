"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";

// Manual-entry counterpart to /verify/[code] — added 2026-09-24 because
// certificates issued before that date have their QR/link baked in at
// PDF-generation time pointing at http://localhost:3000/verify/<code> (a
// missing FRONTEND_URL env var on the production backend, since fixed for
// new certificates). That URL points at the scanner's OWN machine, so no
// backend redirect can ever intercept it — the only way to salvage an
// already-issued certificate is for a human to read the code out of the
// broken URL text printed on the PDF and type it in here.
export default function VerifyByCodePage() {
  const router = useRouter();
  const [code, setCode] = useState("");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) return;
    router.push(`/verify/${encodeURIComponent(trimmed)}`);
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6" style={{ background: "#101828" }}>
      <div className="w-full max-w-md rounded-2xl bg-white p-7">
        <div className="text-center mb-5">
          <div className="text-[13px] font-bold text-teal tracking-wide">NETKA ACADEMY</div>
          <div className="text-[15px] font-semibold text-ink mt-1">ตรวจสอบใบประกาศนียบัตร</div>
          <div className="text-[12px] text-muted mt-2">
            กรอกรหัสยืนยัน (verification code) ที่พิมพ์อยู่บนใบประกาศนียบัตร
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="รหัสยืนยัน เช่น ABC123XYZ"
            className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-[14px] text-ink focus:outline-none focus:ring-2 focus:ring-teal"
            autoFocus
          />
          <button
            type="submit"
            disabled={!code.trim()}
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-teal text-white py-2.5 text-[14px] font-semibold disabled:opacity-40"
          >
            <Search size={16} />
            ตรวจสอบ
          </button>
        </form>
      </div>
    </div>
  );
}
