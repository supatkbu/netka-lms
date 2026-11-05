"use client";

import { Eye } from "lucide-react";
import { useUiV2 } from "@/lib/ui-v2";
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
  // In ui_v2 the app shell shows this bar once for every manager page (spec §2).
  const uiV2 = useUiV2();
  if (uiV2) return null;
  if (managers.length === 0) {
    return (
      <div className="rounded-xl px-4 py-2.5 mb-4 bg-amberbg text-[12.5px]" style={{ color: "rgb(var(--c-amberfg))" }}>
        กำลังดูมุมมองหัวหน้างานในฐานะแอดมิน — แต่ยังไม่มีหัวหน้างานคนไหนถูกกำหนดทีมงานจริงในระบบเลย
      </div>
    );
  }
  return (
    <div className="rounded-xl px-4 py-2.5 mb-4 bg-amberbg flex items-center gap-2 flex-wrap" style={{ color: "rgb(var(--c-amberfg))" }}>
      <Eye size={15} />
      <span className="text-[12.5px] font-semibold">กำลังดูมุมมองหัวหน้างานในฐานะแอดมิน — ทีมของ</span>
      <select
        value={selected ?? ""}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-lg border border-amber/30 bg-white px-2 py-1 text-[12.5px] font-semibold text-ink"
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
