"use client";

import { useEffect, useRef, useState } from "react";
import { MoreVertical } from "lucide-react";

// Minimal dropdown for secondary row-actions — no Radix/headlessui in this
// project's dependencies, so this is a plain useState + click-outside
// implementation rather than pulling in a new package for one menu.
export function KebabMenu({ children, label = "เพิ่มเติม" }: { children: React.ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex items-center justify-center rounded-md p-1 text-muted hover:bg-gray-100"
      >
        <MoreVertical size={15} />
      </button>
      {open && (
        <div
          role="menu"
          onClick={() => setOpen(false)}
          className="absolute right-0 top-full mt-1 z-20 min-w-[160px] rounded-lg border border-gray-200 bg-white py-1 shadow-lg"
        >
          {children}
        </div>
      )}
    </div>
  );
}

export function KebabMenuItem({
  onClick,
  disabled,
  tone = "default",
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  tone?: "default" | "danger";
  children: React.ReactNode;
}) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      className={`flex w-full items-center gap-2 px-3 py-2 text-left text-[12px] font-semibold disabled:opacity-50 hover:bg-gray-50 ${
        tone === "danger" ? "text-red" : "text-ink"
      }`}
    >
      {children}
    </button>
  );
}
