"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LogOut, UserCog, History } from "lucide-react";
import { setUiV2 } from "@/lib/ui-v2";
import type { Role } from "@/lib/role";

export type ViewOption = { role: Role; href: string; label: string };

/** Account button + menu. The view switcher (พนักงาน / หัวหน้างาน / ผู้บริหาร / แอดมิน)
 *  lives here instead of a row of buttons in the header (spec §2). */
export function AccountMenu({
  name,
  activeRole,
  views,
  onLogout,
}: {
  name: string;
  activeRole: Role;
  views: ViewOption[];
  onLogout: () => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const activeLabel = views.find((v) => v.role === activeRole)?.label ?? "";
  const initial = (name.trim()[0] ?? "?").toUpperCase();

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`บัญชีของ ${name} มุมมอง ${activeLabel}`}
        onClick={() => setOpen((o) => !o)}
        className="flex h-10 items-center gap-2 rounded-full bg-v2-muted pl-1 pr-3 text-v2-text"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-v2-brand text-[13px] font-semibold text-v2-on-brand">{initial}</span>
        <span className="hidden max-w-[140px] truncate text-[13px] font-medium sm:block">{name}</span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-40 mt-2 w-[260px] rounded-[14px] border border-v2-border bg-v2-surface p-2 text-v2-text shadow-lg">
          <div className="px-3 py-2">
            <div className="truncate text-[14px] font-semibold">{name}</div>
            <div className="text-[12px] text-v2-sub">มุมมอง: {activeLabel}</div>
          </div>
          {views.length > 1 && (
            <div className="border-t border-v2-border py-1">
              <div className="px-3 py-1 text-[12px] text-v2-sub">สลับมุมมอง</div>
              {views.map((v) => (
                <Link
                  key={v.role}
                  href={v.href}
                  role="menuitemradio"
                  aria-checked={v.role === activeRole}
                  onClick={() => setOpen(false)}
                  className={`flex min-h-[40px] items-center rounded-[10px] px-3 text-[14px] ${v.role === activeRole ? "bg-v2-muted font-semibold" : "hover:bg-v2-muted"}`}
                >
                  {v.label}
                </Link>
              ))}
            </div>
          )}
          <div className="border-t border-v2-border pt-1">
            <Link href="/settings/account" role="menuitem" onClick={() => setOpen(false)} className="flex min-h-[40px] items-center gap-2 rounded-[10px] px-3 text-[14px] hover:bg-v2-muted">
              <UserCog size={16} aria-hidden="true" /> โปรไฟล์และตั้งค่าบัญชี
            </Link>
            <button type="button" role="menuitem" onClick={() => { setOpen(false); setUiV2(false); }} className="flex min-h-[40px] w-full items-center gap-2 rounded-[10px] px-3 text-[14px] hover:bg-v2-muted">
              <History size={16} aria-hidden="true" /> กลับไปหน้าตาเดิม
            </button>
            <button type="button" role="menuitem" onClick={onLogout} className="flex min-h-[40px] w-full items-center gap-2 rounded-[10px] px-3 text-[14px] hover:bg-v2-muted">
              <LogOut size={16} aria-hidden="true" /> ออกจากระบบ
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
