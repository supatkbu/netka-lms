"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, Target } from "lucide-react";
import { api, SkillLearningPlan as Plan } from "@/lib/api";

const STATUS_LABEL: Record<string, { label: string; className: string }> = {
  passed: { label: "เรียนผ่านแล้ว", className: "bg-green-100 text-green-800" },
  "in-progress": { label: "กำลังเรียน", className: "bg-blue-100 text-blue-800" },
  overdue: { label: "เกินกำหนด", className: "bg-red-100 text-red-700" },
  "not-enrolled": { label: "ยังไม่ได้ลงทะเบียน", className: "bg-gray-100 text-gray-700" },
};

// "ต้องเรียนรู้อะไรเพิ่ม" ของทักษะที่เลือกบนเรดาร์ — คอร์สที่สร้างทักษะนี้ (Skill
// Mapping) + สถานะของพนักงาน + คะแนนคาดการณ์หลังเรียนจบ (backend คำนวณด้วยสูตร
// นโยบายจริง ไม่คำนวณฝั่งนี้เอง)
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

  const hasScore = plan.currentScore !== null && plan.passScore !== null;
  const gap = hasScore ? Math.max(0, plan.passScore! - plan.currentScore!) : null;
  const remaining = plan.courses.filter((c) => c.status !== "passed");

  return (
    <div className="rounded-xl border border-teal/40 bg-[#F5F6F8] p-3" aria-live="polite">
      <div className="flex flex-wrap items-center gap-2 mb-1">
        <Target size={15} className="text-teal" />
        <span className="text-[13px] font-bold text-ink">ต้องเรียนรู้อะไรเพิ่ม: {plan.skillName}</span>
        {plan.isMustHave && <span className="rounded-full bg-white px-2 py-0.5 text-[10.5px] font-bold text-teal">ทักษะบังคับ</span>}
      </div>

      {hasScore ? (
        <div className="text-[12px] text-ink mb-2">
          คะแนนตอนนี้ <b>{plan.currentScore}</b> / เกณฑ์ผ่าน <b>{plan.passScore}</b>{" "}
          {gap! > 0 ? <span className="text-red">— ขาดอีก {gap} คะแนน</span> : <span className="text-green-700">— ผ่านเกณฑ์แล้ว</span>}
        </div>
      ) : (
        <div className="text-[11.5px] text-muted mb-2">{plan.unavailableReason ?? "ยังไม่มีนโยบายแผนก จึงยังไม่แสดงคะแนน"} — แสดงเฉพาะคอร์สที่ควรเรียน</div>
      )}

      {plan.courses.length === 0 ? (
        <div className="text-[11.5px] text-muted">
          ยังไม่มีคอร์สที่ map กับทักษะนี้ — ให้แอดมินผูกคอร์สกับทักษะที่หน้า <Link href="/admin/skill-mapping" className="text-teal underline">Skill Mapping</Link>{" "}
          หรือให้หัวหน้าประเมินทักษะนี้โดยตรง
        </div>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {plan.courses.map((c) => {
            const status = STATUS_LABEL[c.status] ?? STATUS_LABEL["not-enrolled"];
            return (
              <li key={c.courseId} className="rounded-lg border border-gray-200 bg-white p-2 text-[12px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/course/${c.courseId}`} className="inline-flex items-center gap-1 font-semibold text-ink hover:text-teal">
                    <BookOpen size={13} /> {c.title}
                  </Link>
                  <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${status.className}`}>{status.label}</span>
                </div>
                <div className="text-[11px] text-muted">
                  {[c.level ? `ระดับ ${c.level}` : null, c.hours ? `${c.hours} ชม.` : null, `น้ำหนักต่อทักษะ ${c.weight}%`].filter(Boolean).join(" · ")}
                  {c.projectedScore !== null && plan.currentScore !== null && c.projectedScore > plan.currentScore && (
                    <span className="text-teal font-semibold">
                      {" "}
                      · เรียนจบแล้ว → {c.projectedScore} คะแนน (+{c.projectedScore - plan.currentScore})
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
          ถ้าเรียนจบทั้ง {remaining.length} คอร์สที่เหลือ → <b>{plan.projectedIfAllCompleted}</b> คะแนน
          {plan.passScore !== null && plan.projectedIfAllCompleted < plan.passScore && " (ยังไม่ถึงเกณฑ์ ต้องมีผลประเมินจากหัวหน้าหรือแบบทดสอบเพิ่ม)"}
        </div>
      )}
      {hasScore && plan.managerScore === null && (
        <div className="text-[10.5px] text-muted mt-1.5">ยังไม่มีผลประเมินจากหัวหน้าสำหรับทักษะนี้ — บันทึกได้ที่ฟอร์ม &quot;บันทึกผลประเมินทักษะ&quot; ด้านล่าง</div>
      )}
    </div>
  );
}
