"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Menu, Search, X } from "lucide-react";
import { NetkaLogo } from "@/components/ui/NetkaLogo";
import { findActiveTopNav, type TopNavItem } from "./nav-v2";

const LINK = "inline-flex min-h-[40px] items-center rounded-[10px] px-3 text-[14px] font-medium";

/** Top navigation for employee / manager / executive (spec §2).
 *  >=768px: inline menu that wraps; <768px: hamburger drawer. */
export function TopNav({
  items,
  pathname,
  dark = false,
  search,
  actions,
}: {
  items: TopNavItem[];
  pathname: string | null | undefined;
  /** Optional dark band (spec suggested it for the executive view; currently unused so every role shares one header colour). */
  dark?: boolean;
  search?: { value: string; onChange: (v: string) => void; onSubmit: () => void; placeholder: string };
  actions: React.ReactNode;
}) {
  const [drawer, setDrawer] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const bar = useRef<HTMLElement>(null);
  const active = findActiveTopNav(items, pathname);

  useEffect(() => { setDrawer(false); setOpenMenu(null); }, [pathname]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!bar.current?.contains(e.target as Node)) setOpenMenu(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpenMenu(null); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, []);

  const band = dark ? "bg-v2-band text-v2-on-band" : "bg-v2-surface text-v2-text";
  const linkIdle = dark ? "text-v2-on-band/75 hover:bg-v2-on-band/10" : "text-v2-sub hover:bg-v2-muted hover:text-v2-text";
  const linkOn = dark ? "bg-v2-on-band text-v2-band" : "bg-v2-ink text-v2-on-ink";
  const childActive = (it: TopNavItem) => it.children?.some((c) => c.href === active);

  return (
    <header ref={bar} className={`relative z-30 border-b border-v2-border ${band}`}>
      <div className="mx-auto flex max-w-[1360px] flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 md:px-6">
        <button
          type="button"
          aria-label={drawer ? "ปิดเมนู" : "เปิดเมนู"}
          aria-expanded={drawer}
          onClick={() => setDrawer((d) => !d)}
          className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] md:hidden"
        >
          {drawer ? <X size={20} /> : <Menu size={20} />}
        </button>
        <Link href="/" className={`shrink-0 ${dark ? "rounded-[8px] bg-white px-2 py-0.5" : ""}`} aria-label="netka academy หน้าแรก">
          <NetkaLogo height={32} />
        </Link>

        <nav aria-label="เมนูหลัก" className="hidden flex-1 flex-wrap items-center gap-1 md:flex">
          {items.map((it) =>
            it.children ? (
              <div key={it.label} className="relative">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={openMenu === it.label}
                  onClick={() => setOpenMenu(openMenu === it.label ? null : it.label)}
                  className={`${LINK} gap-1 ${childActive(it) ? linkOn : linkIdle}`}
                >
                  {it.label}
                  <ChevronDown size={14} aria-hidden="true" />
                </button>
                {openMenu === it.label && (
                  <div role="menu" className="absolute left-0 top-full z-40 mt-1 min-w-[220px] rounded-[14px] border border-v2-border bg-v2-surface p-1 text-v2-text shadow-lg">
                    {it.children.map((c) => (
                      <Link
                        key={c.href}
                        href={c.href}
                        role="menuitem"
                        className={`flex min-h-[40px] items-center rounded-[10px] px-3 text-[14px] ${c.href === active ? "bg-v2-muted font-semibold" : "hover:bg-v2-muted"}`}
                      >
                        {c.label}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <Link
                key={it.href}
                href={it.href!}
                aria-current={it.href === active ? "page" : undefined}
                className={`${LINK} ${it.href === active ? linkOn : linkIdle}`}
              >
                {it.label}
              </Link>
            ),
          )}
        </nav>

        <div className="ml-auto flex items-center gap-2 md:gap-3">
          {search && (
            <form
              role="search"
              onSubmit={(e) => { e.preventDefault(); search.onSubmit(); }}
              className="hidden h-10 items-center gap-2 rounded-[12px] bg-v2-muted px-3 text-v2-text lg:flex"
              style={{ width: 260 }}
            >
              <Search size={16} className="text-v2-sub" aria-hidden="true" />
              <input
                value={search.value}
                onChange={(e) => search.onChange(e.target.value)}
                placeholder={search.placeholder}
                aria-label={search.placeholder}
                className="w-full min-w-0 bg-transparent text-[13px] outline-none"
              />
            </form>
          )}
          {actions}
        </div>
      </div>

      {drawer && (
        <nav aria-label="เมนูหลัก (มือถือ)" className="border-t border-v2-border px-4 pb-3 pt-2 md:hidden">
          {items.map((it) =>
            it.children ? (
              <div key={it.label} className="py-1">
                <div className="px-3 py-1 text-[12px] opacity-70">{it.label}</div>
                {it.children.map((c) => (
                  <Link key={c.href} href={c.href} className={`${LINK} w-full ${c.href === active ? linkOn : linkIdle}`}>{c.label}</Link>
                ))}
              </div>
            ) : (
              <Link key={it.href} href={it.href!} className={`${LINK} w-full ${it.href === active ? linkOn : linkIdle}`}>{it.label}</Link>
            ),
          )}
        </nav>
      )}
    </header>
  );
}
