"use client";

import { useEffect, useRef, useState } from "react";

// แถบความคืบหน้าของข้อสอบแบบแสดงทีละข้อ (ระดับเข้มงวด) และแถบเวลาต่อข้อถ้าตั้งไว้
// แถบเวลาลดลงเรื่อย ๆ เป็นสีส้ม และเป็นสีแดงเมื่อเหลือไม่เกิน 10 วินาที
// หมดเวลา = เรียก onTimeout หนึ่งครั้งต่อข้อ แล้วผู้เรียกพาไปข้อถัดไป (ข้อนี้ไม่ได้คำตอบถ้ายังไม่ได้เลือก)
type Props = {
  index: number; // ข้อปัจจุบัน เริ่มที่ 0
  total: number;
  secondsPerQuestion?: number;
  paused?: boolean;
  onTimeout: (elapsedSeconds: number) => void;
};

export function ExamProgress({ index, total, secondsPerQuestion, paused, onTimeout }: Props) {
  const [left, setLeft] = useState(secondsPerQuestion ?? 0);
  const onTimeoutRef = useRef(onTimeout);
  onTimeoutRef.current = onTimeout;

  useEffect(() => {
    if (!secondsPerQuestion) return;
    setLeft(secondsPerQuestion);
    const start = Date.now();
    let fired = false;
    const t = setInterval(() => {
      if (paused) return;
      const remain = secondsPerQuestion - (Date.now() - start) / 1000;
      setLeft(Math.max(0, remain));
      if (remain <= 0 && !fired) {
        fired = true;
        clearInterval(t);
        onTimeoutRef.current(secondsPerQuestion);
      }
    }, 250);
    return () => clearInterval(t);
    // เริ่มนับใหม่ทุกครั้งที่เปลี่ยนข้อ; paused ไม่หยุดเวลา (ออกจากเต็มจอเวลายังเดิน) จึงไม่อยู่ใน deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, secondsPerQuestion]);

  const pct = total > 0 ? (index / total) * 100 : 0;
  const low = left <= 10;
  return (
    <div data-testid="exam-progress" className="mb-3">
      <div className="mb-1 flex items-center justify-between text-[13px] text-muted">
        <span>
          ข้อ {index + 1} / {total}
        </span>
        {secondsPerQuestion ? <span data-testid="exam-question-time">เหลือ {Math.ceil(left)} วินาที</span> : null}
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-gray-200" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={index}>
        <div className="h-full bg-teal transition-all" style={{ width: `${pct}%` }} />
      </div>
      {secondsPerQuestion ? (
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-gray-200" data-testid="exam-time-bar">
          <div
            className={`h-full ${low ? "bg-red" : "bg-amber-500"}`}
            style={{ width: `${(left / secondsPerQuestion) * 100}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}
