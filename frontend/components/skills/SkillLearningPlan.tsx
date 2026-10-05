"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, Target } from "lucide-react";
import { api, SkillLearningPlan as Plan } from "@/lib/api";
import { LAYER_LABEL, LEVEL_MEANING, levelText } from "./levels";

const STATUS_LABEL: Record<string, { label: string; className: string }> = {
  passed: { label: "เรียนผ่านแล้ว", className: "bg-green-100 text-green-800" },
  "in-progress": { label: "กำลังเรียน", className: "bg-blue-100 text-blue-800" },
  overdue: { label: "เกินกำหนด", className: "bg-red-100 text-red-700" },
  "not-enrolled": { label: "ยังไม่ได้ลงทะเบียน", className: "bg-gray-100 text-gray-700" },
};

// "ต้องเรียนรู้อะไรเพิ่ม" ของทักษะที่เลือก — คอร์สที่สร้างทักษะนี้ (Skill Mapping)
// เรียงจากระดับง่ายไปยาก + สถานะของพนักงาน + ระดับคาดการณ์หลังเรียนจบ (backend
// คำนวณด้วยกติกาเดียวกับระดับจริง ไม่คำนวณฝั่งนี้เอง)
export function SkillLearningPlan({ employeeId, skillName }: { employeeId: string; skillName: string }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.skillWorkspace
      .learningPlan(employeeId, skillName)
      .then((p) => !cancelled && setPlan(p))
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [employeeId, skillName]);

  if (loading) return <div className="text-[12px] text-muted">กำลังโหลดแผนการเรียนรู้ของ {skillName}...</div>;
  if (error || !plan) return <div className="text-[12px] text-red">โหลดแผนการเรียนรู้ไม่สำเร็จ{error ? `: ${error}` : ""}</div>;

  const hasLevel = plan.currentLevel !== null && plan.targetLevel !== null;
  const gap = hasLevel ? Math.max(0, plan.targetLevel! - plan.currentLevel!) : null;
  const remaining = plan.courses.filter((c) => c.status !== "passed");

  return (
    <div className="rounded-xl border border-teal/40 bg-[#F5F6F8] p-3" aria-live="polite">
      <div className="flex flex-wrap items-center gap-2 mb-1">
        <Target size={15} className="text-teal" />
        <span className="text-[13px] font-bold text-ink">ต้องเรียนรู้อะไรเพิ่ม: {plan.skillName}</span>
        {plan.layer && <span className="rounded-full bg-white px-2 py-0.5 text-[10.5px] font-bold text-teal">{LAYER_LABEL[plan.layer]}</span>}
      </div>

      {hasLevel ? (
        <div className="text-[12px] text-ink mb-2">
          ตอนนี้ <b>{levelText(plan.currentLevel)}</b> ({LEVEL_MEANING[plan.currentLevel!]}) · เป้าหมาย <b>{levelText(plan.targetLevel)}</b>{" "}
          {gap! > 0 ? <span className="text-red">— ขาดอีก {gap} ระดับ</span> : <span className="text-green-700">— ถึงเป้าหมายแล้ว</span>}
        </div>
      ) : (
        <div className="text-[11.5px] text-muted mb-2">
          {plan.targetLevel !== null && <>เป้าหมาย <b className="text-ink">{levelText(plan.targetLevel)}</b> · </>}
          {plan.unavailableReason ?? "ยังไม่แสดงระดับทักษะ"} — แสดงเฉพาะคอร์สที่ควรเรียน
        </div>
      )}

      {plan.courses.length === 0 ? (
        <div className="text-[11.5px] text-muted">
          ยังไม่มีคอร์สที่ผูกกับทักษะนี้ — ผูกคอร์สได้ที่หน้า <Link href="/admin/skill-mapping" className="text-teal underline">Skill Mapping</Link>{" "}
          หรือให้หัวหน้าประเมินทักษะนี้จากงานจริง
        </div>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {plan.courses.map((c) => {
            const status = STATUS_LABEL[c.status] ?? STATUS_LABEL["not-enrolled"];
            const gain = c.projectedLevel !== null && plan.currentLevel !== null && c.projectedLevel > plan.currentLevel;
            return (
              <li key={c.courseId} className="rounded-lg border border-gray-200 bg-white p-2 text-[12px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/course/${c.courseId}`} className="inline-flex items-center gap-1 font-semibold text-ink hover:text-teal">
                    <BookOpen size={13} /> {c.title}
                  </Link>
                  <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${status.className}`}>{status.label}</span>
                </div>
                <div className="text-[11px] text-muted">
                  {[c.level ? `ระดับคอร์ส ${c.level}` : null, c.hours ? `${c.hours} ชม.` : null].filter(Boolean).join(" · ")}
                  {gain && (
                    <span className="text-teal font-semibold">
                      {" "}
                      · เรียนจบแล้ว → {levelText(c.projectedLevel)}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {remaining.length > 1 && plan.projectedIfAllCompleted !== null && (
        <div className="text-[11.5px] text-ink mt-2">
          ถ้าเรียนจบทั้ง {remaining.length} คอร์สที่เหลือ → <b>{levelText(plan.projectedIfAllCompleted)}</b>
        </div>
      )}
      {hasLevel && plan.targetLevel! > 3 && (
        <div className="text-[10.5px] text-muted mt-1.5">ระดับ L4 ขึ้นไปต้องมีหัวหน้ายืนยันจากผลงานจริง การเรียนอย่างเดียวขึ้นได้สูงสุด L3</div>
      )}
      {hasLevel && plan.managerLevel === null && (
        <div className="text-[10.5px] text-muted mt-1.5">ยังไม่มีผลประเมินจากหัวหน้าสำหรับทักษะนี้</div>
      )}
    </div>
  );
}
