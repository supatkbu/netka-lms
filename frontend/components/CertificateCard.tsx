import { useState } from "react";
import { Calendar, Check, Clock, Download, Share2 } from "lucide-react";
import type { Certificate, CertificateStatus } from "@/lib/api";

// Matches the app's own design tokens (tailwind.config.js: teal/amber/red +
// their *bg pastel variants) instead of raw Tailwind emerald/amber/red-100 —
// same palette every other status Pill in the app already uses, so this
// card reads as part of the same system rather than a one-off style.
const STATUS_CONFIG: Record<CertificateStatus, { label: string; dot: string; className: string }> = {
  active: { label: "ใช้งานได้", dot: "bg-teal", className: "bg-tealbg text-teal" },
  expiring: { label: "ใกล้หมดอายุ", dot: "bg-amber", className: "bg-amberbg text-amber" },
  expired: { label: "หมดอายุแล้ว", dot: "bg-red", className: "bg-redbg text-red" },
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export type CertificateCardProps = {
  cert: Certificate;
  downloading: boolean;
  onDownload: (certificateId: string) => void;
};

export default function CertificateCard({ cert, downloading, onDownload }: CertificateCardProps) {
  const [copied, setCopied] = useState(false);
  const statusCfg = STATUS_CONFIG[cert.status];

  const share = async () => {
    const verifyUrl = `${window.location.origin}/verify/${cert.verificationCode}`;
    try {
      await navigator.clipboard.writeText(verifyUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("คัดลอกลิงก์สำหรับตรวจสอบใบประกาศนียบัตรนี้:", verifyUrl);
    }
  };

  return (
    <div className="group rounded-2xl border border-gray-200 bg-white overflow-hidden shadow-sm transition-all duration-200 hover:shadow-lg hover:-translate-y-0.5 hover:border-gray-300">
      {/* Mini certificate face — mirrors the real PDF's white/red look and
          double-rule frame (backend/src/certificates/certificates.service.ts's
          generatePdf) so the card reads as an actual certificate rather than
          a plain list row. */}
      <div
        className="relative px-5 pt-5 pb-6 overflow-hidden"
        style={{ background: "linear-gradient(145deg, #ffffff 0%, #ffffff 70%, #fff4f6 100%)" }}
      >
        {/* Red corner fields mirror the downloadable PDF. */}
        <div className="absolute top-0 left-0 w-20 h-20 pointer-events-none" style={{ clipPath: "polygon(0 0, 100% 0, 0 100%)", background: "#C8102E" }} />
        <div className="absolute bottom-0 right-0 w-20 h-20 pointer-events-none" style={{ clipPath: "polygon(100% 0, 100% 100%, 0 100%)", background: "#8F0B22" }} />
        {/* Double-rule inset frame, same "outer thin + inner thick" pairing
            generatePdf uses to make a flat rectangle read as an actual
            certificate border. */}
        <div className="absolute inset-2 rounded-lg border border-red/35 pointer-events-none" />
        <div className="absolute inset-[10px] rounded-md border border-red/60 pointer-events-none" />

        <div className="relative flex items-center justify-between gap-2">
          <img src="/netka-academy-certificate.png" alt="Netka Academy" className="h-8 w-auto object-contain" />
          <span className={`flex items-center gap-1 text-[10.5px] font-bold px-2.5 py-1 rounded-full ${statusCfg.className}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${statusCfg.dot}`} />
            {statusCfg.label}
          </span>
        </div>

        <div className="relative w-8 border-t border-red/50 my-2.5" />

        <div className="relative text-ink text-[16px] font-bold leading-snug" style={{ minHeight: 42 }}>
          {cert.courseTitle}
        </div>
        <div className="relative text-[10.5px] mt-2 text-muted">
          {cert.courseCode ? `${cert.courseCode} · ` : ""}
          {cert.certificateNumber}
        </div>
      </div>

      <div className="p-4.5">
        <div className="flex items-center gap-4 text-[11.5px] text-muted pb-3.5 mb-3.5 border-b border-gray-100">
          <span className="flex items-center gap-1.5">
            <Calendar size={13} className="text-teal" /> ออกให้ {formatDate(cert.issuedAt)}
          </span>
          <span className="flex items-center gap-1.5">
            <Clock size={13} className="text-amber" /> หมดอายุ {formatDate(cert.expiresAt)}
          </span>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => onDownload(cert.certificateId)}
            disabled={downloading}
            className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-ink text-white text-[12.5px] font-semibold py-2 transition-colors hover:bg-[#1c2d54] disabled:opacity-50"
          >
            <Download size={14} /> {downloading ? "กำลังเปิด..." : "ดาวน์โหลด PDF"}
          </button>
          <button
            onClick={share}
            className="flex-1 flex items-center justify-center gap-1.5 rounded-lg border border-gray-300 text-gray-700 text-[12.5px] font-semibold py-2 transition-colors hover:bg-gray-50"
          >
            {copied ? <Check size={14} className="text-teal" /> : <Share2 size={14} />} {copied ? "คัดลอกแล้ว" : "แชร์"}
          </button>
        </div>
      </div>
    </div>
  );
}
