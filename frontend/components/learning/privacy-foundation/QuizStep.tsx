"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronRight, Clock, Lock } from "lucide-react";
import { Lesson } from "@/lib/api";
import { QuizMeta, QuizResult } from "./usePrivacyFoundationLearningData";
import { isQuizLesson } from "./missionGrouping";

// In-flow (not modal) version of LegacyLearningView's quiz start → autosave
// → submit flow, same underlying api.quiz.* calls (via the hook). The real
// Quiz entity/attempt here is course-scoped (one quiz for the whole course),
// not per-lesson — see missionGrouping.ts's isQuizLesson — so this step is
// only actionable on the real "01-16 Quiz" Lesson (Lesson.type === "Quiz");
// every other lesson shows an honest locked/redirect state instead of a
// fake per-lesson quiz.
export function QuizStep({
  lesson,
  quizMeta,
  allLessonsComplete,
  incompleteLessonTitles,
  onStart,
  onSaveDraft,
  onSubmit,
  onSubmitted,
}: {
  lesson: Lesson | null;
  quizMeta: QuizMeta | null;
  allLessonsComplete: boolean;
  incompleteLessonTitles: string[];
  onStart: () => Promise<QuizMeta | null>;
  onSaveDraft: (questionIndex: number, choiceIndex: number) => void;
  onSubmit: (orderedAnswers: number[], presentedIndices: number[], tabSwitchCount: number) => Promise<QuizResult>;
  onSubmitted: (result: QuizResult) => void;
}) {
  const [started, setStarted] = useState<QuizMeta | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [tabSwitchCount, setTabSwitchCount] = useState(0);

  // isQuizLesson's early return (below, after all hooks) must stay AFTER
  // every hook call here — QuizStep can re-render with a different `lesson`
  // prop while staying mounted (switching lessons without leaving the Quiz
  // tab), and an early return before a hook call would break React's
  // hooks-must-run-in-the-same-order-every-render rule.
  const submit = async () => {
    if (!started) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const orderedAnswers = new Array(Math.max(0, ...started.questionOrder) + 1).fill(-1);
      started.questionOrder.forEach((originalQuestionIndex, displayIndex) => {
        const selectedDisplayChoice = answers[displayIndex];
        if (selectedDisplayChoice === undefined || selectedDisplayChoice === -1) return;
        const originalChoiceIndex = started.questions[displayIndex].choiceOrder[selectedDisplayChoice];
        orderedAnswers[originalQuestionIndex] = originalChoiceIndex;
      });
      const result = await onSubmit(orderedAnswers, started.questionOrder, tabSwitchCount);
      setSecondsLeft(null);
      onSubmitted(result);
    } catch (err: any) {
      setSubmitError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  // Real countdown, auto-submits at zero — same as LegacyLearningView.
  useEffect(() => {
    if (secondsLeft === null) return;
    if (secondsLeft <= 0) {
      submit();
      return;
    }
    const t = setTimeout(() => setSecondsLeft((s) => (s === null ? null : s - 1)), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft]);

  useEffect(() => {
    if (!started) return;
    const handler = () => {
      if (document.visibilityState === "hidden") setTabSwitchCount((c) => c + 1);
    };
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, [started]);

  if (!isQuizLesson(lesson)) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-gray-200 bg-gray-50 py-16 text-center">
        <Lock size={20} className="text-muted" />
        <p className="text-[12.5px] text-muted">
          แบบทดสอบท้ายหลักสูตรอยู่ที่บทเรียนสุดท้าย (01-16 Quiz) ของภารกิจที่ 4 — ทำแบบทดสอบเมื่อเรียนครบทุกบทแล้ว
        </p>
      </div>
    );
  }

  if (!allLessonsComplete) {
    return (
      <div className="rounded-2xl border border-gray-200 p-5">
        <div className="mb-2 flex items-center gap-2">
          <Lock size={16} className="text-muted" />
          <span className="text-[13px] font-bold text-ink">ยังเรียนไม่ครบทุกบท</span>
        </div>
        <p className="mb-3 text-[12px] text-muted">ต้องเรียนให้ครบทุกบทเรียนก่อนจึงจะทำแบบทดสอบท้ายหลักสูตรได้ — เหลือดังนี้:</p>
        <div className="flex flex-col gap-1.5">
          {incompleteLessonTitles.map((title) => (
            <div key={title} className="text-[12px] text-ink">
              {title}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!started) {
    return (
      <div className="rounded-2xl border border-gray-200 p-5">
        <div className="mb-2 flex items-center gap-2">
          <CheckCircle2 size={16} className="text-teal" />
          <span className="text-[13px] font-bold text-ink">พร้อมทำแบบทดสอบท้ายหลักสูตร</span>
        </div>
        <div className="mb-4 flex flex-wrap gap-3 text-[11.5px] text-muted">
          <span>เกณฑ์ผ่าน {quizMeta?.passScore ?? "-"}%</span>
          {quizMeta?.timeLimitMinutes && <span>เวลา {quizMeta.timeLimitMinutes} นาที</span>}
          {quizMeta?.maxAttempts && (
            <span>
              ใช้ไปแล้ว {quizMeta.attemptsUsed ?? 0}/{quizMeta.maxAttempts} ครั้ง
            </span>
          )}
        </div>
        {quizMeta?.maxAttempts && (quizMeta.attemptsUsed ?? 0) >= quizMeta.maxAttempts ? (
          <p className="text-[12.5px] font-semibold text-red-600">ใช้สิทธิ์ทำแบบทดสอบครบแล้ว</p>
        ) : (
          <button
            onClick={async () => {
              setStarting(true);
              const q = await onStart();
              setStarting(false);
              if (!q) return;
              setStarted(q);
              setAnswers(q.answers ?? []);
              setSecondsLeft(q.timeLimitMinutes ? q.timeLimitMinutes * 60 : null);
              setTabSwitchCount(0);
            }}
            disabled={starting}
            className="flex items-center gap-1.5 rounded-lg bg-teal px-4 py-2 text-[12.5px] font-semibold text-white disabled:opacity-60"
          >
            {starting ? "กำลังเริ่ม..." : "เริ่มทำแบบทดสอบ"} <ChevronRight size={14} />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {secondsLeft !== null && (
        <div className="flex items-center justify-end gap-1.5 text-[12px] font-semibold text-ink">
          <Clock size={14} className="text-muted" />
          {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}
        </div>
      )}
      {started.questions.map((q, displayIndex) => (
        <div key={displayIndex} className="rounded-2xl border border-gray-200 p-4">
          <div className="mb-2.5 text-[12.5px] font-semibold text-ink">
            {displayIndex + 1}. {q.questionText}
          </div>
          <div className="flex flex-col gap-1.5">
            {q.choices.map((choice, ci) => {
              const chosen = answers[displayIndex] === ci;
              return (
                <button
                  key={ci}
                  type="button"
                  onClick={() => {
                    setAnswers((prev) => {
                      const next = [...prev];
                      next[displayIndex] = ci;
                      return next;
                    });
                    onSaveDraft(displayIndex, ci);
                  }}
                  className={`rounded-lg border px-3 py-2 text-left text-[12px] font-medium ${
                    chosen ? "border-teal bg-tealbg text-teal" : "border-gray-200 text-ink hover:bg-gray-50"
                  }`}
                >
                  {choice}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {submitError && (
        <div className="flex items-center gap-2 text-[12px] text-red-600">
          <AlertTriangle size={14} /> {submitError}
        </div>
      )}
      <button
        onClick={submit}
        disabled={submitting}
        className="flex items-center justify-center gap-1.5 self-start rounded-lg bg-teal px-5 py-2.5 text-[12.5px] font-semibold text-white disabled:opacity-60"
      >
        {submitting ? "กำลังส่ง..." : "ส่งคำตอบ"}
      </button>
    </div>
  );
}
