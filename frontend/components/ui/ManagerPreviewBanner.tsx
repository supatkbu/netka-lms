import { Eye } from "lucide-react";
import { ManagerOption } from "@/lib/useEffectiveManagerId";

// Shown only when an admin is browsing the manager zone via the "view as"
// switcher — makes explicit whose real team is being previewed (admin has
// no team of their own, see useEffectiveManagerId) and lets them switch to
// another real manager instead of silently guessing which one they're
// looking at.
export function ManagerPreviewBanner({
  managers,
  selected,
  onChange,
}: {
  managers: ManagerOption[];
  selected: string | null;
  onChange: (managerId: string) => void;
}) {
  if (managers.length === 0) {
    return (
      <div className="rounded-xl px-4 py-2.5 mb-4 bg-amberbg text-[12.5px]" style={{ color: "#7A4A12" }}>
        กำลังดูมุมมองหัวหน้างานในฐานะแอดมิน — แต่ยังไม่มีหัวหน้างานคนไหนถูกกำหนดทีมงานจริงในระบบเลย
      </div>
    );
  }
  return (
    <div className="rounded-xl px-4 py-2.5 mb-4 bg-amberbg flex items-center gap-2 flex-wrap" style={{ color: "#7A4A12" }}>
      <Eye size={15} />
      <span className="text-[12.5px] font-semibold">กำลังดูมุมมองหัวหน้างานในฐานะแอดมิน — ทีมของ</span>
      <select
        aria-label="เลือกหัวหน้างานที่ต้องการดูแทน"
        value={selected ?? ""}
        onChange={(e) => onChange(e.target.value)}
        className="max-w-full rounded-lg border border-amber/30 bg-white px-2 py-1 text-[12.5px] font-semibold text-ink"
      >
        {managers.map((m) => (
          <option key={m.managerId} value={m.managerId}>
            {m.managerDisplayName ?? m.managerId} ({m.teamSize} คน)
          </option>
        ))}
      </select>
    </div>
  );
}
