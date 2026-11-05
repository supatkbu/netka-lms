// Ported from mockup/src/App.jsx's NavItem.

import Link from "next/link";
import { LucideIcon } from "lucide-react";

export function NavItem({
  icon: Icon,
  label,
  href,
  active,
  badge,
  badgeUrgent = false,
}: {
  icon: LucideIcon;
  label: string;
  href: string;
  active: boolean;
  badge?: string | number;
  /** Red badge for work that is overdue / past its SLA. */
  badgeUrgent?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-[10px] transition-colors ${
        active ? "bg-surface text-ink font-bold border border-line" : "text-ink/80 hover:bg-surface border border-transparent"
      }`}
    >
      <Icon size={18} strokeWidth={2} />
      <span className="text-sm font-medium flex-1">{label}</span>
      {badge != null && (
        <span
          className={`text-[10.5px] font-bold px-[7px] py-[1px] rounded-full ${
            badgeUrgent ? "bg-redbg text-red" : active ? "bg-primary/10 text-ink" : "bg-amberbg text-amberfg"
          }`}
          aria-label={`${badge} รายการ`}
        >
          {badge}
        </span>
      )}
    </Link>
  );
}
