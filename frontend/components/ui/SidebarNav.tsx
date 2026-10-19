"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, LucideIcon } from "lucide-react";
import { NavItem } from "@/components/ui/NavItem";

// `badge`: number of open work items behind the link (admin v2); hidden when 0.
export type NavBadge = { count: number; urgent?: boolean };
export type NavLeaf = { href: string; label: string; icon: LucideIcon; badge?: NavBadge };
// A sub-menu nested inside a group, e.g. "การลงทะเบียน ▸ อนุมัติคำขอ…".
export type NavSub = { label: string; icon: LucideIcon; items: NavLeaf[] };
// A group with a `group` label renders as a collapsible section header;
// one without (the employee/manager/executive lists, admin's "ภาพรวมระบบ")
// renders its items flat and always visible.
export type NavGroup = { group?: string; items: (NavLeaf | NavSub)[] };

const STORAGE_KEY = "lms.sidebar.open";

const isSub = (n: NavLeaf | NavSub): n is NavSub => "items" in n;

export function flattenNav(groups: NavGroup[]): NavLeaf[] {
  return groups.flatMap((g) => g.items.flatMap((n) => (isSub(n) ? n.items : [n])));
}

export function findActiveHref(groups: NavGroup[], pathname: string | null | undefined): string | undefined {
  return flattenNav(groups)
    .filter((n) => pathname === n.href || pathname?.startsWith(n.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

// Keys of every group/sub-menu that contains the active page — these are
// always forced open so the highlighted item is never hidden.
function activeKeys(groups: NavGroup[], activeHref?: string): string[] {
  if (!activeHref) return [];
  const keys: string[] = [];
  for (const g of groups) {
    if (!g.group) continue;
    for (const n of g.items) {
      if (isSub(n)) {
        if (n.items.some((l) => l.href === activeHref)) keys.push(g.group, `${g.group}/${n.label}`);
      } else if (n.href === activeHref) keys.push(g.group);
    }
  }
  return keys;
}

function readStored(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export function SidebarNav({ groups, activeHref }: { groups: NavGroup[]; activeHref?: string }) {
  // Explicit open/closed choices, remembered per browser. Anything not
  // chosen yet defaults to closed, so the admin menu starts short.
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const forced = useMemo(() => new Set(activeKeys(groups, activeHref)), [groups, activeHref]);
  // On load and on every navigation, reopen whatever holds the current page
  // (even if it was collapsed earlier) so the highlighted item is visible;
  // the user can still collapse it again afterwards.
  useEffect(() => {
    setOpen((prev) => {
      const base = Object.keys(prev).length ? prev : readStored();
      const next = { ...base };
      forced.forEach((k) => { next[k] = true; });
      return next;
    });
  }, [forced]);

  const allKeys = useMemo(
    () =>
      groups.flatMap((g) =>
        g.group ? [g.group, ...g.items.filter(isSub).map((s) => `${g.group}/${s.label}`)] : []
      ),
    [groups]
  );
  const isOpen = (key: string) => open[key] ?? forced.has(key);
  const save = (next: Record<string, boolean>) => {
    setOpen(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* private mode / blocked storage — still works for this page view */
    }
  };
  const toggle = (key: string) => save({ ...open, [key]: !isOpen(key) });
  const anyOpen = allKeys.some(isOpen);
  const setAll = (value: boolean) => save(Object.fromEntries(allKeys.map((k) => [k, value])));

  const renderLeaf = (n: NavLeaf) => (
    <NavItem
      key={n.href}
      icon={n.icon}
      label={n.label}
      href={n.href}
      active={n.href === activeHref}
      badge={n.badge && n.badge.count > 0 ? n.badge.count : undefined}
      badgeUrgent={n.badge?.urgent}
    />
  );
  const groupBadge = (g: NavGroup) => {
    const leaves = g.items.flatMap((n) => (isSub(n) ? n.items : [n]));
    return { count: leaves.reduce((sum, l) => sum + (l.badge?.count ?? 0), 0), urgent: leaves.some((l) => l.badge?.urgent && l.badge.count > 0) };
  };

  return (
    <>
      {allKeys.length > 0 && (
        <div className="flex justify-end px-2.5">
          <button
            type="button"
            onClick={() => setAll(!anyOpen)}
            className="text-[10.5px] font-semibold text-gray-400 hover:text-ink"
          >
            {anyOpen ? "ยุบเมนูทั้งหมด" : "ขยายเมนูทั้งหมด"}
          </button>
        </div>
      )}
      {groups.map((g, i) => {
        if (!g.group) {
          return (
            <div key={`ungrouped-${i}`} className={i > 0 ? "mt-2 flex flex-col gap-1" : "flex flex-col gap-1"}>
              {g.items.map((n) => (isSub(n) ? null : renderLeaf(n)))}
            </div>
          );
        }
        const groupKey = g.group;
        const groupOpen = isOpen(groupKey);
        const panelId = `nav-group-${i}`;
        return (
          <div key={groupKey} className={i > 0 ? "mt-1" : undefined}>
            <button
              type="button"
              onClick={() => toggle(groupKey)}
              aria-expanded={groupOpen}
              aria-controls={panelId}
              className="w-full flex items-center justify-between px-2.5 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wide text-gray-400 hover:text-ink"
            >
              <span className="flex items-center gap-1.5">
                {g.group}
                {!groupOpen && groupBadge(g).count > 0 && (
                  <span
                    className={`rounded-full px-1.5 text-[10px] font-bold normal-case ${groupBadge(g).urgent ? "bg-redbg text-red" : "bg-amberbg text-amber"}`}
                    aria-label={`${groupBadge(g).count} รายการรอดำเนินการในกลุ่มนี้`}
                  >
                    {groupBadge(g).count}
                  </span>
                )}
              </span>
              {groupOpen ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
            </button>
            {groupOpen && (
              <div id={panelId} className="flex flex-col gap-1">
                {g.items.map((n) => {
                  if (!isSub(n)) return renderLeaf(n);
                  const subKey = `${groupKey}/${n.label}`;
                  const subOpen = isOpen(subKey);
                  const SubIcon = n.icon;
                  const containsActive = n.items.some((l) => l.href === activeHref);
                  return (
                    <div key={subKey}>
                      <button
                        type="button"
                        onClick={() => toggle(subKey)}
                        aria-expanded={subOpen}
                        className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-[10px] transition-colors hover:bg-gray-100 ${
                          containsActive ? "text-ink font-semibold" : "text-gray-700"
                        }`}
                      >
                        <SubIcon size={18} strokeWidth={2} />
                        <span className="text-sm font-medium flex-1 text-left">{n.label}</span>
                        <span className="text-[10.5px] text-gray-400">{n.items.length}</span>
                        {subOpen ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
                      </button>
                      {subOpen && (
                        <div className="ml-4 pl-2 border-l border-gray-200 flex flex-col gap-1 mt-1">{n.items.map(renderLeaf)}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
