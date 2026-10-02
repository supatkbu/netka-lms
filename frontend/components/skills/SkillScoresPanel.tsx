"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { CompetencySkill, SkillWorkspaceData } from "@/lib/api";
import SkillRadar from "./SkillRadar";
import { SkillLearningPlan } from "./SkillLearningPlan";

// เรดาร์อ่านไม่ออกเมื่อแกนเยอะเกิน — แสดงสูงสุด 12 ทักษะ (ทักษะที่ผู้ใช้เพิ่มเอง +
// ทักษะบังคับก่อน แล้วตามคะแนน) ที่เหลือยังอยู่ครบในตารางด้านล่าง; ต่ำกว่า 3 แกนวาด
// เป็นรูปหลายเหลี่ยมไม่ได้
const RADAR_MAX_AXES = 12;
const RADAR_MIN_AXES = 3;

const BASIS_LABEL: Record<string, string> = {
  blended: "หัวหน้า + การเรียนรู้",
  manager_only: "หัวหน้าประเมินเท่านั้น",
  learning_only: "การเรียนรู้เท่านั้น",
};

const COMPONENT_LABEL: Record<string, string> = {
  quiz: "แบบทดสอบ",
  practical: "งานปฏิบัติ",
  course: "คอร์ส",
  external: "หลักฐานอื่น",
};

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

// Skill Workspace Phase 4 — คะแนนทักษะรวมตามนโยบายแผนกที่แอดมินอนุมัติ แสดงเฉพาะ
// เมื่อ backend ตอบ verificationStatus = POLICY_APPLIED เท่านั้น; ไม่มีนโยบาย =
// แสดงเหตุผลแทน ไม่คำนวณ/ประมาณคะแนนฝั่ง frontend เอง เลือกทักษะบนเรดาร์/ตาราง
// หรือเพิ่มทักษะใหม่ → แสดง "ต้องเรียนรู้อะไรเพิ่ม" (SkillLearningPlan)
export function SkillScoresPanel({ data, catalog = [] }: { data: SkillWorkspaceData; catalog?: CompetencySkill[] }) {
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

  if (data.verificationStatus !== "POLICY_APPLIED" || !data.scores || !data.policy) {
    return (
      <div className="mb-4 flex flex-col gap-3">
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[12px] text-amber-900" role="status">
          ยังไม่แสดงคะแนนทักษะโดยรวม — {data.unavailableReason ?? "ยังไม่มีนโยบายรวมคะแนนที่อนุมัติแล้ว"}
          <div className="text-[11px] mt-1">ด้านล่างคือหลักฐานดิบจริงที่มีอยู่ในระบบเท่านั้น</div>
        </div>
        <div className="flex flex-col gap-2">
          <AddSkillPicker catalog={catalog} exclude={new Set(selectedSkill ? [selectedSkill] : [])} onAdd={setSelectedSkill} />
          {selectedSkill && plan}
        </div>
      </div>
    );
  }

  const { scores, policy } = data;
  const scoreByName = new Map(scores.skills.map((s) => [s.skillName, s.score]));
  // แกนเรดาร์: ทักษะที่เพิ่มเอง → ทักษะบังคับ (แม้ยังไม่มีหลักฐาน = 0) → ที่เหลือตามคะแนน
  const ordered = [
    ...extraSkills,
    ...policy.mustHave,
    ...[...scores.skills].sort((a, b) => b.score - a.score).map((s) => s.skillName),
  ];
  const radarNames = [...new Set(ordered)].slice(0, RADAR_MAX_AXES);
  const hiddenCount = new Set(ordered).size - radarNames.length;

  return (
    <div className="rounded-xl border border-gray-200 p-3 mb-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="text-[12.5px] font-bold text-ink">คะแนนทักษะตามนโยบายแผนก {policy.department}</div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
            scores.ready ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-700"
          }`}
        >
          {scores.ready ? "ผ่านเกณฑ์แผนก" : "ยังไม่ผ่านเกณฑ์แผนก"}
        </span>
      </div>
      <div className="text-[11px] text-muted mb-3">
        ผ่าน {scores.passedCount}/{scores.requiredCovered} ทักษะที่ต้องการ · เกณฑ์ผ่าน {policy.passScore} คะแนน · น้ำหนักหัวหน้า{" "}
        {policy.managerWeight}% · นับหลักฐาน {policy.reassessMonths} เดือนล่าสุด
        {scores.mustHaveMissing.length > 0 && (
          <span className="text-red"> · ทักษะบังคับที่ยังไม่ผ่าน: {scores.mustHaveMissing.join(", ")}</span>
        )}
      </div>

      <div className="grid gap-3 md:grid-cols-2 mb-3 items-start">
        <div>
          {radarNames.length >= RADAR_MIN_AXES ? (
            <>
              <SkillRadar
                areas={radarNames.map((name) => ({ skillName: name, score: scoreByName.get(name) ?? 0, targetLevel: policy.passScore }))}
                selectedSkill={selectedSkill ?? undefined}
                onSelect={setSelectedSkill}
              />
              <div className="text-[10.5px] text-muted text-center">
                เส้นประ = เกณฑ์ผ่าน {policy.passScore} คะแนน · คลิกทักษะเพื่อดูสิ่งที่ต้องเรียนเพิ่ม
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

      {scores.skills.length === 0 ? (
        <div className="text-[12px] text-muted">ยังไม่มีหลักฐานภายในช่วงเวลาของนโยบาย</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead>
              <tr className="text-left text-muted border-b border-gray-200">
                <th className="py-1.5 pr-2 font-semibold">ทักษะ</th>
                <th className="py-1.5 pr-2 font-semibold text-right">คะแนน</th>
                <th className="py-1.5 pr-2 font-semibold">ที่มา</th>
                <th className="py-1.5 font-semibold">ผล</th>
              </tr>
            </thead>
            <tbody>
              {scores.skills.map((s) => (
                <tr key={s.skillName} className={`border-b border-gray-100 align-top ${selectedSkill === s.skillName ? "bg-[#F5F6F8]" : ""}`}>
                  <td className="py-1.5 pr-2 text-ink font-semibold">
                    <button onClick={() => setSelectedSkill(s.skillName)} className="text-left hover:text-teal">
                      {s.skillName}
                    </button>
                    {policy.mustHave.includes(s.skillName) && <span className="ml-1 text-[10px] text-teal">(บังคับ)</span>}
                  </td>
                  <td className="py-1.5 pr-2 text-right font-bold text-ink">{s.score}</td>
                  <td className="py-1.5 pr-2 text-muted">
                    {BASIS_LABEL[s.basis]}
                    <div className="text-[10.5px]">
                      {[
                        s.managerScore !== null ? `หัวหน้า ${s.managerScore}` : null,
                        ...Object.entries(s.components).map(([k, v]) => `${COMPONENT_LABEL[k] ?? k} ${v}`),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </td>
                  <td className="py-1.5">
                    {s.passed ? (
                      <CheckCircle2 size={15} className="text-green-600" aria-label="ผ่าน" />
                    ) : (
                      <XCircle size={15} className="text-gray-400" aria-label="ยังไม่ผ่าน" />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
