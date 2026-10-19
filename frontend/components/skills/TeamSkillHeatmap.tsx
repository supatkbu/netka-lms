"use client";

import { TeamSkillRow } from "@/lib/api";
import { LAYER_ORDER, LEVEL_MEANING, levelText } from "./levels";

// สีของช่อง heatmap — สถานะเทียบเป้าหมาย ไม่ใช่สีตามระดับดิบ (L2 ที่เป้า L2 = ผ่าน)
function cellClass(level: number, target: number | null): string {
  if (target === null) return "bg-gray-50 text-gray-500";
  if (level >= target) return "bg-green-100 text-green-900";
  if (level === target - 1) return "bg-amber-100 text-amber-900";
  return "bg-red-50 text-red-800";
}

// หัวหน้างาน: สมาชิก × ทักษะ (ทักษะแผนก/ตำแหน่งก่อน แล้ว Management แล้ว Core)
export function TeamSkillHeatmap({ rows, onSelect }: { rows: TeamSkillRow[]; onSelect?: (userId: string) => void }) {
  const layerBySkill = new Map<string, string>();
  for (const r of rows) for (const s of r.skills) if (s.layer && !layerBySkill.has(s.skillName)) layerBySkill.set(s.skillName, s.layer);
  const skillNames = [...layerBySkill.keys()].sort(
    (a, b) => (LAYER_ORDER[layerBySkill.get(a)!] ?? 9) - (LAYER_ORDER[layerBySkill.get(b)!] ?? 9) || a.localeCompare(b)
  );

  if (rows.length === 0) {
    return <div className="rounded-xl border border-gray-200 p-4 text-[12.5px] text-muted">ยังไม่มีลูกทีมผูกกับคุณในระบบ (ตั้งค่าที่ "กำหนดหัวหน้างาน")</div>;
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-3 text-[11px] text-muted">
        <span><span className="inline-block w-3 h-3 rounded-sm bg-green-100 align-middle mr-1" />ถึงเป้า</span>
        <span><span className="inline-block w-3 h-3 rounded-sm bg-amber-100 align-middle mr-1" />ต่ำกว่าเป้า 1 ระดับ</span>
        <span><span className="inline-block w-3 h-3 rounded-sm bg-red-50 align-middle mr-1" />ต่ำกว่าเป้า 2 ระดับขึ้นไป</span>
        <span>* = ต้องประเมินใหม่</span>
      </div>
      <div className="overflow-x-auto rounded-xl border border-gray-200">
        <table className="text-[11.5px] border-collapse">
          <thead>
            <tr className="bg-[#F5F6F8]">
              <th className="sticky left-0 bg-[#F5F6F8] text-left font-semibold text-ink px-3 py-2 min-w-[160px]">สมาชิก</th>
              {skillNames.map((name) => (
                <th key={name} className="px-1.5 py-2 font-medium text-muted align-bottom" style={{ minWidth: 96 }}>
                  <div className="w-[88px] mx-auto text-[10.5px] leading-tight [overflow-wrap:normal] [word-break:normal]" title={name}>
                    {name}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const bySkill = new Map(r.skills.map((s) => [s.skillName, s]));
              return (
                <tr key={r.userId} className="border-t border-gray-100">
                  <th scope="row" className="sticky left-0 bg-white text-left font-normal px-3 py-1.5">
                    <button onClick={() => onSelect?.(r.userId)} className="text-left font-semibold text-ink hover:text-teal">
                      {r.userDisplayName}
                    </button>
                    <div className="text-[10.5px] text-muted">{[r.position, r.department].filter(Boolean).join(" · ") || "ยังไม่มีแผนก"}</div>
                    {r.verificationStatus !== "POLICY_APPLIED" && <div className="text-[10px] text-amber-700">{r.unavailableReason}</div>}
                  </th>
                  {skillNames.map((name) => {
                    const s = bySkill.get(name);
                    if (!s) return <td key={name} className="text-center text-gray-300">·</td>;
                    return (
                      <td key={name} className="p-0.5 text-center">
                        <div
                          className={`rounded px-1 py-1 font-mono font-semibold ${cellClass(s.level, s.targetLevel)}`}
                          title={`${name}: ${levelText(s.level)} (${LEVEL_MEANING[s.level]}) / เป้า ${levelText(s.targetLevel)}`}
                        >
                          {levelText(s.level)}
                          {s.stale ? "*" : ""}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
