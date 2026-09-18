"use client";

// Manager "ถาม-ตอบ" box — free-text Q&A about a manager's own real team,
// grounded server-side (see backend/src/team/team.service.ts's
// askAboutTeam — same discipline as the removed student-facing
// ai-assistant.service.ts: the model only ever sees a real JSON snapshot of
// THIS manager's team and is told to say so plainly when it doesn't know).
// Deliberately a single question-in/answer-out box, no multi-turn chat
// history — that's out of scope for v1.
//
// Isolated loading/error state of its own (not tied to useAsyncData's
// page-load 3-state) — a failure here (most likely: no AI provider API key
// configured yet, see AiProviderFactory) must never break the rest of the
// dashboard around it.

import { useState } from "react";
import { MessageCircleQuestion, Send } from "lucide-react";
import { api } from "@/lib/api";

const EXAMPLE_QUESTIONS = [
  "ทีมฉันใครเกินกำหนดบ้าง",
  "เดือนนี้ทีมเรียนจบกี่คน",
  "ใครยังไม่ผ่านวิชาบังคับ",
];

export function TeamAskBox({ managerId }: { managerId: string }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ask = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || asking) return;
    setAsking(true);
    setError(null);
    setAnswer(null);
    try {
      const res = await api.team.askAboutTeam(managerId, trimmed);
      setAnswer(res.answer);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 mb-6">
      <div className="flex items-center gap-2 mb-1">
        <MessageCircleQuestion size={16} className="text-teal" />
        <span className="text-[13.5px] font-bold text-ink">ถามเกี่ยวกับทีมของคุณ</span>
      </div>
      <p className="text-[11px] text-muted mb-3">
        ถามคำถามเกี่ยวกับทีมของคุณเป็นภาษาพูด — คำตอบอ้างอิงจากข้อมูลทีมจริงของคุณเท่านั้น ไม่ใช่การเดา
      </p>

      <div className="flex flex-wrap gap-1.5 mb-3">
        {EXAMPLE_QUESTIONS.map((q) => (
          <button
            key={q}
            onClick={() => {
              setQuestion(q);
              ask(q);
            }}
            disabled={asking}
            className="rounded-full px-3 py-1 text-[11px] font-semibold bg-gray-100 text-gray-600 disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
        className="flex items-center gap-2"
      >
        <input
          aria-label="พิมพ์คำถามเกี่ยวกับทีมของคุณ"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="เช่น ทีมฉันใครเกินกำหนดบ้าง..."
          maxLength={500}
          className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
        />
        <button
          type="submit"
          disabled={asking || !question.trim()}
          className="flex items-center gap-1.5 rounded-lg px-4 py-2 bg-teal text-white text-[12.5px] font-semibold disabled:opacity-50 whitespace-nowrap"
        >
          <Send size={13} /> {asking ? "กำลังตอบ..." : "ถาม"}
        </button>
      </form>

      {asking && <div className="text-[12px] text-muted mt-3">กำลังค้นข้อมูลทีมของคุณ...</div>}
      {error && (
        <div className="text-[12px] text-red mt-3 rounded-lg bg-[#FDECEA] px-3 py-2">
          ถามไม่สำเร็จ: {error}
        </div>
      )}
      {answer && !asking && (
        <div className="text-[12.5px] text-ink mt-3 rounded-lg bg-[#F5F6F8] px-3.5 py-3 whitespace-pre-wrap leading-relaxed">
          {answer}
        </div>
      )}
    </div>
  );
}
