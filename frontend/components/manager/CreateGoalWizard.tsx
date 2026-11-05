"use client";

import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { Course, DevelopmentPlanGoalType } from "@/lib/api";
import { safeDisplayName } from "@/lib/displayName";
import { courseLabel } from "@/lib/course-name";
import { ThaiDateInput } from "@/components/ui/ThaiDateInput";

const GOAL_TYPE_META: Record<DevelopmentPlanGoalType, { label: string; description: string }> = {
  COURSE_COMPLETION: { label: "เรียนให้จบรายวิชา", description: "ผูกกับรายวิชาหนึ่งวิชา ระบบช่วยร่างข้อความเป้าหมายให้" },
  CERTIFICATION_PREP: { label: "เตรียมสอบใบรับรอง", description: "เตรียมความพร้อมสำหรับใบรับรอง/ใบประกาศ" },
  SKILL_DEVELOPMENT: { label: "พัฒนาทักษะ", description: "พัฒนาทักษะด้านใดด้านหนึ่งโดยเฉพาะ" },
  CUSTOM: { label: "กำหนดเอง", description: "พิมพ์เป้าหมายอิสระ ไม่ผูกรูปแบบตายตัว" },
};

function courseTemplateTitle(course: Course | undefined): string {
  if (!course) return "";
  return `เรียนและสอบผ่าน ${course.title} ภายในกำหนด`;
}

export interface CreateGoalWizardResult {
  userId: string;
  title: string;
  goalType: DevelopmentPlanGoalType;
  relatedCourseId?: string;
  deadline?: string;
  mentorId: string;
  mentorDisplayName?: string;
}

// 3-step modal for creating a development-plan goal — replaces the old
// single-row inline form. Split into steps because the form grew a real
// branch (goalType changes what step 2 asks for) that made one long row of
// fields hard to scan; no dialog/wizard lib in this project's dependencies
// (see Combobox.tsx, NavItem's mobile drawer in AppShell.tsx), so this is a
// plain fixed-overlay panel + useState step counter, same "no new package
// for one UI pattern" convention as the rest of the app.
export function CreateGoalWizard({
  open,
  onClose,
  members,
  coursesFor,
  managerId,
  managerDisplayName,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  members: { userId: string; userDisplayName?: string }[];
  coursesFor: (userId: string) => Course[];
  managerId: string;
  managerDisplayName?: string;
  onSubmit: (data: CreateGoalWizardResult) => Promise<void>;
}) {
  const [step, setStep] = useState(1);
  const [targetId, setTargetId] = useState("");
  const [goalType, setGoalType] = useState<DevelopmentPlanGoalType | "">("");
  const [title, setTitle] = useState("");
  const [titleTouched, setTitleTouched] = useState(false);
  const [relatedCourseId, setRelatedCourseId] = useState("");
  const [deadline, setDeadline] = useState("");
  const [mentorId, setMentorId] = useState(managerId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset to a clean step 1 every time the wizard opens, rather than
  // resuming whatever was left over from the previous goal created.
  useEffect(() => {
    if (!open) return;
    setStep(1);
    setTargetId("");
    setGoalType("");
    setTitle("");
    setTitleTouched(false);
    setRelatedCourseId("");
    setDeadline("");
    setMentorId(managerId);
    setError(null);
  }, [open, managerId]);

  const availableCourses = useMemo(() => (targetId ? coursesFor(targetId) : []), [targetId, coursesFor]);
  const selectedCourse = availableCourses.find((c) => c.courseId === relatedCourseId);

  // Auto-fill the title from the template whenever the linked course
  // changes — but only while the manager hasn't hand-edited it, so typing
  // a tweak doesn't get silently overwritten by the next course pick.
  useEffect(() => {
    if (goalType === "COURSE_COMPLETION" && !titleTouched) {
      setTitle(courseTemplateTitle(selectedCourse));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goalType, relatedCourseId]);

  if (!open) return null;

  const target = members.find((m) => m.userId === targetId);
  const mentorOptions = [{ userId: managerId, userDisplayName: managerDisplayName ?? "ตัวฉันเอง" }, ...members.filter((m) => m.userId !== managerId)];

  const canGoStep2 = !!targetId && !!goalType;
  const canGoStep3 = canGoStep2 && title.trim().length > 0;

  const close = () => {
    if (saving) return;
    onClose();
  };

  const submit = async () => {
    if (!canGoStep3 || !goalType) return;
    setSaving(true);
    setError(null);
    try {
      const mentor = mentorOptions.find((m) => m.userId === mentorId);
      await onSubmit({
        userId: targetId,
        title: title.trim(),
        goalType,
        relatedCourseId: relatedCourseId || undefined,
        deadline: deadline || undefined,
        mentorId,
        mentorDisplayName: mentor?.userDisplayName,
      });
      onClose();
    } catch (err: any) {
      setError(err.message ?? "บันทึกไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/40" onClick={close} />
      <div className="relative w-full rounded-2xl bg-white shadow-xl flex flex-col max-h-[90vh]" style={{ maxWidth: 520 }}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div>
            <div className="text-[14px] font-bold text-ink">สร้างเป้าหมายใหม่</div>
            <div className="text-[11px] text-muted mt-0.5">ขั้นตอนที่ {step} จาก 3</div>
          </div>
          <button onClick={close} aria-label="ปิด" className="text-muted hover:text-ink">
            <X size={18} />
          </button>
        </div>

        <div className="flex gap-1.5 px-5 pt-3">
          {[1, 2, 3].map((s) => (
            <div key={s} className={`flex-1 h-1 rounded-full ${s <= step ? "bg-ink" : "bg-gray-100"}`} />
          ))}
        </div>

        <div className="px-5 py-4 overflow-y-auto flex-1">
          {step === 1 && (
            <div className="flex flex-col gap-4">
              <div>
                <label className="text-[11px] font-semibold text-ink block mb-1">พนักงาน</label>
                <select
                  value={targetId}
                  onChange={(e) => setTargetId(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
                >
                  <option value="">เลือกพนักงาน...</option>
                  {members.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {safeDisplayName(m.userDisplayName)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-ink block mb-2">ประเภทเป้าหมาย</label>
                <div className="flex flex-col gap-2">
                  {(Object.keys(GOAL_TYPE_META) as DevelopmentPlanGoalType[]).map((t) => (
                    <label
                      key={t}
                      className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 cursor-pointer text-[12.5px] ${
                        goalType === t ? "border-teal bg-tealbg" : "border-gray-200 hover:bg-gray-50"
                      }`}
                    >
                      <input
                        type="radio"
                        name="goalType"
                        className="mt-0.5"
                        checked={goalType === t}
                        onChange={() => {
                          setGoalType(t);
                          setTitleTouched(false);
                          if (t !== "COURSE_COMPLETION") setRelatedCourseId("");
                        }}
                      />
                      <span>
                        <span className="font-semibold text-ink block">{GOAL_TYPE_META[t].label}</span>
                        <span className="text-[11px] text-muted">{GOAL_TYPE_META[t].description}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 2 && goalType && (
            <div className="flex flex-col gap-4">
              {goalType === "COURSE_COMPLETION" ? (
                <div>
                  <label className="text-[11px] font-semibold text-ink block mb-1">รายวิชา</label>
                  <select
                    value={relatedCourseId}
                    onChange={(e) => {
                      setRelatedCourseId(e.target.value);
                      setTitleTouched(false);
                    }}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
                  >
                    <option value="">เลือกรายวิชา...</option>
                    {availableCourses.map((c) => (
                      <option key={c.courseId} value={c.courseId}>
                        {courseLabel(c)}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="text-[11px] font-semibold text-ink block mb-1">รายวิชาที่ต้องเรียนให้ผ่าน (ถ้ามี)</label>
                  <select
                    value={relatedCourseId}
                    onChange={(e) => setRelatedCourseId(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
                  >
                    <option value="">— ไม่ผูกกับรายวิชา —</option>
                    {availableCourses.map((c) => (
                      <option key={c.courseId} value={c.courseId}>
                        {courseLabel(c)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="text-[11px] font-semibold text-ink block mb-1">ข้อความเป้าหมาย</label>
                <textarea
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setTitleTouched(true);
                  }}
                  rows={3}
                  placeholder="เช่น พัฒนาทักษะ Solution Design"
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
                />
                {goalType === "COURSE_COMPLETION" && (
                  <p className="text-[10.5px] text-muted mt-1">ร่างจากรายวิชาที่เลือกให้อัตโนมัติ แก้ไขข้อความเองได้</p>
                )}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="flex flex-col gap-4">
              <div>
                <label className="text-[11px] font-semibold text-ink block mb-1">กำหนดเวลา</label>
                <ThaiDateInput
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-ink block mb-1">ผู้ดูแล (Mentor)</label>
                <select
                  value={mentorId}
                  onChange={(e) => setMentorId(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
                >
                  {mentorOptions.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {safeDisplayName(m.userDisplayName)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="rounded-lg bg-surface p-3 text-[11.5px] text-muted">
                <div>
                  <span className="font-semibold text-ink">{safeDisplayName(target?.userDisplayName)}</span> ·{" "}
                  {goalType && GOAL_TYPE_META[goalType].label}
                </div>
                <div className="mt-1">{title}</div>
              </div>
              {error && <p className="text-[12px] text-red">{error}</p>}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between px-5 py-4 border-t border-gray-100">
          <button
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            disabled={step === 1 || saving}
            className="rounded-lg px-4 py-2 text-[12.5px] font-semibold text-gray-600 disabled:opacity-40"
          >
            ย้อนกลับ
          </button>
          {step < 3 ? (
            <button
              onClick={() => setStep((s) => Math.min(3, s + 1))}
              disabled={(step === 1 && !canGoStep2) || (step === 2 && !canGoStep3)}
              className="rounded-lg px-4 py-2 bg-primary text-primary-fg text-[12.5px] font-semibold disabled:opacity-50"
            >
              ถัดไป
            </button>
          ) : (
            <button
              onClick={submit}
              disabled={saving || !canGoStep3}
              className="rounded-lg px-4 py-2 bg-teal text-white text-[12.5px] font-bold disabled:opacity-50"
            >
              {saving ? "กำลังบันทึก..." : "บันทึก"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
