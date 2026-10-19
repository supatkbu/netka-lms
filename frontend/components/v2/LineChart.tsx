export interface LinePoint { label: string; value: number | null; /** drawn as a hollow dot (period still open) */ open?: boolean }

const W = 600;
const H = 230;
const PAD = { l: 46, r: 16, t: 14, b: 32 };

/** 0–100% line chart with full Y labels (0/50/100), a dashed target line and
 *  hollow dots for open periods. A gap (null) breaks the line instead of drawing 0. */
export function LineChart({
  points,
  target,
  ariaLabel,
}: {
  points: LinePoint[];
  target?: number;
  ariaLabel: string;
}) {
  const iw = W - PAD.l - PAD.r;
  const ih = H - PAD.t - PAD.b;
  const x = (i: number) => PAD.l + (points.length <= 1 ? iw / 2 : (i / (points.length - 1)) * iw);
  const y = (v: number) => PAD.t + ih - (Math.min(100, Math.max(0, v)) / 100) * ih;

  // Split into runs of consecutive non-null points so gaps stay gaps.
  const runs: { i: number; v: number }[][] = [];
  points.forEach((p, i) => {
    if (p.value === null) { runs.push([]); return; }
    if (!runs.length) runs.push([]);
    runs[runs.length - 1].push({ i, v: p.value });
  });

  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel} className="h-auto w-full">
      {[0, 50, 100].map((t) => (
        <g key={t}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} className="stroke-v2-border" strokeWidth={1} />
          <text x={PAD.l - 8} y={y(t) + 4} textAnchor="end" fontSize={12} className="fill-v2-sub">{t}%</text>
        </g>
      ))}
      {target !== undefined && (
        <g>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(target)} y2={y(target)} className="stroke-v2-success" strokeWidth={1.5} strokeDasharray="6 5" />
          <text x={W - PAD.r} y={y(target) - 5} textAnchor="end" fontSize={11} className="fill-v2-success">เป้า {target}%</text>
        </g>
      )}
      {runs.filter((r) => r.length > 1).map((r, k) => (
        <polyline key={k} fill="none" className="stroke-v2-accent" strokeWidth={2.5} strokeLinejoin="round"
          points={r.map((p) => `${x(p.i)},${y(p.v)}`).join(" ")} />
      ))}
      {points.map((p, i) => (
        <g key={i}>
          {p.value !== null && (
            <>
              <circle cx={x(i)} cy={y(p.value)} r={5} strokeWidth={2.5}
                className={p.open ? "fill-v2-surface stroke-v2-accent" : "fill-v2-accent stroke-v2-accent"} />
              <text x={x(i)} y={y(p.value) - 11} textAnchor="middle" fontSize={11} fontWeight={600} className="fill-v2-text">{p.value}%{p.open ? "*" : ""}</text>
            </>
          )}
          <text x={x(i)} y={H - 10} textAnchor="middle" fontSize={12} className="fill-v2-sub">{p.label}</text>
        </g>
      ))}
    </svg>
  );
}
