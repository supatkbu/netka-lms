"use client";

import { CheckCircle2, XCircle } from "lucide-react";
import { SkillWorkspaceData } from "@/lib/api";
import SkillRadar from "./SkillRadar";

// เรดาร์อ่านไม่ออกเมื่อแกนเยอะเกิน — แสดงสูงสุด 12 ทักษะ (ทักษะบังคับก่อน แล้วตาม
// คะแนน) ที่เหลือยังอยู่ครบในตารางด้านล่าง; ต่ำกว่า 3 แกนวาดเป็นรูปหลายเหลี่ยมไม่ได้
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

// Skill Workspace Phase 4 — คะแนนทักษะรวมตามนโยบายแผนกที่แอดมินอนุมัติ แสดงเฉพาะ
// เมื่อ backend ตอบ verificationStatus = POLICY_APPLIED เท่านั้น; ไม่มีนโยบาย =
// แสดงเหตุผลแทน ไม่คำนวณ/ประมาณคะแนนฝั่ง frontend เอง
export function SkillScoresPanel({ data }: { data: SkillWorkspaceData }) {
  if (data.verificationStatus !== "POLICY_APPLIED" || !data.scores || !data.policy) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[12px] text-amber-900 mb-4" role="status">
        ยังไม่แสดงคะแนนทักษะโดยรวม — {data.unavailableReason ?? "ยังไม่มีนโยบายรวมคะแนนที่อนุมัติแล้ว"}
        <div className="text-[11px] mt-1">ด้านล่างคือหลักฐานดิบจริงที่มีอยู่ในระบบเท่านั้น</div>
      </div>
    );
  }

  const { scores, policy } = data;
  const radarSkills = [...scores.skills]
    .sort((a, b) => Number(policy.mustHave.includes(b.skillName)) - Number(policy.mustHave.includes(a.skillName)) || b.score - a.score)
    .slice(0, RADAR_MAX_AXES);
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
      {scores.skills.length >= RADAR_MIN_AXES && (
        <div className="mb-3">
          <SkillRadar areas={radarSkills.map((s) => ({ skillName: s.skillName, score: s.score, targetLevel: policy.passScore }))} />
          <div className="text-[10.5px] text-muted text-center">
            เส้นประ = เกณฑ์ผ่าน {policy.passScore} คะแนน
            {scores.skills.length > RADAR_MAX_AXES && ` · แสดง ${RADAR_MAX_AXES} จาก ${scores.skills.length} ทักษะ (ดูทั้งหมดในตาราง)`}
            {" · ลากจุดเพื่อจำลองได้ ไม่บันทึกจริง"}
          </div>
        </div>
      )}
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
                <tr key={s.skillName} className="border-b border-gray-100 align-top">
                  <td className="py-1.5 pr-2 text-ink font-semibold">
                    {s.skillName}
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
