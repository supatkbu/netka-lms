"use client";

import type { InputHTMLAttributes } from "react";

// A date field that DISPLAYS dd/mm/yyyy in the Buddhist era (matching the Thai
// dates everywhere else in the UI) while still using the browser's own date
// picker. A native <input type="date"> shows the browser's locale format
// (mm/dd/yyyy on an English browser) and the page cannot override it, so the
// real input stays on top, transparent, and a Thai-formatted label sits under it.
// Value and onChange are the native ones (ISO "YYYY-MM-DD").

export function formatThaiDate(iso: string | undefined | null): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  if (!m) return "";
  return `${m[3]}/${m[2]}/${Number(m[1]) + 543}`;
}

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value"> & { value?: string | null };

export function ThaiDateInput({ value, className = "", style, ...rest }: Props) {
  const text = formatThaiDate(value);
  return (
    <div className={`relative inline-flex items-center ${className}`} style={style}>
      <span className={text ? "" : "text-muted"} aria-hidden="true">{text || "วว/ดด/ปปปป"}</span>
      <input
        {...rest}
        type="date"
        value={value ?? ""}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
      />
    </div>
  );
}
