// Small SVG progress ring — purely presentational (reads `percent`, draws an
// arc), no tracking logic of its own. Rotated -90deg so the arc starts at 12
// o'clock like every other progress-ring convention.
//
// Originally defined inline inside the shared learning/[id]/page.tsx (the
// only place it was used, for video watch-%). Moved out here so the new
// Privacy Foundation view (frontend/components/learning/privacy-foundation/)
// can reuse it for the results view's score ring without forking a second
// copy — LegacyLearningView.tsx now imports this instead of defining its own.
export function ProgressRing({
  percent,
  size = 40,
  strokeWidth = 4,
  trackColor = "rgb(var(--c-okbg))",
  color = "rgb(var(--c-ok))",
}: {
  percent: number;
  size?: number;
  strokeWidth?: number;
  trackColor?: string;
  color?: string;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const offset = circumference - (clamped / 100) * circumference;
  return (
    <svg width={size} height={size} className="shrink-0" style={{ transform: "rotate(-90deg)" }}>
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={trackColor} strokeWidth={strokeWidth} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        strokeLinecap="round"
        style={{ transition: "stroke-dashoffset 0.3s ease" }}
      />
    </svg>
  );
}
