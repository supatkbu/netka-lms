"use client";

import { Eye } from "lucide-react";
import { useEffectiveManagerId } from "@/lib/useEffectiveManagerId";

/** Yellow bar under the header while an admin browses the manager view (spec §2).
 *  Rendered by the shell, so it is on every manager page, announcements included. */
export function AdminViewBar() {
  const { isPreviewing, managers, selected, setSelected } = useEffectiveManagerId();
  if (!isPreviewing) return null;
  return (
    <div role="region" aria-label="ดูในฐานะแอดมิน" className="border-b border-v2-warning/40 bg-v2-warning/20 text-v2-text">
      <div className="mx-auto flex max-w-[1360px] flex-wrap items-center gap-2 px-4 py-2 text-[13px] md:px-6">
        <Eye size={15} aria-hidden="true" />
        {managers.length === 0 ? (
          <span className="font-medium">กำลังดูมุมมองหัวหน้างานในฐานะแอดมิน แต่ยังไม่มีหัวหน้างานคนไหนถูกกำหนดทีมในระบบ</span>
        ) : (
          <>
            <label htmlFor="v2-admin-team" className="font-medium">ดูในฐานะแอดมิน · ทีมของ</label>
            <select
              id="v2-admin-team"
              value={selected ?? ""}
              onChange={(e) => setSelected(e.target.value)}
              className="min-h-[36px] rounded-[10px] border border-v2-border bg-v2-surface px-2 text-[13px] font-medium text-v2-text"
            >
              {managers.map((m) => (
                <option key={m.managerId} value={m.managerId}>
                  {m.managerDisplayName ?? m.managerId} ({m.teamSize} คน)
                </option>
              ))}
            </select>
          </>
        )}
      </div>
    </div>
  );
}
