"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { api } from "@/lib/api";
import { KIND_LABEL, searchPalette, type PaletteSources } from "@/lib/command-palette";

type Menu = PaletteSources["menu"];

/** Admin search (Ctrl/Cmd+K): menu pages, courses and people in one list.
 *  Courses and users are loaded once, the first time the palette opens. */
export function CommandPalette({ menu }: { menu: Menu }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [data, setData] = useState<Pick<PaletteSources, "courses" | "users"> | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    if (data || loadFailed) return;
    let cancelled = false;
    Promise.allSettled([api.admin.listAllCourses(), api.permissions.listUsers()]).then(([c, u]) => {
      if (cancelled) return;
      if (c.status === "rejected" && u.status === "rejected") setLoadFailed(true);
      setData({
        courses: c.status === "fulfilled" ? c.value.map((x) => ({ courseId: x.courseId, code: x.code, title: x.title })) : [],
        users: u.status === "fulfilled" ? u.value.map((x) => ({ userId: x.userId, userDisplayName: x.userDisplayName, roleTier: x.roleTier })) : [],
      });
    });
    return () => { cancelled = true; };
  }, [open, data, loadFailed]);

  const results = useMemo(
    () => searchPalette(query, { menu, courses: data?.courses ?? [], users: data?.users ?? [] }),
    [query, menu, data],
  );
  useEffect(() => { setActive(0); }, [query]);

  const close = () => { setOpen(false); setQuery(""); trigger.current?.focus(); };
  const go = (href: string) => { close(); router.push(href); };

  const onInputKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(results.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === "Enter" && results[active]) { e.preventDefault(); go(results[active].href); }
    else if (e.key === "Escape") { e.preventDefault(); close(); }
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K"
        className="hidden h-10 w-[320px] max-w-full items-center gap-2 rounded-[12px] bg-v2-muted px-3 text-left text-[13px] text-v2-sub sm:flex"
      >
        <Search size={16} aria-hidden="true" />
        <span className="flex-1 truncate">ค้นหาคน รายวิชา หรือเมนู</span>
        <kbd className="rounded-[6px] border border-v2-border bg-v2-surface px-1.5 text-[11px]">Ctrl K</kbd>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-[12vh]" onMouseDown={close}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="ค้นหา"
            className="w-full max-w-[560px] overflow-hidden rounded-[16px] border border-v2-border bg-v2-surface text-v2-text shadow-xl"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b border-v2-border px-4">
              <Search size={16} className="text-v2-sub" aria-hidden="true" />
              <input
                ref={input}
                role="combobox"
                aria-expanded="true"
                aria-controls="v2-palette-list"
                aria-activedescendant={results[active] ? `v2-palette-${results[active].key}` : undefined}
                aria-label="ค้นหาคน รายวิชา หรือเมนู"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onInputKey}
                placeholder="พิมพ์ชื่อคน รหัสวิชา หรือชื่อเมนู"
                className="h-12 w-full bg-transparent text-[15px] outline-none"
              />
            </div>
            <ul id="v2-palette-list" role="listbox" aria-label="ผลการค้นหา" className="max-h-[50vh] overflow-y-auto p-2">
              {results.map((r, i) => (
                <li
                  key={r.key}
                  id={`v2-palette-${r.key}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseMove={() => setActive(i)}
                  onClick={() => go(r.href)}
                  className={`flex min-h-[44px] cursor-pointer items-center gap-3 rounded-[10px] px-3 text-[14px] ${i === active ? "bg-v2-muted" : ""}`}
                >
                  <span className="w-[64px] shrink-0 text-[12px] text-v2-sub">{KIND_LABEL[r.kind]}</span>
                  <span className="min-w-0 flex-1 truncate">{r.label}</span>
                  {r.sub && <span className="shrink-0 text-[12px] text-v2-sub">{r.sub}</span>}
                </li>
              ))}
            </ul>
            {results.length === 0 && (
              <div role="status" className="px-4 pb-4 text-center text-[13px] text-v2-sub">
                {!data && !loadFailed ? "กำลังโหลดรายชื่อ..." : "ไม่พบผลลัพธ์"}
              </div>
            )}
            {loadFailed && <div role="alert" className="px-4 pb-3 text-center text-[12px] text-v2-danger">โหลดรายชื่อคนและรายวิชาไม่สำเร็จ ค้นหาได้เฉพาะเมนู</div>}
          </div>
        </div>
      )}
    </>
  );
}
