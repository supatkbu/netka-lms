"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";

export interface ComboboxItem {
  key: string;
  label: string;
  subLabel?: string;
}

// Single search-and-select control — no Radix/headlessui in this project's
// dependencies (see KebabMenu.tsx), so this is a plain useState +
// click-outside implementation rather than pulling in a new package.
//
// Replaces the "type in a filter box, then separately open a native <select>
// to see the filtered result" pattern that used to appear across
// /admin/permissions, /admin/users, /admin/reset-progress, /manager — typing
// now shows the filtered list immediately in a floating dropdown, and
// clicking an item selects it in one action. Filters case-insensitively
// against both `label` and `subLabel` (e.g. name AND position/department),
// so it works even when the user only remembers a role or team rather than
// an exact name.
export function Combobox({
  items,
  value,
  onChange,
  placeholder = "ค้นหา...",
  emptyLabel = "— ไม่พบผลลัพธ์ —",
  clearLabel = "— ไม่เลือก —",
  ariaLabel,
  width,
}: {
  items: ComboboxItem[];
  value: string;
  onChange: (key: string) => void;
  placeholder?: string;
  emptyLabel?: string;
  clearLabel?: string;
  ariaLabel?: string;
  width?: number;
}) {
  const selected = items.find((i) => i.key === value);
  const [query, setQuery] = useState(selected?.label ?? "");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);

  // Keep the input's text in sync when the selection changes from outside
  // (e.g. a parent resetting the form after save) without fighting the
  // user's own typing while the dropdown is open.
  useEffect(() => {
    if (!open) setQuery(selected?.label ?? "");
  }, [selected?.label, open]);

  useEffect(() => {
    if (!open) return;
    const onClickOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery(selected?.label ?? "");
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [open, selected?.label]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || query === selected?.label) return items;
    return items.filter((i) => i.label.toLowerCase().includes(q) || (i.subLabel ?? "").toLowerCase().includes(q));
  }, [items, query, selected?.label]);

  const pick = (item: ComboboxItem) => {
    onChange(item.key);
    setQuery(item.label);
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="relative" style={{ width }}>
      <div className="relative">
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setHighlight(0);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
              setHighlight((h) => Math.min(h + 1, filtered.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setHighlight((h) => Math.max(h - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (filtered[highlight]) pick(filtered[highlight]);
            } else if (e.key === "Escape") {
              setOpen(false);
              setQuery(selected?.label ?? "");
            }
          }}
          placeholder={placeholder}
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-label={ariaLabel}
          className="w-full rounded-lg border border-gray-200 px-3 py-2 pr-16 text-[13px]"
        />
        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
          {value && (
            <button
              type="button"
              onClick={() => {
                onChange("");
                setQuery("");
              }}
              aria-label="ล้างค่าที่เลือก"
              className="text-muted hover:text-ink"
            >
              <X size={13} />
            </button>
          )}
          <ChevronDown size={13} className="text-muted" />
        </div>
      </div>
      {open && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full mt-1 z-30 max-h-64 overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg"
        >
          {value && (
            <button
              type="button"
              onClick={() => {
                onChange("");
                setQuery("");
                setOpen(false);
              }}
              className="block w-full text-left px-3 py-2 text-[12px] text-muted hover:bg-gray-50 border-b border-gray-100"
            >
              {clearLabel}
            </button>
          )}
          {filtered.length === 0 ? (
            <div className="px-3 py-3 text-[12px] text-muted text-center">{emptyLabel}</div>
          ) : (
            filtered.map((item, i) => (
              <button
                type="button"
                key={item.key}
                role="option"
                aria-selected={item.key === value}
                onClick={() => pick(item)}
                onMouseEnter={() => setHighlight(i)}
                className={`block w-full text-left px-3 py-2 text-[12.5px] ${
                  i === highlight ? "bg-tealbg" : "hover:bg-gray-50"
                } ${item.key === value ? "font-semibold text-teal" : "text-ink"}`}
              >
                {item.label}
                {item.subLabel && <span className="text-[11px] text-muted ml-1.5">({item.subLabel})</span>}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
