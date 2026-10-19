import { ProgressBar } from "./ProgressBar";
import { STATUS_TEXT_CLASS, type Status } from "@/lib/status-v2";

/** KPI tile. `def` (the definition line, ideally with numerator/denominator) is
 *  required on purpose: no number on a v2 screen without saying what it counts. */
export function KpiCard({
  label,
  value,
  def,
  status,
  target,
  percent,
  topBar = false,
  action,
}: {
  label: string;
  value: string;
  def: string;
  status: Status;
  target?: number;
  /** When set, draws a progress bar of this real percentage. */
  percent?: number | null;
  /** Colour strip along the top edge (executive KPI style). */
  topBar?: boolean;
  /** Link-style button under the definition, e.g. "ดูรายชื่อ". */
  action?: { label: string; onClick: () => void; expanded?: boolean };
}) {
  const strip = { success: "bg-v2-success", warning: "bg-v2-warning", danger: "bg-v2-danger", none: "bg-v2-border" }[status];
  return (
    <section className="relative overflow-hidden rounded-[20px] border border-v2-border bg-v2-surface p-6">
      {topBar && <div aria-hidden="true" className={`absolute inset-x-0 top-0 h-1 ${strip}`} />}
      <div className="text-[13px] text-v2-sub">{label}</div>
      <div className={`v2-head mt-1 text-[34px] font-semibold leading-tight ${STATUS_TEXT_CLASS[status]}`}>{value}</div>
      <div className="mt-1 text-[13px] text-v2-sub">{def}</div>
      {action && (
        <button type="button" onClick={action.onClick} aria-expanded={action.expanded}
          className="mt-2 min-h-[40px] text-[14px] font-medium text-v2-accent underline">
          {action.label}
        </button>
      )}
      {percent !== undefined && (
        <div className="mt-3">
          <ProgressBar value={percent} target={target} status={status} />
        </div>
      )}
    </section>
  );
}
