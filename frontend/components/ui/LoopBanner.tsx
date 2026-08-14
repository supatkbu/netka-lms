// Ported from mockup/src/App.jsx's LoopBanner — flags the workflow's Retry
// / Auto-Recommend / Escalation loops described in CLAUDE.md.

import { RotateCcw, LucideIcon } from "lucide-react";

const TONES = {
  amber: { bg: "bg-amberbg", text: "text-[#7A4A12]" },
  teal: { bg: "bg-tealbg", text: "text-teal" },
  red: { bg: "bg-redbg", text: "text-[#7A1F1F]" },
} as const;

export function LoopBanner({
  tone = "amber",
  icon: Icon = RotateCcw,
  children,
}: {
  tone?: keyof typeof TONES;
  icon?: LucideIcon;
  children: React.ReactNode;
}) {
  const t = TONES[tone];
  return (
    <div className={`flex items-center gap-2 rounded-lg px-3 py-2 mb-4 ${t.bg}`}>
      <Icon size={14} className={t.text} />
      <span className={`text-[11.5px] font-semibold ${t.text}`}>{children}</span>
    </div>
  );
}
