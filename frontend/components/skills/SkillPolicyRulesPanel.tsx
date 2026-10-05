"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus, X } from "lucide-react";
import { api, CompetencySkill, DepartmentSkillRule, SkillSuggestion, SkillSuggestionSource } from "@/lib/api";
import { LEVEL_MEANING } from "./levels";

const SUGGESTION_SOURCE_LABEL: Record<SkillSuggestionSource, string> = {
  position_target: "เป้าหมายตำแหน่ง",
  mandatory_course: "คอร์สบังคับ",
  team_learning: "ทีมกำลังเรียน",
  team_assessed: "หัวหน้าเคยประเมิน",
};

type RuleForm = {
  passScore: number;
  requiredCovered: number;
  reassessMonths: number;
  managerWeight: number;
  mustHave: string[];
  note: string;
};

// ค่าเริ่มต้นในฟอร์มเท่านั้น (ตรงกับ default ของ department_skill_rules) — ไม่มีผล
// อะไรจนกว่าแอดมินจะกด "บันทึกและอนุมัตินโยบาย" เอง
// passScore เก็บเป็น "ระดับเป้าหมาย × 20" (L3 = 60) บนคอลัมน์ 0–100 เดิม — ฟอร์มให้
// เลือกเป็นระดับ L1–L5 ตามข้อเสนอออกแบบ; managerWeight ไม่ใช้ในการคิดระดับแล้ว
// (ผลประเมินหัวหน้าเป็นระดับสุดท้าย) จึงไม่แสดงในฟอร์ม แต่ส่งค่าเดิมกลับไปไม่ให้หาย
const LEVEL_STEP = 20;
const EMPTY_FORM: RuleForm = { passScore: 60, requiredCovered: 6, reassessMonths: 12, managerWeight: 40, mustHave: [], note: "" };
const levelOf = (passScore: number) => Math.max(1, Math.min(5, Math.floor(passScore / LEVEL_STEP)));

function formatDate(iso?: string) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString("th-TH", { year: "numeric", month: "short", day: "numeric" });
  } catch {
    return iso;
  }
}

// Skill Workspace Phase 3 — นโยบายรวมคะแนนรายแผนก การบันทึก = แอดมินอนุมัตินโยบาย
// ของแผนกนั้น (คะแนนรวมของพนักงานแผนกนั้นเริ่มแสดงทันที); "ถอนการอนุมัติ" = ลบแถว
// นโยบาย กลับเป็นไม่แสดงคะแนน
export function SkillPolicyRulesPanel({
  departments,
  skills,
  nameByUserId,
}: {
  departments: string[];
  skills: CompetencySkill[];
  nameByUserId: Record<string, string>;
}) {
  const [rules, setRules] = useState<DepartmentSkillRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState<RuleForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [mustHavePick, setMustHavePick] = useState("");
  // ทักษะที่เกี่ยวกับแผนก/ทีมนี้จริง (GET .../suggested-skills) — โหลดใหม่ทุกครั้ง
  // ที่เปิดฟอร์มของแผนก
  const [suggestions, setSuggestions] = useState<SkillSuggestion[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);

  const load = () => {
    setLoading(true);
    return api.skillWorkspace
      .listRules()
      .then(setRules)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const ruleByDept = useMemo(() => new Map(rules.map((r) => [r.department, r])), [rules]);
  const allDepartments = useMemo(
    () => [...new Set([...departments, ...rules.map((r) => r.department)])].sort((a, b) => a.localeCompare(b)),
    [departments, rules]
  );

  const startEdit = (department: string) => {
    const rule = ruleByDept.get(department);
    setForm(
      rule
        ? {
            passScore: rule.passScore,
            requiredCovered: rule.requiredCovered,
            reassessMonths: rule.reassessMonths,
            managerWeight: rule.managerWeight,
            mustHave: rule.mustHave ?? [],
            note: rule.note ?? "",
          }
        : EMPTY_FORM
    );
    setMustHavePick("");
    setError(null);
    setEditing(department);
    setSuggestions([]);
    setLoadingSuggestions(true);
    api.skillWorkspace
      .suggestedSkills(department)
      .then(setSuggestions)
      .catch(() => setSuggestions([]))
      .finally(() => setLoadingSuggestions(false));
  };

  const addMustHave = (...names: string[]) =>
    setForm((f) => ({ ...f, mustHave: [...f.mustHave, ...names.filter((n) => n && !f.mustHave.includes(n))] }));

  const save = async () => {
    if (!editing) return;
    if (!window.confirm(`ยืนยันอนุมัตินโยบายรวมคะแนนของแผนก ${editing}?\nคะแนนทักษะของพนักงานแผนกนี้จะเริ่มแสดงตามนโยบายนี้ทันที`)) return;
    setSaving(true);
    setError(null);
    try {
      await api.skillWorkspace.upsertRule(editing, { ...form, note: form.note || undefined });
      await load();
      setEditing(null);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const revoke = async (department: string) => {
    if (!window.confirm(`ถอนการอนุมัตินโยบายของแผนก ${department}?\nคะแนนทักษะของแผนกนี้จะหยุดแสดง (หลักฐานดิบไม่ถูกลบ)`)) return;
    setError(null);
    try {
      await api.skillWorkspace.deleteRule(department);
      await load();
      if (editing === department) setEditing(null);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const suggestedNames = new Set(suggestions.map((s) => s.skillName));
  const pendingSuggestions = suggestions.filter((s) => !form.mustHave.includes(s.skillName));

  const numberField = (key: keyof RuleForm, label: string, min: number, max: number, hint: string) => (
    <label className="flex flex-col gap-1 text-[11.5px]">
      <span className="font-semibold text-ink">{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        value={form[key] as number}
        onChange={(e) => setForm({ ...form, [key]: Math.min(max, Math.max(min, Number(e.target.value) || 0)) })}
        className="rounded-lg border border-gray-200 px-2.5 py-1.5"
      />
      <span className="text-[10.5px] text-muted">{hint}</span>
    </label>
  );

  return (
    <div className="sw-card">
      <div className="text-[14px] font-bold text-ink mb-1">นโยบายรวมคะแนนรายแผนก</div>
      <p className="text-[11.5px] text-muted mb-3">
        คะแนนทักษะของพนักงานจะแสดงเฉพาะแผนกที่แอดมินบันทึกนโยบายไว้แล้ว การบันทึกถือเป็นการอนุมัตินโยบายของแผนกนั้น
      </p>
      {error && <div className="text-[12px] text-red bg-redbg rounded-lg px-3 py-2 mb-3">{error}</div>}
      {loading ? (
        <div className="text-[12px] text-muted">กำลังโหลดนโยบาย...</div>
      ) : (
        <div className="flex flex-col gap-2">
          {allDepartments.map((dept) => {
            const rule = ruleByDept.get(dept);
            return (
              <div key={dept} className="rounded-lg border border-gray-200 p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[12.5px] font-semibold text-ink">{dept}</span>
                    {rule ? (
                      <span className="ml-2 rounded-full bg-green-100 px-2 py-0.5 text-[10.5px] font-bold text-green-800">อนุมัติแล้ว</span>
                    ) : (
                      <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-[10.5px] text-gray-600">ยังไม่มีนโยบาย</span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => startEdit(dept)} className="rounded-lg border border-gray-200 px-2.5 py-1 text-[11px] font-semibold">
                      {rule ? "แก้ไข" : "ตั้งนโยบาย"}
                    </button>
                    {rule && (
                      <button onClick={() => revoke(dept)} className="rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red">
                        ถอนการอนุมัติ
                      </button>
                    )}
                  </div>
                </div>
                {rule && (
                  <div className="text-[11px] text-muted mt-1">
                    เป้าหมายทักษะแผนก L{levelOf(rule.passScore)} · ต้องถึงเป้า {rule.requiredCovered} ทักษะ · รอบประเมิน {rule.reassessMonths} เดือน
                    {rule.mustHave?.length ? ` · บังคับ ${rule.mustHave.length} ทักษะ` : ""}
                    {rule.updatedAt && ` · อนุมัติโดย ${nameByUserId[rule.updatedBy ?? ""] ?? rule.updatedBy ?? "—"} ${formatDate(rule.updatedAt)}`}
                  </div>
                )}

                {editing === dept && (
                  <div className="rounded-xl bg-[#F5F6F8] p-3 mt-2.5 flex flex-col gap-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="flex flex-col gap-1 text-[11.5px]">
                        <span className="font-semibold text-ink">ระดับเป้าหมายของทักษะแผนก</span>
                        <select
                          id={`rule-level-${dept}`}
                          value={levelOf(form.passScore)}
                          onChange={(e) => setForm({ ...form, passScore: Number(e.target.value) * LEVEL_STEP })}
                          className="rounded-lg border border-gray-200 px-2.5 py-1.5"
                        >
                          {[1, 2, 3, 4, 5].map((l) => (
                            <option key={l} value={l}>
                              L{l} — {LEVEL_MEANING[l]}
                            </option>
                          ))}
                        </select>
                        <span className="text-[10.5px] text-muted">Core ทุกคนเป้า L2 · L4 ขึ้นไปต้องมีหัวหน้ายืนยัน</span>
                      </label>
                      {numberField("requiredCovered", "จำนวนทักษะแผนกที่ต้องถึงเป้า", 0, 100, "ปกติเท่ากับจำนวนทักษะบังคับ")}
                      {numberField("reassessMonths", "รอบประเมิน (เดือน)", 1, 120, "หลักฐานเก่ากว่านี้ขึ้นป้าย ต้องประเมินใหม่")}
                    </div>
                    <div className="flex flex-col gap-1 text-[11.5px]">
                      <span className="font-semibold text-ink">ทักษะบังคับ (ต้องผ่านทุกข้อ)</span>
                      <div className="flex flex-wrap gap-1.5">
                        {form.mustHave.map((name) => (
                          <span key={name} className="inline-flex items-center gap-1 rounded-full bg-white border border-gray-200 px-2 py-0.5 text-[11px]">
                            {name}
                            <button
                              onClick={() => setForm({ ...form, mustHave: form.mustHave.filter((n) => n !== name) })}
                              aria-label={`ลบ ${name}`}
                            >
                              <X size={11} />
                            </button>
                          </span>
                        ))}
                        {form.mustHave.length === 0 && <span className="text-[10.5px] text-muted">ไม่มี</span>}
                      </div>
                      <div className="rounded-lg border border-gray-200 bg-white p-2 mt-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                          <span className="text-[11px] font-semibold text-ink">แนะนำจากแผนก/ทีม {dept}</span>
                          {pendingSuggestions.length > 0 && (
                            <button
                              onClick={() => addMustHave(...pendingSuggestions.map((s) => s.skillName))}
                              className="text-[10.5px] font-semibold text-teal"
                            >
                              เพิ่มทั้งหมด ({pendingSuggestions.length})
                            </button>
                          )}
                        </div>
                        {loadingSuggestions ? (
                          <span className="text-[10.5px] text-muted">กำลังโหลดทักษะของแผนก...</span>
                        ) : suggestions.length === 0 ? (
                          <span className="text-[10.5px] text-muted">
                            ยังไม่มีทักษะที่ผูกกับแผนกนี้ (ตั้ง Target Level ตำแหน่ง, คอร์สบังคับ หรือ Skill Mapping ก่อน) — เลือกจากแคตตาล็อกด้านล่างได้
                          </span>
                        ) : pendingSuggestions.length === 0 ? (
                          <span className="text-[10.5px] text-muted">เพิ่มทักษะที่แนะนำครบแล้ว</span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {pendingSuggestions.map((s) => (
                              <button
                                key={s.skillName}
                                onClick={() => addMustHave(s.skillName)}
                                title={s.sources.map((src) => SUGGESTION_SOURCE_LABEL[src]).join(", ")}
                                className="inline-flex items-center gap-1 rounded-full border border-teal/40 bg-[#F5F6F8] px-2 py-0.5 text-[11px] hover:bg-white"
                              >
                                <Plus size={11} />
                                {s.skillName}
                                <span className="text-[9.5px] text-muted">· {s.sources.map((src) => SUGGESTION_SOURCE_LABEL[src]).join(", ")}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      <select
                        value={mustHavePick}
                        onChange={(e) => {
                          addMustHave(e.target.value);
                          setMustHavePick("");
                        }}
                        className="rounded-lg border border-gray-200 px-2.5 py-1.5 max-w-md"
                      >
                        <option value="">+ เพิ่มทักษะบังคับอื่น</option>
                        {pendingSuggestions.length > 0 && (
                          <optgroup label={`แนะนำจากแผนก/ทีม ${dept}`}>
                            {pendingSuggestions.map((s) => (
                              <option key={s.skillName} value={s.skillName}>
                                {s.skillName}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        <optgroup label="ทักษะอื่นในแคตตาล็อก">
                          {skills
                            .filter((s) => !form.mustHave.includes(s.name) && !suggestedNames.has(s.name))
                            .map((s) => (
                              <option key={s.skillId} value={s.name}>
                                {s.competencyName ? `${s.competencyName} · ${s.name}` : s.name}
                              </option>
                            ))}
                        </optgroup>
                      </select>
                    </div>
                    <textarea
                      value={form.note}
                      onChange={(e) => setForm({ ...form, note: e.target.value })}
                      placeholder="หมายเหตุ / ที่มาของการอนุมัติ (ไม่บังคับ)"
                      rows={2}
                      className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-[11.5px]"
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={save}
                        disabled={saving}
                        className="rounded-lg px-3 py-1.5 bg-teal text-white text-[11.5px] font-bold disabled:opacity-50"
                      >
                        {saving ? "กำลังบันทึก..." : "บันทึกและอนุมัตินโยบาย"}
                      </button>
                      <button onClick={() => setEditing(null)} className="rounded-lg px-3 py-1.5 border border-gray-200 text-[11.5px]">
                        ยกเลิก
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
