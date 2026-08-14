// Ported from mockup/src/App.jsx's NavItem.

import Link from "next/link";
import { LucideIcon } from "lucide-react";

export function NavItem({
  icon: Icon,
  label,
  href,
  active,
  badge,
}: {
  icon: LucideIcon;
  label: string;
  href: string;
  active: boolean;
  badge?: string | number;
}) {
  return (
    <Link
      href={href}
      className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-[10px] transition-colors ${
        active ? "bg-brand-primary text-white shadow-[0_4px_14px_rgba(238,41,30,0.35)]" : "text-gray-700 hover:bg-gray-100"
      }`}
    >
      <Icon size={18} strokeWidth={2} />
      <span className="text-sm font-medium flex-1">{label}</span>
      {badge != null && (
        <span
          className={`text-[10.5px] font-bold px-[7px] py-[1px] rounded-full ${
            active ? "bg-white/25 text-white" : "bg-amberbg text-amber"
          }`}
        >
          {badge}
        </span>
      )}
    </Link>
  );
}
