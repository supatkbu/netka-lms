"use client";

import { useRef, type InputHTMLAttributes, type MouseEvent } from "react";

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

export function ThaiDateInput({ value, className = "", style, disabled, onClick, ...rest }: Props) {
  const text = formatThaiDate(value);
  const inputRef = useRef<HTMLInputElement>(null);

  const openPicker = () => {
    if (disabled) return;
    const input = inputRef.current;
    input?.focus();
    try {
      input?.showPicker?.();
    } catch {
      // Browsers without showPicker still leave the native input focused.
    }
  };

  const handleInputClick = (event: MouseEvent<HTMLInputElement>) => {
    onClick?.(event);
    if (!event.defaultPrevented) openPicker();
  };

  return (
    <div className={`relative inline-flex items-center focus-within:ring-2 focus-within:ring-primary/30 ${className}`} style={style}>
      <span className={`${text ? "" : "text-muted"} pr-7`} aria-hidden="true">{text || "วว/ดด/ปปปป"}</span>
      <input
        {...rest}
        ref={inputRef}
        type="date"
        value={value ?? ""}
        disabled={disabled}
        onClick={handleInputClick}
        className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
      />
      <button
        type="button"
        aria-label="เปิดปฏิทิน"
        disabled={disabled}
        onClick={openPicker}
        className="absolute inset-y-0 right-0 z-20 inline-flex w-10 items-center justify-center text-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M6 2v4M18 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2Z" />
        </svg>
      </button>
    </div>
  );
}
