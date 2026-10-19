"use client";

import { useEffect, useState } from "react";
import {
  api, QuestionBankItem, QuestionBankStatus, Product, CompetencySkill,
  QuestionType, QuestionDifficulty,
} from "@/lib/api";
import { Pill } from "@/components/ui/Pill";

const QUESTION_TYPES: QuestionType[] = ["Multiple Choice", "True/False", "Scenario"];
const DIFFICULTIES: { value: QuestionDifficulty; label: string }[] = [
  { value: "easy", label: "ง่าย" },
  { value: "medium", label: "กลาง" },
  { value: "hard", label: "ยาก" },
];
const STATUS_LABEL: Record<QuestionBankStatus, string> = {
  draft: "ร่าง",
  pending_review: "รอตรวจสอบ",
  approved: "อนุมัติแล้ว",
  rejected: "ไม่อนุมัติ",
};
const STATUS_TONE: Record<QuestionBankStatus, "neutral" | "amber" | "teal" | "red"> = {
  draft: "neutral",
  pending_review: "amber",
  approved: "teal",
  rejected: "red",
};

interface FormState {
  productId: string;
  questionType: QuestionType;
  questionText: string;
  choices: string[];
  correctIndex: number;
  explanation: string;
  difficulty: QuestionDifficulty;
  skillId: string;
  weight: string;
}

function emptyForm(defaultProductId: string): FormState {
  return {
    productId: defaultProductId,
    questionType: "Multiple Choice",
    questionText: "",
    choices: ["", "", "", ""],
    correctIndex: 0,
    explanation: "",
    difficulty: "medium",
    skillId: "",
    weight: "",
  };
}

// Workflow 15 (การสร้าง Question Bank): สร้าง/แก้ไข/ส่ง Review/อนุมัติคำถาม
// เข้าคลังคำถาม — เป็น entity อิสระ ใช้ซ้ำข้ามคอร์สได้ ต่างจากคำถามใน
// QuizBuilderStep ที่ฝังอยู่ในข้อสอบของคอร์สเดียว
export function QuestionBankView() {
  const [items, setItems] = useState<QuestionBankItem[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [skills, setSkills] = useState<CompetencySkill[]>([]);
  const [loading, setLoading] = useState(true);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm(""));
  const [saving, setSaving] = useState(false);

  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [comment, setComment] = useState("");

  const [statusFilter, setStatusFilter] = useState<string>("");

  const load = () => {
    setLoading(true);
    Promise.all([
      api.questionBank.list(statusFilter ? { status: statusFilter } : undefined),
      api.library.listProducts(),
      api.competency.list(),
    ])
      .then(([qs, ps, ss]) => {
        setItems(qs);
        setProducts(ps);
        setSkills(ss);
        setForm((f) => (f.productId ? f : { ...f, productId: ps[0]?.productId ?? "" }));
      })
      .finally(() => setLoading(false));
  };

  useEffect(load, [statusFilter]);

  const startCreate = () => {
    setEditingId(null);
    setForm(emptyForm(products[0]?.productId ?? ""));
  };

  const startEdit = (item: QuestionBankItem) => {
    setEditingId(item.questionId);
    setForm({
      productId: item.productId,
      questionType: item.questionType,
      questionText: item.questionText,
      choices: [...item.choices],
      correctIndex: item.correctIndex,
      explanation: item.explanation ?? "",
      difficulty: item.difficulty,
      skillId: item.skillId ?? "",
      weight: item.weight !== undefined ? String(item.weight) : "",
    });
  };

  const selectType = (questionType: QuestionType) => {
    if (questionType === "True/False") {
      setForm((f) => ({ ...f, questionType, choices: ["ถูก", "ผิด"], correctIndex: 0 }));
    } else if (form.questionType === "True/False") {
      setForm((f) => ({ ...f, questionType, choices: ["", "", "", ""], correctIndex: 0 }));
    } else {
      setForm((f) => ({ ...f, questionType }));
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      const payload = {
        productId: form.productId,
        questionType: form.questionType,
        questionText: form.questionText,
        choices: form.choices,
        correctIndex: form.correctIndex,
        explanation: form.explanation || undefined,
        difficulty: form.difficulty,
        skillId: form.skillId || undefined,
        weight: form.weight ? Number(form.weight) : undefined,
      };
      if (editingId) {
        await api.questionBank.update(editingId, payload);
      } else {
        await api.questionBank.create(payload);
      }
      startCreate();
      load();
    } finally {
      setSaving(false);
    }
  };

  const submit = async (id: string) => {
    await api.questionBank.submit(id);
    load();
  };

  const decide = async (id: string, status: "approved" | "rejected") => {
    await api.questionBank.decide(id, status, comment || undefined);
    setDecidingId(null);
    setComment("");
    load();
  };

  const removeDraft = async (id: string) => {
    await api.questionBank.remove(id);
    if (editingId === id) startCreate();
    load();
  };

  if (loading) return <div className="p-8 text-sm text-muted">กำลังโหลด...</div>;

  const canSave = form.productId && form.questionText.trim() && form.choices.every((c) => c.trim());

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <div className="text-xl font-bold text-ink mb-1">คลังคำถาม (Question Bank)</div>
      <div className="text-[12.5px] text-muted mb-6">
        สร้างคำถาม เชื่อมกับ Product/Skill แล้วส่ง Review ก่อนอนุมัติเข้าคลัง — Question Code ถูก gen อัตโนมัติตาม Product
      </div>

      {/* ---- ฟอร์มสร้าง/แก้ไข ---- */}
      <div className="rounded-xl border border-gray-200 p-4 mb-8">
        <div className="text-[13px] font-semibold text-ink mb-3">
          {editingId ? "แก้ไขคำถาม" : "สร้างคำถามใหม่"}
        </div>

        <div className="grid grid-cols-2 gap-3 mb-3">
          <div>
            <div className="text-[11px] text-muted mb-1">Product</div>
            <select
              value={form.productId}
              onChange={(e) => setForm((f) => ({ ...f, productId: e.target.value }))}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
            >
              {products.map((p) => (
                <option key={p.productId} value={p.productId}>
                  {p.productId} — {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <div className="text-[11px] text-muted mb-1">ประเภทคำถาม</div>
            <select
              value={form.questionType}
              onChange={(e) => selectType(e.target.value as QuestionType)}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
            >
              {QUESTION_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="mb-3">
          <div className="text-[11px] text-muted mb-1">คำถาม</div>
          <textarea
            value={form.questionText}
            onChange={(e) => setForm((f) => ({ ...f, questionText: e.target.value }))}
            rows={2}
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
          />
        </div>

        <div className="mb-3">
          <div className="text-[11px] text-muted mb-1">ตัวเลือก (เลือกวงกลมหน้าตัวเลือกที่ถูก)</div>
          {form.choices.map((c, i) => (
            <div key={i} className="flex items-center gap-2 mb-1.5">
              <input
                type="radio"
                checked={form.correctIndex === i}
                onChange={() => setForm((f) => ({ ...f, correctIndex: i }))}
              />
              <input
                value={c}
                disabled={form.questionType === "True/False"}
                onChange={(e) =>
                  setForm((f) => ({ ...f, choices: f.choices.map((cc, ci) => (ci === i ? e.target.value : cc)) }))
                }
                className="flex-1 rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px] disabled:bg-gray-50"
              />
              {form.questionType !== "True/False" && form.choices.length > 2 && (
                <button
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      choices: f.choices.filter((_, ci) => ci !== i),
                      correctIndex: f.correctIndex >= i && f.correctIndex > 0 ? f.correctIndex - 1 : f.correctIndex,
                    }))
                  }
                  className="text-[11px] text-red"
                >
                  ลบ
                </button>
              )}
            </div>
          ))}
          {form.questionType !== "True/False" && (
            <button
              onClick={() => setForm((f) => ({ ...f, choices: [...f.choices, ""] }))}
              className="text-[12px] font-semibold text-ink underline"
            >
              + เพิ่มตัวเลือก
            </button>
          )}
        </div>

        <div className="mb-3">
          <div className="text-[11px] text-muted mb-1">คำอธิบายเฉลย</div>
          <textarea
            value={form.explanation}
            onChange={(e) => setForm((f) => ({ ...f, explanation: e.target.value }))}
            rows={2}
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
          />
        </div>

        <div className="grid grid-cols-3 gap-3 mb-4">
          <div>
            <div className="text-[11px] text-muted mb-1">ระดับความยาก</div>
            <select
              value={form.difficulty}
              onChange={(e) => setForm((f) => ({ ...f, difficulty: e.target.value as QuestionDifficulty }))}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
            >
              {DIFFICULTIES.map((d) => (
                <option key={d.value} value={d.value}>{d.label}</option>
              ))}
            </select>
          </div>
          <div>
            <div className="text-[11px] text-muted mb-1">เชื่อมกับ Skill</div>
            <select
              value={form.skillId}
              onChange={(e) => setForm((f) => ({ ...f, skillId: e.target.value }))}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
            >
              <option value="">— ไม่ระบุ —</option>
              {skills.map((s) => (
                <option key={s.skillId} value={s.skillId}>{s.competencyName ?? "—"} · {s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <div className="text-[11px] text-muted mb-1">Weight (0-100)</div>
            <input
              type="number"
              min={0}
              max={100}
              value={form.weight}
              onChange={(e) => setForm((f) => ({ ...f, weight: e.target.value }))}
              placeholder="ไม่ระบุ"
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
            />
          </div>
        </div>

        <div className="flex gap-2">
          <button
            onClick={save}
            disabled={!canSave || saving}
            className="rounded-lg px-3 py-1.5 bg-primary text-primary-fg text-[12px] font-semibold disabled:opacity-40"
          >
            {editingId ? "บันทึกการแก้ไข" : "บันทึกร่าง"}
          </button>
          {editingId && (
            <button onClick={startCreate} className="rounded-lg px-3 py-1.5 border border-gray-200 text-[12px] font-semibold">
              ยกเลิก
            </button>
          )}
        </div>
      </div>

      {/* ---- ตัวกรอง ---- */}
      <div className="flex items-center gap-2 mb-3">
        <div className="text-[13px] font-semibold text-ink">รายการคำถาม ({items.length})</div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="ml-auto rounded-lg border border-gray-200 px-2 py-1 text-[12px]"
        >
          <option value="">ทุกสถานะ</option>
          {(Object.keys(STATUS_LABEL) as QuestionBankStatus[]).map((s) => (
            <option key={s} value={s}>{STATUS_LABEL[s]}</option>
          ))}
        </select>
      </div>

      {/* ---- รายการ + คิว Review ---- */}
      {items.map((item) => (
        <div key={item.questionId} className="rounded-xl border border-gray-200 p-4 mb-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[12px] font-mono text-muted">{item.questionCode}</span>{" "}
              <Pill tone={STATUS_TONE[item.status]}>{STATUS_LABEL[item.status]}</Pill>
            </div>
            <div className="text-[11px] text-muted">{item.productId} · {item.difficulty}</div>
          </div>
          <div className="text-[13px] text-ink mt-2">{item.questionText}</div>

          <div className="flex gap-2 mt-3">
            {(item.status === "draft" || item.status === "rejected") && (
              <>
                <button onClick={() => startEdit(item)} className="text-[12px] font-semibold text-ink underline">
                  แก้ไข
                </button>
                <button onClick={() => submit(item.questionId)} className="text-[12px] font-semibold text-teal underline">
                  ส่ง Review
                </button>
              </>
            )}
            {item.status === "draft" && (
              <button onClick={() => removeDraft(item.questionId)} className="text-[12px] font-semibold text-red underline">
                ลบ
              </button>
            )}
          </div>

          {item.status === "pending_review" && (
            decidingId === item.questionId ? (
              <div className="mt-3 flex flex-col gap-2">
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  rows={2}
                  placeholder="ความเห็นผู้ตรวจ (ถ้ามี)"
                  className="rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
                />
                <div className="flex gap-2">
                  <button onClick={() => decide(item.questionId, "approved")} className="rounded-lg px-3 py-1.5 bg-teal text-white text-[12px] font-semibold">
                    อนุมัติเข้าคลังคำถาม
                  </button>
                  <button onClick={() => decide(item.questionId, "rejected")} className="rounded-lg px-3 py-1.5 bg-red text-white text-[12px] font-semibold">
                    ปฏิเสธ
                  </button>
                  <button onClick={() => setDecidingId(null)} className="rounded-lg px-3 py-1.5 border border-gray-200 text-[12px] font-semibold">
                    ยกเลิก
                  </button>
                </div>
              </div>
            ) : (
              <button onClick={() => setDecidingId(item.questionId)} className="mt-3 text-[12.5px] font-semibold text-ink underline">
                พิจารณาคำถามนี้
              </button>
            )
          )}

          {item.reviewerComment && (
            <div className="text-[12px] text-muted mt-2">ความเห็นผู้ตรวจ: {item.reviewerComment}</div>
          )}
        </div>
      ))}
      {items.length === 0 && <div className="text-[12.5px] text-muted">ไม่มีคำถามในคลัง</div>}
    </div>
  );
}
