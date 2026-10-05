"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpenCheck, Radar, Target } from "lucide-react";
import { api, LearnedCourseStatus, SkillLearningMapData } from "@/lib/api";
import SkillRadar from "./SkillRadar";
import { LAYER_LABEL, LEVEL_MEANING, levelText } from "./levels";

const RADAR_MAX_AXES = 12;
const RADAR_MIN_AXES = 3;
const LEVEL_TO_AXIS = 20; // SkillRadar วาดบนแกน 0–100 → L × 20

function signalText(s: SkillLearningMapData["learnedSkills"][number]["signals"]): string {
  const parts: string[] = [];
  if (s.courseLevel) parts.push(`เรียนจบคอร์สระดับ ${s.courseLevel}01`);
  if (s.quizPercent !== undefined) parts.push(`แบบทดสอบถูก ${s.quizPercent}%`);
  if (s.practicalPercent !== undefined) parts.push(`งานปฏิบัติ ${s.practicalPercent}%`);
  if (s.externalLevel !== undefined) parts.push(`หลักฐานอื่น L${s.externalLevel}`);
  return parts.join(" · ");
}

// เรดาร์ "ผลการเรียน": แกน = ทักษะที่ได้จากการเรียนจริง (คอร์ส/แบบทดสอบ/งานปฏิบัติ)
// ระดับจากการเรียนล้วน (สูงสุด L3) เส้นประ = เป้าหมายของทักษะนั้นในโปรไฟล์ — ถ้าทักษะ
// จากการเรียนยังไม่ถึง 3 แกน เติมทักษะที่ต้องมี (ยังไม่มีผลการเรียน = L0) ให้วาดได้
function LearningRadar({ data }: { data: SkillLearningMapData }) {
  const [selected, setSelected] = useState<string | null>(null);
  const learned = data.learnedSkills.filter((s) => s.learningLevel !== null);
  const axes = [
    ...learned.map((s) => ({ skillName: s.skillName, level: s.learningLevel ?? 0, target: s.targetLevel ?? 0 })),
    ...data.missing
      .filter((m) => !learned.some((s) => s.skillName === m.skillName))
      .map((m) => ({ skillName: m.skillName, level: 0, target: m.targetLevel })),
  ];
  const shown = (learned.length >= RADAR_MIN_AXES ? axes.slice(0, Math.max(learned.length, 0)) : axes).slice(0, RADAR_MAX_AXES);
  const hidden = learned.length - shown.filter((a) => learned.some((s) => s.skillName === a.skillName)).length;
  const detail = selected ? data.learnedSkills.find((s) => s.skillName === selected) : null;
  const gaveSkill = selected ? data.courses.filter((c) => c.skills.some((g) => g.skillName === selected)) : [];

  const hiddenLevels = data.learnedSkills.length > 0 && learned.length === 0;

  return (
    <section className="rounded-xl border border-gray-200 p-3 mb-4">
      <div className="flex items-center gap-1.5 text-[13px] font-bold text-ink mb-1">
        <Radar size={15} /> ผลการเรียนรายทักษะ
      </div>
      <div className="text-[11.5px] text-muted mb-2">
        ระดับที่ได้จากคอร์ส แบบทดสอบ และงานปฏิบัติ (สูงสุด L3 — L4–L5 ต้องให้หัวหน้าประเมิน) · ได้ทักษะจากการเรียนแล้ว {learned.length} ทักษะ
      </div>
      {hiddenLevels ? (
        <div className="text-[12px] text-amber-800 bg-amber-50 rounded-lg px-2.5 py-1.5">{data.unavailableReason}</div>
      ) : shown.length < RADAR_MIN_AXES ? (
        <div className="text-[12px] text-muted rounded-lg border border-gray-100 p-3">
          {learned.length === 0
            ? "ยังไม่มีผลการเรียนที่ให้ทักษะ — เมื่อเรียนจบคอร์สหรือทำแบบทดสอบที่ผูกทักษะไว้ ผลจะขึ้นที่นี่"
            : `ได้ทักษะจากการเรียน: ${learned.map((s) => `${s.skillName} ${levelText(s.learningLevel)}`).join(", ")} (ต้องมีอย่างน้อย ${RADAR_MIN_AXES} ทักษะจึงจะวาดเรดาร์ได้)`}
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 items-start">
          <div>
            <SkillRadar
              areas={shown.map((a) => ({ skillName: a.skillName, score: a.level * LEVEL_TO_AXIS, targetLevel: a.target * LEVEL_TO_AXIS }))}
              selectedSkill={selected ?? undefined}
              onSelect={setSelected}
            />
            <div className="text-[10.5px] text-muted text-center">
              วงใน → นอก = L1 → L5 · เส้นประ = เป้าหมาย · คลิกทักษะเพื่อดูว่าได้มาจากการเรียนอะไร
              {hidden > 0 && ` · ซ่อน ${hidden} ทักษะ (ดูทั้งหมดในรายการ)`}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            {detail ? (
              <div className="rounded-lg border border-teal/40 bg-white p-2.5 text-[12px]">
                <div className="font-bold text-ink">
                  {detail.skillName} — {levelText(detail.learningLevel)}
                  {detail.targetLevel !== null && <span className="font-normal text-muted"> / เป้า {levelText(detail.targetLevel)}</span>}
                </div>
                <div className="text-muted">{LEVEL_MEANING[detail.learningLevel ?? 0]}</div>
                {signalText(detail.signals) && <div className="mt-1 text-ink">{signalText(detail.signals)}</div>}
                <div className="mt-1 text-muted">ได้มาจาก:</div>
                <ul className="list-disc pl-4 text-ink">
                  {detail.sources.map((src) => (
                    <li key={src}>{src}</li>
                  ))}
                </ul>
                {gaveSkill.length > 0 && (
                  <div className="mt-1 text-muted">
                    คอร์สที่ลงเรียนและให้ทักษะนี้: <span className="text-ink">{gaveSkill.map((c) => c.title).join(", ")}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-[11.5px] text-muted">คลิกทักษะบนเรดาร์หรือในรายการ เพื่อดูว่าได้มาจากการเรียนอะไร</div>
            )}
            <ul className="flex flex-col gap-1 max-h-64 overflow-y-auto">
              {learned.map((s) => (
                <li key={s.skillName}>
                  <button
                    onClick={() => setSelected(s.skillName)}
                    className={`w-full flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-[12px] hover:bg-[#F5F6F8] ${selected === s.skillName ? "bg-[#F5F6F8]" : ""}`}
                  >
                    <span className="text-ink">{s.skillName}</span>
                    <span className="whitespace-nowrap">
                      <b className="text-ink">{levelText(s.learningLevel)}</b>
                      {s.targetLevel !== null && <span className="text-muted"> / {levelText(s.targetLevel)}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}

const STATUS: Record<LearnedCourseStatus | "not-enrolled", { label: string; cls: string }> = {
  passed: { label: "เรียนผ่าน", cls: "bg-green-50 text-green-800" },
  "in-progress": { label: "กำลังเรียน", cls: "bg-blue-50 text-blue-800" },
  overdue: { label: "เกินกำหนด", cls: "bg-red-50 text-red-700" },
  "not-enrolled": { label: "ยังไม่ลงเรียน", cls: "bg-gray-100 text-gray-700" },
};

function StatusBadge({ status }: { status: LearnedCourseStatus | "not-enrolled" }) {
  return <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold whitespace-nowrap ${STATUS[status].cls}`}>{STATUS[status].label}</span>;
}

// การเรียน ↔ ทักษะ ของพนักงานหนึ่งคน: เรียนอะไรไปแล้ว (คอร์สละทักษะอะไร)
// และทักษะที่ยังขาด + คอร์สที่ช่วยปิดช่องว่าง — backend เป็นผู้ตัดสินระดับ
export function LearningSkillMap({ employeeId }: { employeeId: string }) {
  const [data, setData] = useState<SkillLearningMapData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    api.skillWorkspace
      .learningMap(employeeId)
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [employeeId]);

  if (error) return <div className="text-[12px] text-red bg-redbg rounded-lg px-3 py-2 mb-4">โหลดข้อมูลการเรียนไม่สำเร็จ: {error}</div>;
  if (!data) return <div className="text-[12px] text-muted mb-4">กำลังโหลดข้อมูลการเรียน...</div>;

  return (
    <>
    <LearningRadar data={data} />
    <div className="grid gap-4 md:grid-cols-2 mb-4 items-start">
      <section className="rounded-xl border border-gray-200 p-3">
        <div className="flex items-center gap-1.5 text-[13px] font-bold text-ink mb-2">
          <BookOpenCheck size={15} /> เรียนอะไรไปแล้ว ({data.courses.length} คอร์ส)
        </div>
        {data.courses.length === 0 ? (
          <div className="text-[12px] text-muted">ยังไม่ได้ลงเรียนคอร์สใด</div>
        ) : (
          <ul className="flex flex-col gap-2">
            {data.courses.map((c) => (
              <li key={c.courseId} className="rounded-lg border border-gray-100 p-2.5">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[12.5px] font-semibold text-ink">{c.title}</span>
                  <StatusBadge status={c.status} />
                </div>
                <div className="mt-1 text-[11.5px] text-muted">
                  {c.status === "passed" ? "ได้ทักษะ: " : "เรียนผ่านแล้วจะได้: "}
                  {c.skills.length === 0 ? (
                    <span>ยังไม่ได้ผูกทักษะกับคอร์สนี้</span>
                  ) : (
                    <span className="text-ink">{c.skills.map((s) => s.skillName).join(", ")}</span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-gray-200 p-3">
        <div className="flex items-center gap-1.5 text-[13px] font-bold text-ink mb-2">
          <Target size={15} /> {data.levelsVisible ? `ทักษะที่ยังขาด (${data.missing.length})` : `ทักษะที่ต้องมี (${data.missing.length})`}
        </div>
        {!data.levelsVisible && data.unavailableReason && (
          <div className="text-[11.5px] text-amber-800 bg-amber-50 rounded-lg px-2.5 py-1.5 mb-2">{data.unavailableReason}</div>
        )}
        {data.missing.length === 0 ? (
          <div className="text-[12px] text-muted">
            {data.levelsVisible ? "ทักษะที่ต้องมีถึงเป้าหมายครบแล้ว" : "ยังไม่มีชุดทักษะที่ต้องมี (ต้องมีแผนกและนโยบายแผนกก่อน)"}
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {data.missing.map((m) => (
              <li key={m.skillName} className="rounded-lg border border-gray-100 p-2.5">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[12.5px] font-semibold text-ink">
                    {m.skillName} <span className="text-[10.5px] font-normal text-teal">({LAYER_LABEL[m.layer]})</span>
                  </span>
                  <span className="text-[11.5px] whitespace-nowrap">
                    {m.level !== null && <b className="text-ink">{levelText(m.level)}</b>}
                    <span className="text-muted"> {m.level !== null ? "/ " : "เป้า "}{levelText(m.targetLevel)}</span>
                  </span>
                </div>
                {m.courses.length === 0 ? (
                  <div className="mt-1 text-[11px] text-muted">ยังไม่มีคอร์สที่สอนทักษะนี้ — ต้องให้หัวหน้าประเมินจากงานจริง</div>
                ) : (
                  <div className="mt-1 flex flex-col gap-1">
                    <span className="text-[11px] text-muted">คอร์สที่ช่วยได้:</span>
                    {m.courses.map((c) => (
                      <div key={c.courseId} className="flex items-center justify-between gap-2 text-[11.5px]">
                        <Link href={`/course/${c.courseId}`} className="text-ink hover:text-teal">
                          {c.title}
                          {c.level && <span className="text-muted"> · {c.level}</span>}
                        </Link>
                        <StatusBadge status={c.status} />
                      </div>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
    </>
  );
}
