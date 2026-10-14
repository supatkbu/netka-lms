"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// In-app replacement for window.confirm() — the native dialog can't say what
// will be lost, can't be styled as destructive, and looks unrelated to the app.
//
// Usage (promise-based so call sites keep the same shape as window.confirm):
//   const { confirm, confirmDialog } = useConfirm();
//   if (!(await confirm({ title: "...", message: "...", confirmLabel: "..." }))) return;
//   ...render {confirmDialog} once in the component's JSX.
export type ConfirmOptions = {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  // Destructive actions get the red button and focus the safe (cancel) choice first.
  destructive?: boolean;
};

export function useConfirm() {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      // A second call while one is open cancels the first rather than leaking it.
      resolver.current?.(false);
      resolver.current = resolve;
      setOpts(options);
    });
  }, []);

  const settle = useCallback((ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setOpts(null);
  }, []);

  const confirmDialog = opts ? <ConfirmDialog {...opts} onSettle={settle} /> : null;
  return { confirm, confirmDialog };
}

function ConfirmDialog({
  title,
  message,
  confirmLabel = "ยืนยัน",
  cancelLabel = "ยกเลิก",
  destructive = false,
  onSettle,
}: ConfirmOptions & { onSettle: (ok: boolean) => void }) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onSettle(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previouslyFocused?.focus?.();
    };
  }, [onSettle]);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4" onClick={() => onSettle(false)}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby={message ? "confirm-dialog-message" : undefined}
        className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="confirm-dialog-title" className="text-[18px] font-bold text-ink mb-2">
          {title}
        </h2>
        {message && (
          <p id="confirm-dialog-message" className="text-[16px] text-ink mb-2">
            {message}
          </p>
        )}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={() => onSettle(false)}
            className="rounded-lg border border-gray-300 px-4 py-2.5 min-h-[44px] text-[16px] font-semibold text-ink"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={() => onSettle(true)}
            className={`rounded-lg px-4 py-2.5 min-h-[44px] text-[16px] font-bold text-white ${destructive ? "bg-red" : "bg-teal"}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
