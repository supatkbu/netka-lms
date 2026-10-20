// Ported from mockup/src/App.jsx's Pill.

const TONES = {
  neutral: "bg-line text-muted",
  amber: "bg-amberbg text-amberfg",
  teal: "bg-tealbg text-teal",
  red: "bg-redbg text-red",
  sky: "bg-sky-100 text-sky-700",
} as const;

export function Pill({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: keyof typeof TONES;
}) {
  return (
    <span className={`inline-block text-[11px] font-bold px-2.5 py-[3px] rounded-full ${TONES[tone]}`}>
      {children}
    </span>
  );
}
