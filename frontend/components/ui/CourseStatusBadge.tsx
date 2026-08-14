import { CourseStatus } from "@/lib/api";
import { STATUS_META } from "@/lib/courseStatus";

export function CourseStatusBadge({ status }: { status: CourseStatus }) {
  const meta = STATUS_META[status];
  return (
    <span
      className="inline-block text-[11px] font-bold px-2.5 py-[3px] rounded-full"
      style={{ color: meta.text, background: meta.bg }}
    >
      {meta.label}
    </span>
  );
}
