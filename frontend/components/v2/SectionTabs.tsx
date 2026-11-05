"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useUiV2 } from "@/lib/ui-v2";

export type SectionTab = { href: string; label: string };

// Pages that v2 folds into one menu entry (Program + Learning Track, moderation + insights)
// show these tabs so the second page stays one click away. Rendered only under ui_v2,
// where the sidebar no longer lists the second page on its own.
export const PROGRAM_TABS: SectionTab[] = [
  { href: "/admin/programs", label: "Program" },
  { href: "/admin/learning-tracks", label: "Learning Track" },
];
export const COMMUNITY_TABS: SectionTab[] = [
  { href: "/admin/discussion-moderation", label: "การรายงานและระงับสิทธิ์" },
  { href: "/admin/discussion-insights", label: "ข้อมูลเชิงลึก" },
];

export function SectionTabs({ tabs, className = "mb-5" }: { tabs: SectionTab[]; className?: string }) {
  const uiV2 = useUiV2();
  const pathname = usePathname();
  if (!uiV2) return null;
  return (
    <nav aria-label="หมวดย่อย" className={`flex gap-1 border-b border-v2-border ${className}`}>
      {tabs.map((t) => {
        const on = pathname === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={on ? "page" : undefined}
            className={`-mb-px inline-flex min-h-[44px] items-center border-b-2 px-4 text-[14px] font-medium ${on ? "border-v2-brand text-v2-text" : "border-transparent text-v2-sub hover:text-v2-text"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
