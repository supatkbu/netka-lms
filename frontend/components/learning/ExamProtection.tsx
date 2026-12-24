"use client";

import { useEffect, useRef, useState } from "react";
import type { QuizProtectionEvent } from "@/lib/api";

// ระดับ "เบา" ของการป้องกันหน้าทำแบบทดสอบ: ลายน้ำชื่อผู้สอบ + บล็อกคัดลอก/คลิกขวา/พิมพ์
// + รายงานเหตุการณ์ให้ผู้ตรวจดูภายหลัง ไม่มีผลต่อคะแนน และไม่เก็บภาพหน้าจอหรือภาพจากกล้อง
//
// กฎกันการแจ้งเตือนผิด:
//  - การซ่อนแท็บ (visibilitychange) เป็นสัญญาณจริงของการออกจากข้อสอบ นับเสมอ
//  - เฉพาะโฟกัสหน้าต่างหาย (blur) นับต่อเมื่อห่างไป >= 3 วินาที
//  - blur ที่ซ้ำกับการซ่อนแท็บภายใน 1 วินาที ไม่นับซ้ำ
const BLUR_MIN_MS = 3000;

type Props = {
  active: boolean;
  // ข้อความลายน้ำ เช่น ชื่อผู้สอบ
  label: string;
  onEvent: (e: QuizProtectionEvent) => void;
  // "full" เพิ่มจากระดับเบา: ต้องอยู่ในโหมดเต็มจอ และรายงานการต่อจอมากกว่า 1 จอ
  level?: "light" | "full";
};

function watermarkImage(text: string): string {
  const safe = text.replace(/[&<>"']/g, " ");
  const svg =
    "<svg xmlns='http://www.w3.org/2000/svg' width='380' height='180'>" +
    "<text x='20' y='120' font-size='20' fill='rgba(15,23,42,0.12)' transform='rotate(-22 20 120)' font-family='Tahoma,sans-serif'>" +
    safe +
    "</text></svg>";
  return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
}

export function ExamProtection({ active, label, onEvent, level = "light" }: Props) {
  const [stamp, setStamp] = useState(() => new Date());
  const [notice, setNotice] = useState<string | null>(null);
  const [needFullscreen, setNeedFullscreen] = useState(false);
  // ตัวนับที่ผู้สอบเห็นเอง: ออกจากหน้าสอบกี่ครั้ง และตรวจพบการต่อหลายจอหรือไม่
  const [leaves, setLeaves] = useState(0);
  const [multiScreen, setMultiScreen] = useState(false);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  // ลายน้ำมีเวลาปัจจุบันด้วย อัปเดตทุก 30 วินาที
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setStamp(new Date()), 30000);
    return () => clearInterval(t);
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const emit = (e: QuizProtectionEvent) => {
      if (e.counted && (e.type === "tab_hidden" || e.type === "window_blur")) setLeaves((n) => n + 1);
      onEventRef.current({ ...e, at: e.at ?? Date.now() });
    };
    let noticeTimer: ReturnType<typeof setTimeout> | undefined;
    const tell = (msg: string) => {
      setNotice(msg);
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => setNotice(null), 2200);
    };
    const isField = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
    };

    const onCopy = (e: Event) => {
      e.preventDefault();
      emit({ type: "copy_attempt" });
      tell("การคัดลอกข้อสอบถูกปิดและถูกบันทึก");
    };
    const onContext = (e: Event) => {
      e.preventDefault();
      emit({ type: "context_menu" });
      tell("เมนูคลิกขวาถูกปิดระหว่างสอบ");
    };
    const onDrag = (e: Event) => e.preventDefault();
    const onPrint = () => emit({ type: "print_attempt" });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "PrintScreen") {
        emit({ type: "printscreen_key" });
        tell("การจับภาพหน้าจอถูกบันทึกไว้");
        return;
      }
      const k = (e.key || "").toLowerCase();
      if ((e.ctrlKey || e.metaKey) && ["c", "x", "p", "s", "u"].includes(k) && !isField(e.target)) {
        e.preventDefault();
        emit({ type: "shortcut_blocked", detail: `Ctrl+${k.toUpperCase()}` });
        tell("คีย์ลัดนี้ถูกปิดระหว่างสอบ");
      }
    };

    let hiddenAt = 0;
    let blurAt = 0;
    let lastBlurAt = 0;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        emit({ type: "tab_hidden", counted: true });
      } else {
        const secs = hiddenAt ? ((Date.now() - hiddenAt) / 1000).toFixed(1) : "";
        emit({ type: "tab_visible", counted: false, detail: secs ? `ห่างไป ${secs} วินาที` : undefined });
      }
    };
    const onBlur = () => {
      blurAt = Date.now();
      lastBlurAt = blurAt;
    };
    const onFocus = () => {
      if (!blurAt) return;
      const ms = Date.now() - blurAt;
      blurAt = 0;
      // ซ้ำกับการซ่อนแท็บ หรือสั้นกว่า 3 วินาที = บันทึกแต่ไม่นับ
      const dupOfHidden = hiddenAt > 0 && Math.abs(lastBlurAt - hiddenAt) < 1000;
      const counted = !dupOfHidden && ms >= BLUR_MIN_MS;
      emit({
        type: "window_blur",
        counted,
        detail: dupOfHidden ? "ซ้ำกับการซ่อนแท็บ" : `ห่างไป ${(ms / 1000).toFixed(1)} วินาที`,
      });
    };

    document.addEventListener("copy", onCopy);
    document.addEventListener("cut", onCopy);
    document.addEventListener("contextmenu", onContext);
    document.addEventListener("dragstart", onDrag);
    document.addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("beforeprint", onPrint);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    return () => {
      clearTimeout(noticeTimer);
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("cut", onCopy);
      document.removeEventListener("contextmenu", onContext);
      document.removeEventListener("dragstart", onDrag);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("beforeprint", onPrint);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
    };
  }, [active]);

  // ระดับเต็ม: เต็มจอ + ตรวจจอที่สอง (Chrome/Edge รุ่นใหม่เท่านั้นที่บอกได้ว่าต่อหลายจอ)
  // เบราว์เซอร์ที่ไม่รองรับเต็มจอ (เช่น iOS) จะไม่ถูกบังคับ เพื่อไม่ให้ผู้สอบสอบไม่ได้
  useEffect(() => {
    if (!active || level !== "full") return;
    const emit = (e: QuizProtectionEvent) => onEventRef.current({ ...e, at: e.at ?? Date.now() });
    const scr = window.screen as unknown as (EventTarget & { isExtended?: boolean }) | undefined;
    let reported = false;
    const checkScreens = () => {
      // ข้อความบนหน้าจอตามสถานะปัจจุบัน (ถอดจอแล้วหาย) ส่วนบันทึกที่ส่งให้ผู้ตรวจยังอยู่ครบ
      setMultiScreen(!!scr?.isExtended);
      if (!scr?.isExtended) return;
      if (reported) return;
      reported = true;
      emit({ type: "multi_screen_detected", detail: "ตรวจพบการต่อจอมากกว่า 1 จอ" });
    };
    checkScreens();
    scr?.addEventListener?.("change", checkScreens);
    // เบราว์เซอร์บางรุ่นไม่ส่งสัญญาณเมื่อถอดจอ จึงอ่านสถานะซ้ำทุก 2 วินาที และเมื่อขนาดหน้าต่างเปลี่ยน
    const screenPoll = setInterval(checkScreens, 2000);
    window.addEventListener("resize", checkScreens);
    if (!document.fullscreenEnabled) return;
    setNeedFullscreen(!document.fullscreenElement);
    const onFs = () => {
      const inFs = !!document.fullscreenElement;
      emit({ type: inFs ? "fullscreen_enter" : "fullscreen_exit", counted: !inFs });
      setNeedFullscreen(!inFs);
    };
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      scr?.removeEventListener?.("change", checkScreens);
      clearInterval(screenPoll);
      window.removeEventListener("resize", checkScreens);
      document.removeEventListener("fullscreenchange", onFs);
      setNeedFullscreen(false);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, [active, level]);

  if (!active) return null;
  const text = `${label} · ${stamp.toLocaleString("th-TH", { hour12: false })}`;
  return (
    <>
      <div
        aria-hidden="true"
        data-testid="exam-watermark"
        className="pointer-events-none fixed inset-0 z-[70] print:hidden"
        style={{ backgroundImage: watermarkImage(text) }}
      />
      <div
        role="status"
        data-testid="exam-monitor"
        className="pointer-events-none fixed right-3 top-3 z-[80] max-w-[16rem] rounded-lg bg-gray-900/90 px-3 py-2 text-[13px] text-white shadow print:hidden"
      >
        <div>ออกจากหน้าสอบ {leaves} ครั้ง{leaves > 0 ? " (บันทึกแล้ว)" : ""}</div>
        {level === "full" && (
          <div className={multiScreen ? "font-bold text-red-300" : "text-gray-300"}>
            {multiScreen ? "ตรวจพบการต่อหลายจอ (บันทึกแล้ว)" : "ไม่พบการต่อหลายจอ"}
          </div>
        )}
      </div>
      {level === "full" && needFullscreen && (
        <div role="alertdialog" aria-modal="true" className="fixed inset-0 z-[90] flex items-center justify-center bg-gray-900/95 p-6 text-center text-white">
          <div className="max-w-sm">
            <h2 className="mb-2 text-[20px] font-bold">กรุณาเข้าโหมดเต็มจอเพื่อทำข้อสอบต่อ</h2>
            <p className="mb-4 text-[15px]">ข้อสอบนี้ต้องทำในโหมดเต็มจอ การออกจากเต็มจอถูกบันทึกไว้ เวลาทำข้อสอบยังเดินอยู่</p>
            <button
              type="button"
              onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})}
              className="rounded-lg bg-teal px-5 py-3 text-[16px] font-bold text-white"
            >
              เข้าโหมดเต็มจอ
            </button>
          </div>
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="pointer-events-none fixed bottom-6 left-1/2 z-[80] -translate-x-1/2 rounded-lg bg-gray-900 px-4 py-2 text-[13px] text-white"
        >
          {notice}
        </div>
      )}
    </>
  );
}
