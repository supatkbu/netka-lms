"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { api, Course, PracticalAssessment, PracticalRubricItem } from "@/lib/api";
import { Pill } from "@/components/ui/Pill";
import { CompetencyTagStep } from "@/components/admin/CompetencyTagStep";
import { courseLabel } from "@/lib/course-name";

function emptyForm() {
  return {
    title: "",
    instructions: "",
    deliverables: "",
    expectedResult: "",
    passCriteria: "",
    maxScore: 100,
    rubric: [] as PracticalRubricItem[],
    isRequired: true,
    sortOrder: 0,
    skillTags: [] as string[],
  };
}

type FormState = ReturnType<typeof emptyForm>;

function toForm(a: PracticalAssessment): FormState {
  return {
    title: a.title,
    instructions: a.instructions,
    deliverables: a.deliverables,
    expectedResult: a.expectedResult ?? "",
    passCriteria: a.passCriteria ?? "",
    maxScore: a.maxScore,
    rubric: a.rubric ?? [],
    isRequired: a.isRequired,
    sortOrder: a.sortOrder,
    skillTags: a.skillTags ?? [],
  };
}

// Workflow 19 (Lab/Assignment): สร้างกิจกรรม → กำหนดคำสั่ง/Expected Result →
// กำหนดคะแนน+Rubric → Publish. Mirrors QuizBuilderStep's course-context +
// list-then-edit shape, but a course can have several practical assessments
// (unlike the one quiz per course), so this is list-and-edit rather than a
// single always-loaded form.
export function PracticalBuilderStep({
  existingCourses,
  preselectedCourseId,
}: {
  existingCourses: Course[];
  preselectedCourseId?: string;
}) {
  const [courseId, setCourseId] = useState(preselectedCourseId ?? "");
  useEffect(() => {
    if (preselectedCourseId) setCourseId(preselectedCourseId);
  }, [preselectedCourseId]);

  const [assessments, setAssessments] = useState<PracticalAssessment[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | "new" | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const loadAssessments = () => {
    if (!courseId) {
      setAssessments([]);
      return;
    }
    setLoading(true);
    api.practical
      .listForCourse(courseId)
      .then(setAssessments)
      .finally(() => setLoading(false));
  };
  useEffect(loadAssessments, [courseId]);

  const selectNew = () => {
    setSelectedId("new");
    setForm(emptyForm());
    setResult(null);
  };
  const selectExisting = (a: PracticalAssessment) => {
    setSelectedId(a.assessmentId);
    setForm(toForm(a));
    setResult(null);
  };

  const rubricTotal = form.rubric.reduce((sum, r) => sum + (r.maxPoints || 0), 0);
  const rubricMismatch = form.rubric.length > 0 && rubricTotal !== form.maxScore;

  const updateRubricRow = (i: number, patch: Partial<PracticalRubricItem>) => {
    setForm((f) => ({ ...f, rubric: f.rubric.map((r, idx) => (idx === i ? { ...r, ...patch } : r)) }));
  };

  const handleSave = async () => {
    if (!courseId || !form.title.trim() || !form.instructions.trim() || !form.deliverables.trim()) return;
    if (rubricMismatch) return;
    setSaving(true);
    setResult(null);
    try {
      const payload = {
        title: form.title,
        instructions: form.instructions,
        deliverables: form.deliverables,
        expectedResult: form.expectedResult || undefined,
        passCriteria: form.passCriteria || undefined,
        maxScore: form.maxScore,
        rubric: form.rubric.length ? form.rubric : undefined,
        isRequired: form.isRequired,
        sortOrder: form.sortOrder,
        skillTags: form.skillTags.length ? form.skillTags : undefined,
      };
      if (selectedId === "new") {
        const created = await api.practical.createAssessment({ courseId, ...payload });
        setSelectedId(created.assessmentId);
        setResult("สร้างกิจกรรมสำเร็จ (ยังเป็น Draft — กด Publish เมื่อพร้อม)");
      } else if (selectedId) {
        await api.practical.updateAssessment(selectedId, payload);
        setResult("บันทึกการแก้ไขสำเร็จ");
      }
      loadAssessments();
    } catch (err: any) {
      setResult(`บันทึกไม่สำเร็จ: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const togglePublish = async (a: PracticalAssessment) => {
    try {
      if (a.isPublished) await api.practical.unpublish(a.assessmentId);
      else await api.practical.publish(a.assessmentId);
      loadAssessments();
    } catch (err: any) {
      setResult(`เปลี่ยนสถานะเผยแพร่ไม่สำเร็จ: ${err.message}`);
    }
  };

  const handleDelete = async (a: PracticalAssessment) => {
    if (!confirm(`ลบกิจกรรม "${a.title}"?`)) return;
    await api.practical.deleteAssessment(a.assessmentId);
    if (selectedId === a.assessmentId) setSelectedId(null);
    loadAssessments();
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <div className="text-[12.5px] font-bold text-ink mb-2">1. เลือกรายวิชา</div>
        <select
          value={courseId}
          onChange={(e) => {
            setCourseId(e.target.value);
            setSelectedId(null);
          }}
          className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full max-w-sm"
        >
          <option value="">— เลือกรายวิชา —</option>
          {existingCourses.map((c) => (
            <option key={c.courseId} value={c.courseId}>
              {courseLabel(c)}
            </option>
          ))}
        </select>
        {!courseId && <div className="text-[11px] text-muted mt-2">เลือกรายวิชาก่อนจึงจะจัดการ Lab/Assignment ได้</div>}
      </div>

      {courseId && (
        <div className="grid grid-cols-3 gap-5">
          <div className="col-span-1">
            <div className="text-[12.5px] font-bold text-ink mb-2">2. กิจกรรมของรายวิชานี้</div>
            {loading && <div className="text-[11px] text-muted">กำลังโหลด...</div>}
            <div className="flex flex-col gap-2">
              {assessments.map((a) => (
                <button
                  key={a.assessmentId}
                  onClick={() => selectExisting(a)}
                  className="rounded-lg border p-2.5 text-left"
                  style={{ borderColor: selectedId === a.assessmentId ? "rgb(var(--c-amber))" : "rgb(var(--c-line))", background: selectedId === a.assessmentId ? "rgb(var(--c-amberbg))" : "rgb(var(--c-card))" }}
                >
                  <div className="text-[12.5px] font-semibold text-ink">{a.title || "(ไม่มีชื่อ)"}</div>
                  <div className="flex gap-1.5 mt-1">
                    <Pill tone={a.isPublished ? "teal" : "neutral"}>{a.isPublished ? "Published" : "Draft"}</Pill>
                    {a.isRequired && <Pill tone="amber">บังคับ</Pill>}
                    <span className="text-[10px] text-muted self-center">เต็ม {a.maxScore}</span>
                  </div>
                </button>
              ))}
              <button
                onClick={selectNew}
                className="rounded-lg border border-dashed border-gray-300 p-2.5 text-[12.5px] font-semibold text-teal flex items-center justify-center gap-1"
              >
                <Plus size={14} /> เพิ่มกิจกรรมใหม่
              </button>
            </div>
          </div>

          <div className="col-span-2">
            {selectedId === null && <div className="text-[12px] text-muted">เลือกกิจกรรมทางซ้าย หรือเพิ่มกิจกรรมใหม่</div>}
            {selectedId !== null && (
              <div className="flex flex-col gap-3">
                <div className="text-[12.5px] font-bold text-ink">3. รายละเอียดกิจกรรม</div>

                <label className="text-[10.5px] text-muted">ชื่อกิจกรรม *</label>
                <input
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="เช่น ติดตั้ง NLG ด้วย Docker Compose"
                  className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                />

                <label className="text-[10.5px] text-muted">คำสั่ง / ขั้นตอนที่ต้องทำ *</label>
                <textarea
                  value={form.instructions}
                  onChange={(e) => setForm((f) => ({ ...f, instructions: e.target.value }))}
                  rows={3}
                  className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                />

                <label className="text-[10.5px] text-muted">Expected Result (ผลลัพธ์ที่คาดหวัง)</label>
                <textarea
                  value={form.expectedResult}
                  onChange={(e) => setForm((f) => ({ ...f, expectedResult: e.target.value }))}
                  rows={2}
                  placeholder="ทำสำเร็จแล้วควรได้ผลลัพธ์แบบไหน"
                  className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                />

                <label className="text-[10.5px] text-muted">สิ่งที่ต้องส่ง (Deliverables) *</label>
                <textarea
                  value={form.deliverables}
                  onChange={(e) => setForm((f) => ({ ...f, deliverables: e.target.value }))}
                  rows={2}
                  placeholder="เช่น screenshot หน้า dashboard + ลิงก์ repo"
                  className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                />

                <label className="text-[10.5px] text-muted">เกณฑ์ผ่าน (Pass Criteria)</label>
                <textarea
                  value={form.passCriteria}
                  onChange={(e) => setForm((f) => ({ ...f, passCriteria: e.target.value }))}
                  rows={2}
                  className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                />

                <div className="mt-1">
                  <CompetencyTagStep
                    selectedTags={form.skillTags}
                    onChange={(tags) => setForm((f) => ({ ...f, skillTags: tags }))}
                  />
                  <div className="text-[10.5px] text-muted mt-1">
                    ผูกกิจกรรมนี้กับทักษะ — คะแนนที่ตรวจแล้วจะถูกนำไปคำนวณช่องว่างทักษะของผู้เรียนด้วย
                  </div>
                </div>

                <div className="flex gap-3 items-end mt-1">
                  <div>
                    <label className="text-[10.5px] text-muted block mb-1">คะแนนเต็ม</label>
                    <input
                      type="number"
                      min={1}
                      value={form.maxScore}
                      onChange={(e) => setForm((f) => ({ ...f, maxScore: Number(e.target.value) }))}
                      className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                      style={{ width: 100 }}
                    />
                  </div>
                  <div>
                    <label className="text-[10.5px] text-muted block mb-1">ลำดับแสดงผล</label>
                    <input
                      type="number"
                      value={form.sortOrder}
                      onChange={(e) => setForm((f) => ({ ...f, sortOrder: Number(e.target.value) }))}
                      className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                      style={{ width: 100 }}
                    />
                  </div>
                  <button onClick={() => setForm((f) => ({ ...f, isRequired: !f.isRequired }))}>
                    <Pill tone={form.isRequired ? "amber" : "neutral"}>
                      {form.isRequired ? "บังคับ (gate certificate)" : "ไม่บังคับ (extra)"}
                    </Pill>
                  </button>
                </div>

                <div className="mt-2">
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-[12.5px] font-bold text-ink">4. Rubric (ไม่บังคับ)</div>
                    <div className="text-[10.5px]" style={{ color: rubricMismatch ? "rgb(var(--c-red))" : "rgb(var(--c-muted))" }}>
                      รวม {rubricTotal} / {form.maxScore}
                    </div>
                  </div>
                  <div className="flex flex-col gap-2">
                    {form.rubric.map((r, i) => (
                      <div key={i} className="flex gap-2 items-center">
                        <input
                          value={r.criterion}
                          onChange={(e) => updateRubricRow(i, { criterion: e.target.value })}
                          placeholder="หัวข้อที่ให้คะแนน"
                          className="flex-1 rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px]"
                        />
                        <input
                          type="number"
                          min={0}
                          value={r.maxPoints}
                          onChange={(e) => updateRubricRow(i, { maxPoints: Number(e.target.value) })}
                          className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px]"
                          style={{ width: 90 }}
                        />
                        <button onClick={() => setForm((f) => ({ ...f, rubric: f.rubric.filter((_, idx) => idx !== i) }))} aria-label="ลบเกณฑ์การให้คะแนนนี้">
                          <Trash2 size={14} className="text-red" />
                        </button>
                      </div>
                    ))}
                    <button
                      onClick={() => setForm((f) => ({ ...f, rubric: [...f.rubric, { criterion: "", maxPoints: 0 }] }))}
                      className="rounded-lg px-3 py-1.5 bg-tealbg text-teal text-xs font-semibold self-start"
                    >
                      + เพิ่มหัวข้อ Rubric
                    </button>
                    {rubricMismatch && (
                      <div className="text-[10.5px] text-red">ผลรวมคะแนน rubric ต้องเท่ากับคะแนนเต็มก่อนบันทึก</div>
                    )}
                  </div>
                </div>

                {result && <div className="text-[12px] text-muted mt-1">{result}</div>}

                <div className="flex justify-between items-center mt-2 pt-3 border-t border-gray-100">
                  <div className="flex gap-2">
                    {selectedId !== "new" && (
                      <>
                        {(() => {
                          const current = assessments.find((a) => a.assessmentId === selectedId);
                          if (!current) return null;
                          return (
                            <>
                              <button
                                onClick={() => togglePublish(current)}
                                className="rounded-lg px-3 py-2 text-[12.5px] font-bold"
                                style={{ background: current.isPublished ? "rgb(var(--c-redbg))" : "rgb(var(--c-okbg))", color: current.isPublished ? "rgb(var(--c-red))" : "rgb(var(--c-ok))" }}
                              >
                                {current.isPublished ? "ถอนการเผยแพร่" : "เผยแพร่กิจกรรม (Publish)"}
                              </button>
                              <button onClick={() => handleDelete(current)} className="rounded-lg px-3 py-2 bg-redbg text-red text-[12.5px] font-bold">
                                ลบ
                              </button>
                            </>
                          );
                        })()}
                      </>
                    )}
                  </div>
                  <button
                    onClick={handleSave}
                    disabled={saving || !form.title.trim() || !form.instructions.trim() || !form.deliverables.trim() || rubricMismatch}
                    className="rounded-lg px-4 py-2 bg-teal text-white text-[12.5px] font-bold disabled:opacity-50"
                  >
                    {saving ? "กำลังบันทึก..." : "บันทึกกิจกรรม"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
