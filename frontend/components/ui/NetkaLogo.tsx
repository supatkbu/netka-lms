// Netka brand mark — faceted red triangle with a circular cutout, next to
// the "netka Academy" wordmark. Recreated in SVG/CSS from the official logo
// (no source image file was available to embed directly), sized via
// `height` so it stays sharp at any placement. "netka" and "Academy" are
// deliberately different weights/tracking to match the source — a single
// shared style would flatten that contrast.
export function NetkaLogo({ height = 28, className = "" }: { height?: number; className?: string }) {
  return (
    <div className={`flex items-center ${className}`} style={{ height, gap: height * 0.12 }}>
      <svg width={height} height={height} viewBox="0 0 100 100" aria-hidden="true" style={{ flexShrink: 0 }}>
        <defs>
          <linearGradient id="netka-tri-grad" x1="0%" y1="0%" x2="15%" y2="100%">
            <stop offset="0%" stopColor="#EE291E" />
            <stop offset="100%" stopColor="#8A1015" />
          </linearGradient>
        </defs>
        <path d="M50 5 L9 91 L91 91 Z" fill="url(#netka-tri-grad)" />
        <path d="M50 5 L91 91 L54 91 Z" fill="#fff" opacity="0.15" />
        <path d="M50 5 L9 91 L44 91 Z" fill="#000" opacity="0.18" />
        <circle cx="36" cy="63" r="17.5" fill="#fff" />
      </svg>
      <span style={{ fontSize: height * 0.72, lineHeight: 1, color: "#171717", whiteSpace: "nowrap" }}>
        <span className="font-extrabold" style={{ letterSpacing: "-0.03em" }}>
          netka
        </span>
        <span className="font-semibold" style={{ letterSpacing: "-0.01em" }}>
          {" "}
          Academy
        </span>
      </span>
    </div>
  );
}
