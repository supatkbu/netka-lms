"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpenCheck, Target } from "lucide-react";
import { api, LearnedCourseStatus, SkillLearningMapData } from "@/lib/api";
import { LAYER_LABEL, levelText } from "./levels";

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
  );
}
