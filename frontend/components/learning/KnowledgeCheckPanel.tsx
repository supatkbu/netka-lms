"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Lightbulb, X } from "lucide-react";
import { api, KnowledgeCheck } from "@/lib/api";

// Mid-lesson "ตรวจสอบความเข้าใจ" — the lms-content-author pipeline's
// knowledge-check.json output finally has somewhere to render (see
// backend/src/knowledge-check for the API this reads from). Deliberately
// NOT gated/scored like PracticalAssessmentsPanel or the end-of-course quiz
// (learning/[id]/page.tsx): pick a choice, see immediately whether it was
// right, no submit button, no pass threshold, no attempt limit — a self-
// check the learner can answer (or skip entirely) while reading the lesson,
// not a checkpoint blocking anything.
export function KnowledgeCheckPanel({ lessonId }: { lessonId: string }) {
  const [kc, setKc] = useState<KnowledgeCheck | null>(null);
  const [loading, setLoading] = useState(true);
  // questionIndex -> chosen choice index. Reset whenever the Lesson changes
  // (new `lessonId`) so switching Lessons and coming back never shows a
  // stale answer from a different Knowledge Check.
  const [selected, setSelected] = useState<Record<number, number>>({});

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setSelected({});
    api.knowledgeCheck
      .forLearner(lessonId)
      .then((res) => {
        if (!cancelled) setKc(res);
      })
      .catch(() => {
        if (!cancelled) setKc(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [lessonId]);

  // No loading skeleton on purpose — same "just don't render" contract as
  // PracticalAssessmentsPanel when there's nothing to show, so a Lesson
  // without a Knowledge Check never flashes an empty card.
  if (loading || !kc || kc.questions.length === 0) return null;

  const answeredCount = Object.keys(selected).length;

  return (
    <div className="rounded-2xl border border-gray-200 p-5 mb-4">
      <div className="flex items-center gap-2 mb-1">
        <Lightbulb size={16} className="text-muted" />
        <span className="text-[13.5px] font-bold text-ink">{kc.title || "ตรวจสอบความเข้าใจระหว่างบทเรียน"}</span>
      </div>
      <p className="text-[12px] text-muted mb-3">
        ชุดคำถามสั้นๆ เพื่อทบทวนความเข้าใจของตัวเอง — ไม่มีผลต่อคะแนนหรือการเรียนจบบทเรียน
        {answeredCount > 0 && <> · ตอบแล้ว {answeredCount}/{kc.questions.length} ข้อ</>}
      </p>
      <div className="flex flex-col gap-3">
        {kc.questions.map((q, qi) => {
          const chosen = selected[qi];
          const answered = chosen !== undefined;
          const wasCorrect = chosen === q.correctIndex;
          return (
            <div key={qi} className="rounded-xl border border-gray-100 p-3.5">
              <div className="text-[12.5px] font-semibold text-ink mb-2">
                {qi + 1}. {q.questionText}
              </div>
              <div className="flex flex-col gap-1.5">
                {q.choices.map((choice, ci) => {
                  const isChosen = chosen === ci;
                  const isCorrectChoice = ci === q.correctIndex;
                  let tone = "border-gray-200 text-ink hover:bg-gray-50";
                  if (answered) {
                    if (isCorrectChoice) tone = "border-teal bg-tealbg text-teal";
                    else if (isChosen) tone = "border-red bg-redbg text-red";
                    else tone = "border-gray-100 text-muted";
                  }
                  return (
                    <button
                      key={ci}
                      type="button"
                      onClick={() => !answered && setSelected((s) => ({ ...s, [qi]: ci }))}
                      disabled={answered}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-[12px] font-medium disabled:cursor-default ${tone}`}
                    >
                      <span>{choice}</span>
                      {answered && isCorrectChoice && <CheckCircle2 size={14} className="text-teal shrink-0" />}
                      {answered && isChosen && !isCorrectChoice && <X size={14} className="text-red shrink-0" />}
                    </button>
                  );
                })}
              </div>
              {answered && (
                <div className={`mt-2 text-[11.5px] font-semibold ${wasCorrect ? "text-teal" : "text-red"}`}>
                  {wasCorrect ? "ถูกต้อง!" : "ยังไม่ถูก — คำตอบที่ถูกคือไฮไลต์สีเขียวด้านบน"}
                  {q.explanation && <span className="block mt-0.5 font-normal text-muted">{q.explanation}</span>}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
