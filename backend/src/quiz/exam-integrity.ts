// สรุปความเรียบร้อยของการสอบจากเหตุการณ์ที่เบราว์เซอร์รายงาน (ดู QuizAttemptEvent)
// ใช้กฎเดียวกับหน้าตัวอย่าง: เป็นสัญญาณให้ผู้ตรวจดู ไม่ใช่การตัดสินว่าโกง และไม่มีผลต่อคะแนน

export interface IntegrityEvent {
  type: string;
  counted: boolean;
}

export type IntegrityLevel = "ok" | "watch" | "review";

export interface ExamIntegrity {
  // ออกจากหน้าจอ = ซ่อนแท็บ + โฟกัสหายนานตั้งแต่ 3 วินาที (เฉพาะที่นับ)
  tabSwitches: number;
  fullscreenExits: number;
  // พยายามคัดลอก พิมพ์ กดคีย์ลัดที่ถูกปิด หรือกดปุ่มจับภาพหน้าจอ
  copyAttempts: number;
  multiScreen: boolean;
  events: number;
  level: IntegrityLevel;
}

// ตั้งแต่ครั้งนี้ขึ้นไปถือว่า "ควรทบทวน"
export const REVIEW_TAB_SWITCHES = 3;

const COPY_TYPES = new Set(["copy_attempt", "shortcut_blocked", "printscreen_key", "print_attempt"]);

export function summarizeIntegrity(events: IntegrityEvent[]): ExamIntegrity | undefined {
  if (!events.length) return undefined;
  let tabSwitches = 0;
  let fullscreenExits = 0;
  let copyAttempts = 0;
  let multiScreen = false;
  for (const e of events) {
    if (e.type === "multi_screen_detected") multiScreen = true;
    if (!e.counted) continue;
    if (e.type === "tab_hidden" || e.type === "window_blur") tabSwitches++;
    else if (e.type === "fullscreen_exit") fullscreenExits++;
    else if (COPY_TYPES.has(e.type)) copyAttempts++;
  }
  const level: IntegrityLevel =
    tabSwitches >= REVIEW_TAB_SWITCHES
      ? "review"
      : tabSwitches > 0 || fullscreenExits > 0 || copyAttempts > 0 || multiScreen
        ? "watch"
        : "ok";
  return { tabSwitches, fullscreenExits, copyAttempts, multiScreen, events: events.length, level };
}

export const INTEGRITY_LABEL: Record<IntegrityLevel, string> = {
  ok: "ปกติ",
  watch: "ควรดู",
  review: "ควรทบทวน",
};
