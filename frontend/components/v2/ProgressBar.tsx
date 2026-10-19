import { STATUS_BG_CLASS, statusFromPercent, type Status } from "@/lib/status-v2";

/** Width is the real percentage (0-100), never normalised against the max.
 *  `target` draws a marker line; `value=null` renders an empty track (no data). */
export function ProgressBar({
  value,
  target,
  status,
  label,
  height = 8,
  tone,
}: {
  value: number | null | undefined;
  target?: number;
  status?: Status;
  label?: string;
  height?: number;
  /** Override the status colour, e.g. the accent colour for learning progress. */
  tone?: string;
}) {
  const has = value != null && Number.isFinite(value);
  const pct = has ? Math.min(100, Math.max(0, value as number)) : 0;
  const st = status ?? statusFromPercent(value);
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={has ? Math.round(pct) : undefined}
      aria-label={label ?? (has ? `${Math.round(pct)}%` : "ไม่มีข้อมูล")}
      className="relative w-full rounded-full bg-v2-muted"
      style={{ height }}
    >
      {has && (
        <div
          className={`h-full rounded-full ${tone ?? STATUS_BG_CLASS[st]}`}
          style={{ width: `${pct}%` }}
        />
      )}
      {target != null && (
        <div
          aria-hidden="true"
          className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-v2-ink"
          style={{ left: `${Math.min(100, Math.max(0, target))}%` }}
        />
      )}
    </div>
  );
}
