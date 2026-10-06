"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { CompetencySkill, SkillLevel, SkillWorkspaceData } from "@/lib/api";
import SkillRadar from "./SkillRadar";
import { SkillLearningPlan } from "./SkillLearningPlan";
import { LAYER_LABEL, LAYER_ORDER, LEVEL_MEANING, levelText } from "./levels";

// เรดาร์อ่านไม่ออกเมื่อแกนเยอะเกิน — แสดงสูงสุด 12 ทักษะ (ที่ผู้ใช้เพิ่มเอง → แผนก/
// ตำแหน่ง → หัวหน้างาน → Core) ที่เหลือยังอยู่ครบในตาราง; ต่ำกว่า 3 แกนวาดไม่ได้
const RADAR_MAX_AXES = 12;
const RADAR_MIN_AXES = 3;
const LEVEL_TO_AXIS = 20; // SkillRadar วาดบนแกน 0–100 → L × 20

function signalText(s: SkillLevel): string {
  const parts: string[] = [];
  if (s.managerLevel !== null) parts.push(`หัวหน้าประเมิน ${levelText(s.managerLevel)}`);
  if (s.signals.courseLevel) parts.push(`คอร์สระดับ ${s.signals.courseLevel}01`);
  if (s.signals.quizPercent !== undefined) parts.push(`แบบทดสอบ ${s.signals.quizPercent}%`);
  if (s.signals.practicalPercent !== undefined) parts.push(`งานปฏิบัติ ${s.signals.practicalPercent}%`);
  if (s.signals.externalLevel !== undefined) parts.push(`หลักฐานอื่น ${levelText(s.signals.externalLevel)}`);
  return parts.join(" · ") || "ยังไม่มีหลักฐาน";
}

// เลือกทักษะ (นอกเหนือจากที่อยู่บนเรดาร์แล้ว) ที่อยากพัฒนา เพื่อดูว่าต้องเรียนอะไรเพิ่ม
function AddSkillPicker({ catalog, exclude, onAdd }: { catalog: CompetencySkill[]; exclude: Set<string>; onAdd: (name: string) => void }) {
  const options = catalog.filter((s) => !exclude.has(s.name));
  if (options.length === 0) return null;
  return (
    <select
      value=""
      onChange={(e) => e.target.value && onAdd(e.target.value)}
      aria-label="เพิ่มทักษะที่อยากพัฒนา"
      className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-[11.5px] max-w-xs"
    >
      <option value="">+ เพิ่มทักษะที่อยากพัฒนา</option>
      {options.map((s) => (
        <option key={s.skillId} value={s.name}>
          {s.competencyName ? `${s.competencyName} · ${s.name}` : s.name}
        </option>
      ))}
    </select>
  );
}

// ระดับทักษะ L0–L5 ตามนโยบายแผนกที่อนุมัติ (verificationStatus = POLICY_APPLIED) —
// ไม่มีนโยบาย/ยังไม่เปิดให้พนักงานเห็น = แสดงเหตุผล + ทักษะที่ต้องมีพร้อมเป้าหมาย
// ไม่คำนวณระดับฝั่ง frontend เอง เลือกทักษะบนเรดาร์/ตาราง หรือเพิ่มทักษะใหม่ →
// แสดง "ต้องเรียนรู้อะไรเพิ่ม" (SkillLearningPlan)
export function SkillScoresPanel({ data, catalog = [], showRadar = true }: { data: SkillWorkspaceData; catalog?: CompetencySkill[]; showRadar?: boolean }) {
  const [selectedSkill, setSelectedSkill] = useState<string | null>(null);
  const [extraSkills, setExtraSkills] = useState<string[]>([]);

  useEffect(() => {
    setSelectedSkill(null);
    setExtraSkills([]);
  }, [data.employeeId]);

  const addSkill = (name: string) => {
    setExtraSkills((cur) => (cur.includes(name) ? cur : [...cur, name]));
    setSelectedSkill(name);
  };

  const plan = selectedSkill ? (
    <SkillLearningPlan employeeId={data.employeeId} skillName={selectedSkill} />
  ) : (
    <div className="text-[11.5px] text-muted">เลือกทักษะบนเรดาร์ ในตาราง หรือเพิ่มทักษะที่อยากพัฒนา เพื่อดูว่าต้องเรียนรู้อะไรเพิ่ม</div>
  );

  const profile = [...(data.profileSkills ?? [])].sort(
    (a, b) => (LAYER_ORDER[a.layer] ?? 9) - (LAYER_ORDER[b.layer] ?? 9) || a.skillName.localeCompare(b.skillName)
  );

  if (data.verificationStatus !== "POLICY_APPLIED" || !data.scores || !data.policy) {
    return (
      <div className="mb-4 flex flex-col gap-3">
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[12px] text-amber-900" role="status">
          ยังไม่แสดงระดับทักษะ — {data.unavailableReason ?? "ยังไม่มีนโยบายทักษะของแผนกที่อนุมัติแล้ว"}
        </div>
        {profile.length > 0 && (
          <div className="rounded-xl border border-gray-200 p-3">
            <div className="text-[12.5px] font-bold text-ink mb-2">ทักษะที่ต้องมี{data.department ? ` (${data.department})` : ""}</div>
            <div className="flex flex-wrap gap-1.5">
              {profile.map((p) => (
                <button
                  key={p.skillName}
                  onClick={() => setSelectedSkill(p.skillName)}
                  className={`rounded-full border px-2.5 py-0.5 text-[11.5px] ${selectedSkill === p.skillName ? "border-teal bg-white text-teal" : "border-gray-200 bg-[#F5F6F8] text-ink"}`}
                >
                  {p.skillName} <span className="text-muted">· {LAYER_LABEL[p.layer]} เป้า {levelText(p.targetLevel)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="flex flex-col gap-2">
          <AddSkillPicker catalog={catalog} exclude={new Set(selectedSkill ? [selectedSkill] : [])} onAdd={setSelectedSkill} />
          {selectedSkill && plan}
        </div>
      </div>
    );
  }

  const { scores, policy } = data;
  const byPosition = data.policySource === "position";
  const positionMissing = scores.positionMissing ?? [];
  const positionSkillCount = profile.filter((p) => p.layer === "role").length;
  const levelByName = new Map(scores.skills.map((s) => [s.skillName, s]));
  const ordered = [...extraSkills, ...profile.map((p) => p.skillName)];
  const radarNames = [...new Set(ordered)].slice(0, RADAR_MAX_AXES);
  const hiddenCount = new Set(ordered).size - radarNames.length;
  const tableRows = [...scores.skills].sort(
    (a, b) => (LAYER_ORDER[a.layer ?? ""] ?? 9) - (LAYER_ORDER[b.layer ?? ""] ?? 9) || a.skillName.localeCompare(b.skillName)
  );

  return (
    <div className="rounded-xl border border-gray-200 p-3 mb-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="text-[12.5px] font-bold text-ink">
          {byPosition ? `ระดับทักษะตามตำแหน่ง ${data.position ?? ""}` : `ระดับทักษะตามนโยบายแผนก ${policy.department}`}
        </div>
        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${scores.ready ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-700"}`}>
          {`ทักษะ${byPosition ? "ตำแหน่ง" : "แผนก"}${scores.ready ? "ถึงเป้าหมาย" : "ยังไม่ถึงเป้าหมาย"}`}
        </span>
      </div>
      <div className="text-[11px] text-muted mb-3">
        {byPosition ? (
          <>ทักษะตำแหน่งถึงเป้า {positionSkillCount - positionMissing.length}/{positionSkillCount} · แผนกยังไม่มีนโยบายทักษะ</>
        ) : (
          <>ทักษะแผนกถึงเป้า {scores.passedCount}/{scores.requiredCovered}</>
        )}
        {" "}· นับหลักฐาน {policy.reassessMonths} เดือนล่าสุด
        {scores.mustHaveMissing.length > 0 && <span className="text-red"> · ยังไม่ถึงเป้า: {scores.mustHaveMissing.join(", ")}</span>}
        {positionMissing.length > 0 && <span className="text-red"> · ทักษะตำแหน่งที่ยังไม่ถึงเป้า: {positionMissing.join(", ")}</span>}
        {scores.coreMissing.length > 0 && <span> · Core ที่ยังไม่ถึง L2: {scores.coreMissing.join(", ")}</span>}
      </div>

      {!showRadar ? (
        <div className="flex flex-col gap-2 mb-3">
          <AddSkillPicker catalog={catalog} exclude={new Set(radarNames)} onAdd={addSkill} />
          {plan}
        </div>
      ) : (
      <div className="grid gap-3 md:grid-cols-2 mb-3 items-start">
        <div>
          {radarNames.length >= RADAR_MIN_AXES ? (
            <>
              <SkillRadar
                areas={radarNames.map((name) => {
                  const s = levelByName.get(name);
                  return { skillName: name, score: (s?.level ?? 0) * LEVEL_TO_AXIS, targetLevel: (s?.targetLevel ?? 0) * LEVEL_TO_AXIS };
                })}
                selectedSkill={selectedSkill ?? undefined}
                onSelect={setSelectedSkill}
              />
              <div className="text-[10.5px] text-muted text-center">
                วงใน → นอก = L1 → L5 · เส้นประ = เป้าหมายของแต่ละทักษะ · คลิกทักษะเพื่อดูสิ่งที่ต้องเรียนเพิ่ม
                {hiddenCount > 0 && ` · ซ่อน ${hiddenCount} ทักษะ (ดูทั้งหมดในตาราง)`}
              </div>
            </>
          ) : (
            <div className="text-[11.5px] text-muted rounded-lg border border-gray-200 p-3">
              ต้องมีอย่างน้อย {RADAR_MIN_AXES} ทักษะจึงจะวาดเรดาร์ได้ — เพิ่มทักษะที่อยากพัฒนาด้านล่าง
            </div>
          )}
          <div className="mt-2 flex justify-center">
            <AddSkillPicker catalog={catalog} exclude={new Set(radarNames)} onAdd={addSkill} />
          </div>
        </div>
        <div>{plan}</div>
      </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-[12px]">
          <thead>
            <tr className="text-left text-muted border-b border-gray-200">
              <th className="py-1.5 pr-2 font-semibold">ทักษะ</th>
              <th className="py-1.5 pr-2 font-semibold">ระดับ / เป้า</th>
              <th className="py-1.5 pr-2 font-semibold">หลักฐาน</th>
              <th className="py-1.5 font-semibold">ผล</th>
            </tr>
          </thead>
          <tbody>
            {tableRows.map((s) => (
              <tr key={s.skillName} className={`border-b border-gray-100 align-top ${selectedSkill === s.skillName ? "bg-[#F5F6F8]" : ""}`}>
                <td className="py-1.5 pr-2 text-ink font-semibold">
                  <button onClick={() => setSelectedSkill(s.skillName)} className="text-left hover:text-teal">
                    {s.skillName}
                  </button>
                  {s.layer && <span className="ml-1 text-[10px] font-normal text-teal">({LAYER_LABEL[s.layer]})</span>}
                </td>
                <td className="py-1.5 pr-2 whitespace-nowrap" title={LEVEL_MEANING[s.level]}>
                  <b className="text-ink">{levelText(s.level)}</b>
                  <span className="text-muted"> / {levelText(s.targetLevel)}</span>
                </td>
                <td className="py-1.5 pr-2 text-muted text-[11px]">
                  {signalText(s)}
                  {s.stale && (
                    <span className="ml-1 inline-flex items-center gap-0.5 text-amber-700">
                      <Clock size={11} /> ต้องประเมินใหม่
                    </span>
                  )}
                </td>
                <td className="py-1.5">
                  {s.targetLevel === null ? (
                    <span className="text-[10.5px] text-muted">–</span>
                  ) : s.passed ? (
                    <CheckCircle2 size={15} className="text-green-600" aria-label="ถึงเป้าหมาย" />
                  ) : (
                    <XCircle size={15} className="text-gray-400" aria-label="ยังไม่ถึงเป้าหมาย" />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
