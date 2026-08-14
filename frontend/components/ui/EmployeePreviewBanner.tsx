import { Eye } from "lucide-react";
import { EmployeeOption } from "@/lib/useEffectiveUserId";

// Shown only when an admin is browsing the employee zone via the "view as"
// switcher — same purpose as ManagerPreviewBanner: makes explicit whose
// real data is being previewed (admin has none of their own worth showing)
// and lets them switch to another real employee.
export function EmployeePreviewBanner({
  employees,
  selected,
  onChange,
}: {
  employees: EmployeeOption[];
  selected: string | null;
  onChange: (userId: string) => void;
}) {
  if (employees.length === 0) {
    return (
      <div className="rounded-xl px-4 py-2.5 mb-4 bg-amberbg text-[12.5px]" style={{ color: "#7A4A12" }}>
        กำลังดูมุมมองพนักงานในฐานะแอดมิน — แต่ยังไม่มีพนักงานคนไหนถูกลงทะเบียนในระบบเลย
      </div>
    );
  }
  return (
    <div className="rounded-xl px-4 py-2.5 mb-4 bg-amberbg flex items-center gap-2 flex-wrap" style={{ color: "#7A4A12" }}>
      <Eye size={15} />
      <span className="text-[12.5px] font-semibold">กำลังดูมุมมองพนักงานในฐานะแอดมิน —</span>
      <select
        value={selected ?? ""}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-lg border border-amber/30 bg-white px-2 py-1 text-[12.5px] font-semibold text-ink"
      >
        {employees.map((e) => (
          <option key={e.userId} value={e.userId}>
            {e.userDisplayName ?? e.userId}
            {e.position ? ` (${e.position})` : ""}
          </option>
        ))}
      </select>
    </div>
  );
}
