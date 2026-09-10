"use client";

import { useState } from "react";
import { Award, CheckCircle2, RotateCcw, X } from "lucide-react";
import { api } from "@/lib/api";
import { ProgressRing } from "@/components/learning/ProgressRing";
import { QuizMeta, QuizResult } from "./usePrivacyFoundationLearningData";

// Deliberately trimmed to real data only, per the approved plan: overall
// score/pass-fail, the real skillBreakdown (first-ever UI for it — fetched
// by the quiz-submit response today but never rendered anywhere before
// this), and per-question review from explanations/correctAnswers. NOT
// included, on purpose, because none of it has real backing data today: XP,
// streak, Pre-test/Post-test score-gain comparison, a workshop rubric, or a
// retention-check/re-assessment scheduler.
export function ResultsView({
  result,
  quiz,
  onRetake,
}: {
  result: QuizResult;
  quiz: QuizMeta | null;
  onRetake: () => void;
}) {
  const [openingCert, setOpeningCert] = useState(false);
  const [certError, setCertError] = useState<string | null>(null);

  const openCertificate = async (certificateId: string) => {
    setCertError(null);
    setOpeningCert(true);
    try {
      const blob = await api.certificates.downloadPdf(certificateId);
      const blobUrl = URL.createObjectURL(blob);
      window.open(blobUrl, "_blank");
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    } catch (err: any) {
      setCertError(err.message);
    } finally {
      setOpeningCert(false);
    }
  };

  // Grouped by skill for the summary strip — real data straight from
  // result.skillBreakdown, no synthetic percentages beyond a simple
  // correct/total ratio per skill.
  const skillGroups = new Map<string, { correct: number; total: number }>();
  (result.skillBreakdown ?? []).forEach((entry) => {
    const cur = skillGroups.get(entry.skill) ?? { correct: 0, total: 0 };
    cur.total += 1;
    if (entry.correct) cur.correct += 1;
    skillGroups.set(entry.skill, cur);
  });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-gray-200 p-6 text-center">
        <div className="relative flex items-center justify-center" style={{ width: 96, height: 96 }}>
          <ProgressRing percent={result.score} size={96} strokeWidth={8} color={result.passed ? "#0F766E" : "#DC2626"} />
          <span className="absolute text-[22px] font-extrabold text-ink">{Math.round(result.score)}%</span>
        </div>
        <div className={`flex items-center gap-1.5 text-[14px] font-bold ${result.passed ? "text-teal" : "text-red-600"}`}>
          {result.passed ? <CheckCircle2 size={18} /> : <X size={18} />}
          {result.passed ? "ผ่านเกณฑ์" : "ยังไม่ผ่านเกณฑ์"}
          {quiz?.passScore !== undefined && <span className="font-normal text-muted">(เกณฑ์ผ่าน {quiz.passScore}%)</span>}
        </div>

        {result.passed && result.certificateId && (
          <button
            onClick={() => openCertificate(result.certificateId!)}
            disabled={openingCert}
            className="mt-2 flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-[12.5px] font-semibold text-white disabled:opacity-60"
          >
            <Award size={15} /> {openingCert ? "กำลังเปิด..." : "ดาวน์โหลดใบรับรอง"}
          </button>
        )}
        {result.passed && result.certificatePending && (
          <div className="mt-2 text-[12px] text-amber-700">
            ใบรับรองยังไม่ออกอัตโนมัติ
            {result.certificateBlockedReasons && result.certificateBlockedReasons.length > 0 && (
              <> — {result.certificateBlockedReasons.join(", ")}</>
            )}
          </div>
        )}
        {certError && <div className="text-[12px] text-red-600">{certError}</div>}

        {!result.passed && (
          <button
            onClick={onRetake}
            className="mt-2 flex items-center gap-1.5 rounded-lg bg-teal px-4 py-2 text-[12.5px] font-semibold text-white"
          >
            <RotateCcw size={14} /> ทำแบบทดสอบอีกครั้ง
          </button>
        )}
      </div>

      {skillGroups.size > 0 && (
        <div className="rounded-2xl border border-gray-200 p-5">
          <div className="mb-3 text-[13px] font-bold text-ink">ผลแยกตามหัวข้อทักษะ</div>
          <div className="flex flex-col gap-2.5">
            {Array.from(skillGroups.entries()).map(([skill, { correct, total }]) => {
              const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
              return (
                <div key={skill}>
                  <div className="mb-1 flex items-center justify-between text-[12px] font-medium text-ink">
                    <span>{skill}</span>
                    <span className="text-muted">
                      {correct}/{total}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-gray-100">
                    <div className="h-1.5 rounded-full bg-teal" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {quiz && result.correctAnswers && (
        <div className="rounded-2xl border border-gray-200 p-5">
          <div className="mb-3 text-[13px] font-bold text-ink">ทบทวนคำตอบรายข้อ</div>
          <div className="flex flex-col gap-3">
            {quiz.questions.map((q, displayIndex) => {
              const originalIndex = quiz.questionOrder[displayIndex];
              const correctOriginalChoice = result.correctAnswers?.[originalIndex];
              const correctDisplayChoice =
                correctOriginalChoice !== undefined ? q.choiceOrder.indexOf(correctOriginalChoice) : -1;
              const explanation = result.explanations?.[originalIndex];
              return (
                <div key={displayIndex} className="rounded-xl border border-gray-100 p-3.5">
                  <div className="mb-1.5 text-[12.5px] font-semibold text-ink">
                    {displayIndex + 1}. {q.questionText}
                  </div>
                  {correctDisplayChoice >= 0 && (
                    <div className="text-[12px] text-teal">คำตอบที่ถูก: {q.choices[correctDisplayChoice]}</div>
                  )}
                  {explanation && <div className="mt-1 text-[11.5px] text-muted">{explanation}</div>}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
