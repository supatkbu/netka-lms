"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { api, CompetencySkill, Course, DEPARTMENTS, Department } from "@/lib/api";
import { Pill } from "@/components/ui/Pill";
import { courseLabel } from "@/lib/course-name";

const REMINDER_OPTIONS = ["7", "1"];
const STATUS_LEGEND = [
  { label: "ยังไม่เริ่ม", tone: "neutral" as const },
  { label: "กำลังเรียน", tone: "amber" as const },
  { label: "ผ่านแล้ว", tone: "teal" as const },
  { label: "เกินกำหนด", tone: "red" as const },
];

function toggleInArray<T>(arr: T[], value: T): T[] {
  return arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value];
}

// Trimmed to the fields DepartmentService.getRuleCourseTargets() and
// NotificationsService's reminder logic actually consume (verified against
// the backend, not just the old form) — see mandatory-learning-rule.entity.ts
// for what got cut and why (positions/learningPaths/employeeTypes had no
// user-attribute table to match against; minPassScore/requireSequential/
// requireQuizBeforeFinish/requireBeforeSystemAccess/recertifyMonths and the
// four policyXxx flags had no consumer anywhere in the backend at all).
export function MandatoryRuleStep({ existingCourses }: { existingCourses: Course[] }) {
  const [skills, setSkills] = useState<CompetencySkill[]>([]);
  useEffect(() => {
    api.competency.list().then(setSkills);
  }, []);

  // Section 1 — กำหนดกลุ่มเป้าหมาย
  const [name, setName] = useState("");
  const [departments, setDepartments] = useState<string[]>([]);

  // Section 2 — เลือกรายวิชาที่บังคับเรียน
  const [courseIds, setCourseIds] = useState<string[]>([]);
  const [courseToAdd, setCourseToAdd] = useState("");
  const remainingCourses = existingCourses.filter((c) => !courseIds.includes(c.courseId));
  const addCourse = () => {
    if (!courseToAdd) return;
    setCourseIds((ids) => [...ids, courseToAdd]);
    setCourseToAdd("");
  };
  // A course's "primary" skill category, for the small badge next to it —
  // just the category of its first tagged skill (courses can have several;
  // this is a display convenience, not a real 1:1 mapping).
  const primaryCategory = (course: Course): string | undefined => {
    const firstTag = course.skillTags?.[0];
    if (!firstTag) return undefined;
    return skills.find((s) => s.name === firstTag)?.competencyName;
  };

  // Section 3 — เงื่อนไขการเรียน
  const [deadlineDays, setDeadlineDays] = useState(30);

  // Section 4 — การแจ้งเตือนและการติดตาม (real — NotificationsService reads both)
  const [reminderDaysBefore, setReminderDaysBefore] = useState<string[]>(["7", "1"]);
  const [notifyManagerOnOverdue, setNotifyManagerOnOverdue] = useState(true);

  const [saving, setSaving] = useState(false);
  const [saveResult, setSaveResult] = useState<string | null>(null);

  const save = async (isDraft: boolean) => {
    if (!name.trim() || courseIds.length === 0) return;
    setSaving(true);
    setSaveResult(null);
    try {
      await api.admin.createMandatoryRule({
        name,
        departments: departments.length ? departments : undefined,
        courseIds,
        deadlineDays,
        reminderDaysBefore,
        notifyManagerOnOverdue,
        isDraft,
      });
      setSaveResult(isDraft ? "บันทึกร่างแล้ว" : "บันทึกกฎบังคับเรียนสำเร็จ — มีผลกับพนักงานที่ตรงเงื่อนไขแผนกทันที");
    } catch (err: any) {
      setSaveResult(`บันทึกไม่สำเร็จ: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const selectedCourses = courseIds.map((id) => existingCourses.find((c) => c.courseId === id)).filter(Boolean) as Course[];

  return (
    <div className="flex flex-col gap-5">
      <p className="text-[12px] text-muted">
        ใช้สำหรับกำหนดว่าพนักงานแผนกใด ต้องเรียนรายวิชาอะไรบ้าง และต้องเรียนภายในเงื่อนไขที่บริษัทกำหนด
      </p>

      {/* Rule name — required to save, so it comes first rather than being
          buried after several sections where it's easy to fill everything
          else and never notice why the save button stays disabled. */}
      <div>
        <label className="text-xs font-semibold text-ink block mb-1">ชื่อกฎ *</label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="เช่น Mandatory Onboarding – Sales & Support"
          className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
        />
      </div>

      {/* Section 1 */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <div className="text-[12.5px] font-bold text-ink">1. กำหนดกลุ่มเป้าหมาย</div>
          <button onClick={() => setDepartments([])} className="text-[11px] text-muted underline">
            ล้างทั้งหมด
          </button>
        </div>
        <div>
          <label className="text-[10.5px] text-muted block mb-1">แผนก</label>
          <div className="flex gap-1.5 flex-wrap">
            {DEPARTMENTS.map((d) => (
              <button key={d} onClick={() => setDepartments((cur) => toggleInArray(cur, d))}>
                <Pill tone={departments.includes(d) ? "teal" : "neutral"}>{d}</Pill>
              </button>
            ))}
          </div>
        </div>
        <div className="text-[10.5px] text-muted mt-2">ไม่เลือกแผนกใด = มีผลกับทุกแผนก</div>
      </div>

      {/* Section 2 */}
      <div>
        <div className="text-[12.5px] font-bold text-ink mb-2">2. เลือกรายวิชาที่บังคับเรียน</div>
        {selectedCourses.length === 0 ? (
          <div className="text-[12px] text-muted">ยังไม่ได้เลือกรายวิชา</div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {selectedCourses.map((c) => (
              <div key={c.courseId} className="flex items-center justify-between rounded-lg border border-gray-200 px-3 py-2">
                <div>
                  <div className="text-[12.5px] font-semibold text-ink">
                    {courseLabel(c)}
                  </div>
                  {primaryCategory(c) && <div className="text-[10.5px] text-muted">หมวดทักษะ: {primaryCategory(c)}</div>}
                </div>
                <button onClick={() => setCourseIds((ids) => ids.filter((id) => id !== c.courseId))} aria-label={`นำรายวิชา ${c.code} ออก`}>
                  <X size={14} className="text-red" />
                </button>
              </div>
            ))}
          </div>
        )}
        {remainingCourses.length === 0 && existingCourses.length === 0 ? (
          <div className="text-[11px] text-amber mt-2">
            ยังไม่มีรายวิชาในระบบให้เลือก — ไปสร้างรายวิชาที่ขั้นตอน &quot;สร้างรายวิชาใหม่&quot; ก่อน
          </div>
        ) : (
          <div className="flex gap-2 mt-2">
            <select
              value={courseToAdd}
              onChange={(e) => setCourseToAdd(e.target.value)}
              disabled={remainingCourses.length === 0}
              className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px] flex-1 disabled:opacity-50"
            >
              <option value="">
                {remainingCourses.length === 0 ? "— เลือกครบทุกรายวิชาแล้ว —" : "— เลือกรายวิชา —"}
              </option>
              {remainingCourses.map((c) => (
                <option key={c.courseId} value={c.courseId}>
                  {courseLabel(c)}
                </option>
              ))}
            </select>
            <button
              onClick={addCourse}
              disabled={!courseToAdd}
              className="rounded-lg px-3 py-1.5 bg-tealbg text-teal text-xs font-semibold disabled:opacity-50"
            >
              + เพิ่มรายวิชา
            </button>
          </div>
        )}
      </div>

      {/* Section 3 */}
      <div>
        <div className="text-[12.5px] font-bold text-ink mb-2">3. เงื่อนไขการเรียน</div>
        <div className="flex items-center justify-between rounded-lg border border-gray-200 px-3 py-2 max-w-xs">
          <span className="text-[12px] text-ink">ต้องเรียนภายใน</span>
          <div className="flex items-center gap-1">
            <input
              type="number"
              min={1}
              value={deadlineDays}
              onChange={(e) => setDeadlineDays(Number(e.target.value))}
              className="w-14 rounded border border-gray-200 px-1.5 py-1 text-[12px] text-right"
            />
            <span className="text-[11px] text-muted">วัน</span>
          </div>
        </div>
      </div>

      {/* Section 4 */}
      <div>
        <div className="text-[12.5px] font-bold text-ink mb-2">4. การแจ้งเตือนและการติดตาม</div>
        <div className="flex flex-col gap-2">
          <div>
            <span className="text-[11px] text-muted mr-2">แจ้งเตือนก่อนครบกำหนด:</span>
            {REMINDER_OPTIONS.map((d) => (
              <button key={d} onClick={() => setReminderDaysBefore((cur) => toggleInArray(cur, d))} className="mr-1.5">
                <Pill tone={reminderDaysBefore.includes(d) ? "teal" : "neutral"}>{d} วัน</Pill>
              </button>
            ))}
          </div>
          <ToggleRow label="หากเกินกำหนดให้แจ้งหัวหน้างานอัตโนมัติ" value={notifyManagerOnOverdue} onChange={setNotifyManagerOnOverdue} />
          <div>
            <span className="text-[11px] text-muted mr-2">แสดงสถานะ:</span>
            {STATUS_LEGEND.map((s) => (
              <span key={s.label} className="mr-1.5 inline-block">
                <Pill tone={s.tone}>{s.label}</Pill>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Section 5 */}
      <div className="rounded-xl border border-gray-200 p-4">
        <div className="text-[12.5px] font-bold text-ink mb-2">5. ตัวอย่างกฎที่กำลังสร้าง</div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12px]">
          <div>
            <span className="text-muted">กลุ่มเป้าหมาย: </span>
            {departments.join(", ") || "ทุกแผนก"}
          </div>
          <div>
            <span className="text-muted">รายวิชาบังคับ: </span>
            {selectedCourses.map((c) => c.code).join(", ") || "—"}
          </div>
          <div>
            <span className="text-muted">กำหนดเสร็จภายใน: </span>
            {deadlineDays} วัน
          </div>
          <div>
            <span className="text-muted">การแจ้งเตือน: </span>
            {notifyManagerOnOverdue ? "แจ้งหัวหน้างานเมื่อเกินกำหนด" : "ไม่แจ้งหัวหน้างาน"}
          </div>
        </div>
      </div>

      {saveResult && <div className="text-[12px] text-muted">{saveResult}</div>}

      {/* Explains exactly why the buttons below are disabled — without
          this, an empty name (easy to miss, even at the top now) or zero
          selected courses just looks like a broken button. */}
      {(!name.trim() || courseIds.length === 0) && (
        <div className="text-[11.5px] text-amber bg-amberbg rounded-lg px-3 py-2">
          ก่อนบันทึกต้อง: {!name.trim() && "กรอกชื่อกฎ"}
          {!name.trim() && courseIds.length === 0 && " และ "}
          {courseIds.length === 0 && "เลือกอย่างน้อย 1 รายวิชา (ส่วนที่ 2)"}
        </div>
      )}

      <div className="flex justify-end gap-2">
        <button
          onClick={() => save(true)}
          disabled={saving || !name.trim() || courseIds.length === 0}
          className="rounded-lg px-4 py-2 border border-gray-200 text-ink text-[12.5px] font-bold disabled:opacity-50"
        >
          บันทึกร่าง
        </button>
        <button
          onClick={() => save(false)}
          disabled={saving || !name.trim() || courseIds.length === 0}
          className="rounded-lg px-4 py-2 bg-teal text-white text-[12.5px] font-bold disabled:opacity-50"
        >
          {saving ? "กำลังบันทึก..." : "บันทึกและไปขั้นตอนถัดไป"}
        </button>
      </div>
    </div>
  );
}

function ToggleRow({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-gray-200 px-3 py-2">
      <span className="text-[12px] text-ink">{label}</span>
      <button
        onClick={() => onChange(!value)}
        className="rounded-full transition-colors"
        style={{ width: 34, height: 19, background: value ? "rgb(var(--c-ok))" : "rgb(var(--c-gray-300))", position: "relative" }}
      >
        <span
          className="block rounded-full bg-white transition-transform"
          style={{ width: 15, height: 15, position: "absolute", top: 2, left: value ? 17 : 2 }}
        />
      </button>
    </div>
  );
}
