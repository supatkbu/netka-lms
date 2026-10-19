// Ported from mockup/src/App.jsx's SkillRing — signature element of the
// Netka Academy design system (see CLAUDE.md: "Skill Ring signature element").

export function SkillRing({
  value,
  size = 84,
  label,
  sub,
}: {
  value: number;
  size?: number;
  label: string;
  sub?: string;
}) {
  const stroke = 8;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (value / 100) * c;
  return (
    <div className="flex flex-col items-center gap-2">
      <div style={{ width: size, height: size, position: "relative" }}>
        <svg width={size} height={size}>
          <circle cx={size / 2} cy={size / 2} r={r} stroke="rgb(var(--c-line))" strokeWidth={stroke} fill="none" />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke="rgb(var(--c-amber))"
            strokeWidth={stroke}
            fill="none"
            strokeDasharray={c}
            strokeDashoffset={offset}
            strokeLinecap="round"
            style={{ transform: "rotate(-90deg)", transformOrigin: "50% 50%", transition: "stroke-dashoffset 0.6s ease" }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="font-bold text-[18px] text-ink">{value}%</span>
        </div>
      </div>
      <div className="text-center">
        <div className="text-[12.5px] font-semibold text-ink">{label}</div>
        {sub && <div className="text-[10.5px] text-muted">{sub}</div>}
      </div>
    </div>
  );
}
