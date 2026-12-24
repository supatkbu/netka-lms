import { useId, useState } from "react";
import type { CSSProperties } from "react";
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

// Word printed on the round seal, per NDPP tier — same table as the PDF
// (backend/src/certificates/certificates.service.ts NDPP_SEAL_BY_LEVEL).
const NDPP_SEAL_BY_LEVEL: Record<string, string> = {
  "101": "FOUNDATION",
  "201": "PRACTITIONER",
  "301": "SPECIALIST",
  "401": "PROFESSIONAL",
  "501": "EXPERT",
};

function sealWordFor(courseCode?: string): string {
  const m = courseCode?.match(/^NDPP(\d{3})/);
  return (m && NDPP_SEAL_BY_LEVEL[m[1]]) || "COMPLETED";
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

// The certificate face is drawn in the PDF template's own 1308 x 924 space
// (same coordinates as generatePdf) so the card and the downloaded PDF look
// like the same document at different sizes.
const SEAL_X = 1152;
const SEAL_Y = 733;
const SEAL_PATH = (() => {
  let d = "";
  for (let i = 0; i <= 360; i++) {
    const a = (i * 2 * Math.PI) / 360;
    const r = 112 + 6 * Math.cos(18 * a);
    d += `${i === 0 ? "M" : "L"}${(SEAL_X + r * Math.cos(a)).toFixed(1)} ${(SEAL_Y + r * Math.sin(a)).toFixed(1)}`;
  }
  return d + "Z";
})();

function starPoints(cx: number, cy: number): string {
  const pts: string[] = [];
  for (let k = 0; k < 10; k++) {
    const ang = -Math.PI / 2 + (k * Math.PI) / 5;
    const r = k % 2 === 0 ? 9 : 3.6;
    pts.push(`${(cx + r * Math.cos(ang)).toFixed(1)},${(cy + r * Math.sin(ang)).toFixed(1)}`);
  }
  return pts.join(" ");
}

// px in the 1308-wide template -> container-relative units.
const pctX = (px: number) => `${(px / 1308) * 100}%`;
const pctY = (px: number) => `${(px / 924) * 100}%`;
const cq = (px: number) => `${(px / 1308) * 100}cqw`;

export type CertificateCardProps = {
  cert: Certificate;
  downloading: boolean;
  onDownload: (certificateId: string) => void;
};

export default function CertificateCard({ cert, downloading, onDownload }: CertificateCardProps) {
  const [copied, setCopied] = useState(false);
  const statusCfg = STATUS_CONFIG[cert.status];
  const uid = useId().replace(/:/g, "");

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

  const face: CSSProperties = { aspectRatio: "1308 / 924", containerType: "inline-size", background: "#F3F6EF" };
  const centerCol: CSSProperties = { position: "absolute", left: pctX(486), width: pctX(660), textAlign: "center" };

  return (
    <div className="group rounded-2xl border border-gray-200 bg-white overflow-hidden shadow-sm transition-all duration-200 hover:shadow-lg hover:-translate-y-0.5 hover:border-gray-300">
      {/* Certificate face — a scaled copy of the PDF layout (dark band with
          red stripes, red ribbon, round seal) so the card shows the whole
          certificate the way the downloaded file looks. */}
      <div className="relative w-full overflow-hidden" style={face} aria-label={`ใบประกาศนียบัตร ${cert.courseTitle}`}>
        <svg viewBox="0 0 1308 924" className="absolute inset-0 w-full h-full" aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-band`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="924">
              <stop offset="0" stopColor="#000000" />
              <stop offset="0.5" stopColor="#2a0303" />
              <stop offset="1" stopColor="#6b0a0c" />
            </linearGradient>
            <linearGradient id={`${uid}-lower`} gradientUnits="userSpaceOnUse" x1="260" y1="480" x2="0" y2="924">
              <stop offset="0" stopColor="#2a0303" />
              <stop offset="0.55" stopColor="#6b0a0c" />
              <stop offset="1" stopColor="#C8161D" />
            </linearGradient>
            <linearGradient id={`${uid}-seal`} gradientUnits="userSpaceOnUse" x1="1042" y1="623" x2="1262" y2="843">
              <stop offset="0" stopColor="#E52630" />
              <stop offset="1" stopColor="#A50F16" />
            </linearGradient>
          </defs>

          <polygon points="0,0 415,0 150,598 0,470" fill={`url(#${uid}-band)`} />
          <polygon points="330,0 415,0 150,598 65,598" fill="#E52630" />
          <polygon points="300,0 338,0 72,598 36,598" fill="#7A0E13" opacity="0.55" />
          <polygon points="415,0 448,0 182,598 150,598" fill="#F6D9CD" opacity="0.8" />
          <polygon points="0,470 150,598 525,924 0,924" fill={`url(#${uid}-lower)`} />
          <polygon points="0,470 150,598 210,660 0,530" fill="#FFFFFF" opacity="0.22" />

          {/* logo: triangle + ring + wordmark */}
          <polygon points="62,40 42,76 82,76" fill="#E52630" />
          <circle cx="60" cy="66" r="7" fill="#000000" />
          <text x="92" y="72" fill="#FFFFFF" fontSize="46" fontWeight="700">netka</text>
          <line x1="44" y1="94" x2="188" y2="94" stroke="#FFFFFF" strokeWidth="1.5" />
          <text x="44" y="120" fill="#FFFFFF" fontSize="19" fontWeight="700" letterSpacing="5">CERTIFIED</text>
          <text x="44" y="144" fill="#FFFFFF" fontSize="18" fontStyle="italic">Software Specialist</text>

          <text x="1263" y="68" fill="#1F1F1F" fontSize="26" fontStyle="italic" textAnchor="end">Netka Academy</text>

          {/* ribbon */}
          <polygon points="543,329 562,312 1068,312 1087,329 1068,346 562,346" fill="#E52630" />
          <text x="816" y="336" fill="#FFFFFF" fontSize="22" fontWeight="700" textAnchor="middle">
            This certificate is proudly presented to
          </text>

          {/* signature */}
          <line x1="660" y1="746" x2="975" y2="746" stroke="#222222" strokeWidth="1.5" />
          <text x="817" y="778" fill="#1F1F1F" fontSize="22" textAnchor="middle">Charnchai Jiamchoatpattanakul</text>
          <text x="817" y="806" fill="#1F1F1F" fontSize="22" fontWeight="700" textAnchor="middle">CEO</text>

          {/* seal */}
          <path d={SEAL_PATH} fill={`url(#${uid}-seal)`} />
          <circle cx={SEAL_X} cy={SEAL_Y} r="92" fill="#404040" stroke="#FFFFFF" strokeWidth="4" />
          <text x={SEAL_X} y={SEAL_Y - 18} fill="#FFFFFF" fontSize="26" fontWeight="700" textAnchor="middle">CERTIFIED</text>
          <text x={SEAL_X} y={SEAL_Y + 10} fill="#FFFFFF" fontSize="20" fontWeight="700" textAnchor="middle">
            {sealWordFor(cert.courseCode)}
          </text>
          {[0, 1, 2, 3, 4].map((i) => (
            <polygon key={i} points={starPoints(SEAL_X - 44 + i * 22, SEAL_Y + 38)} fill="#FFFFFF" />
          ))}
        </svg>

        {/* course title */}
        <div
          style={{
            ...centerCol,
            top: pctY(112),
            fontSize: cq(46),
            lineHeight: 1.2,
            fontWeight: 700,
            color: "#1F1F1F",
            display: "-webkit-box",
            WebkitLineClamp: 3,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {cert.courseTitle}
        </div>

        {/* recipient */}
        <div
          style={{
            ...centerCol,
            top: pctY(384),
            fontSize: cq(58),
            lineHeight: 1.2,
            fontWeight: 700,
            color: "#222222",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {cert.userDisplayName}
        </div>

        <div style={{ ...centerCol, top: pctY(498), fontSize: cq(31), color: "#7C7C7C" }}>
          Has successfully passed the assessment for
        </div>
        {cert.courseCode && (
          <div style={{ ...centerCol, top: pctY(536), fontSize: cq(31), fontWeight: 700, color: "#7C7C7C" }}>
            {cert.courseCode}
          </div>
        )}
      </div>

      <div className="p-4.5">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <span className="text-[11.5px] text-muted">{cert.certificateNumber}</span>
          <span className={`flex items-center gap-1 text-[10.5px] font-bold px-2.5 py-1 rounded-full ${statusCfg.className}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${statusCfg.dot}`} />
            {statusCfg.label}
          </span>
        </div>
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
