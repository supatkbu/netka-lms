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
      {/* Mini certificate face — mirrors the real PDF's ink/amber look and
          double-rule frame (backend/src/certificates/certificates.service.ts's
          generatePdf) so the card reads as an actual certificate rather than
          a plain list row. */}
      <div
        className="relative px-5 pt-5 pb-6 overflow-hidden"
        style={{ background: "linear-gradient(135deg, #182a52 0%, #14213D 55%, #101a30 100%)" }}
      >
        {/* Faint corner glow, same amber the real PDF's border/brand mark
            uses — purely decorative, echoes the physical certificate's
            gold foil without competing with the text on top of it. */}
        <div
          className="absolute -top-10 -right-10 w-32 h-32 rounded-full opacity-20 pointer-events-none"
          style={{ background: "radial-gradient(circle, #C88A00 0%, transparent 70%)" }}
        />
        {/* Double-rule inset frame, same "outer thin + inner thick" pairing
            generatePdf uses to make a flat rectangle read as an actual
            certificate border. */}
        <div className="absolute inset-2 rounded-lg border border-amber/25 pointer-events-none" />
        <div className="absolute inset-[10px] rounded-md border border-amber/40 pointer-events-none" />

        <div className="relative flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <div className="relative shrink-0" style={{ width: 16, height: 14 }}>
              <div className="absolute inset-0" style={{ clipPath: "polygon(50% 0%, 0% 100%, 100% 100%)", background: "rgb(var(--c-amber))" }} />
              <div className="absolute rounded-full bg-primary" style={{ width: 5, height: 5, left: 2.5, bottom: 2.5 }} />
            </div>
            <span className="text-amber text-[9.5px] font-bold" style={{ letterSpacing: 1.5 }}>
              NETKA ACADEMY
            </span>
          </div>
          <span className={`flex items-center gap-1 text-[10.5px] font-bold px-2.5 py-1 rounded-full ${statusCfg.className}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${statusCfg.dot}`} />
            {statusCfg.label}
          </span>
        </div>

        <div className="relative w-8 border-t border-amber/40 my-2.5" />

        <div className="relative text-white text-[16px] font-bold leading-snug" style={{ minHeight: 42 }}>
          {cert.courseTitle}
        </div>
        <div className="relative text-[10.5px] mt-2" style={{ color: "#8792AC" }}>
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
            <Clock size={13} className="text-muted" /> หมดอายุ {formatDate(cert.expiresAt)}
          </span>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => onDownload(cert.certificateId)}
            disabled={downloading}
            className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-primary text-primary-fg text-[12.5px] font-semibold py-2 transition-colors hover:bg-primary-dark disabled:opacity-50"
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
