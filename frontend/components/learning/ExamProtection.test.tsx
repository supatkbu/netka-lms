import { act, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExamProtection } from "./ExamProtection";

describe("ExamProtection (light)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("แสดงลายน้ำเมื่อเปิดใช้ และไม่แสดงเมื่อปิด", () => {
    const { rerender } = render(<ExamProtection active={false} label="สมชาย" onEvent={vi.fn()} />);
    expect(screen.queryByTestId("exam-watermark")).toBeNull();
    rerender(<ExamProtection active label="สมชาย" onEvent={vi.fn()} />);
    expect(screen.getByTestId("exam-watermark")).toBeTruthy();
  });

  it("บล็อกและรายงานการคัดลอก คลิกขวา และคีย์ลัด", () => {
    const onEvent = vi.fn();
    render(<ExamProtection active label="x" onEvent={onEvent} />);
    const copy = new Event("copy", { cancelable: true });
    document.dispatchEvent(copy);
    expect(copy.defaultPrevented).toBe(true);
    const ctx = new Event("contextmenu", { cancelable: true });
    document.dispatchEvent(ctx);
    expect(ctx.defaultPrevented).toBe(true);
    fireEvent.keyDown(document, { key: "p", ctrlKey: true });
    const types = onEvent.mock.calls.map((c) => c[0].type);
    expect(types).toEqual(["copy_attempt", "context_menu", "shortcut_blocked"]);
  });

  it("ไม่บล็อกคีย์ลัดเมื่อพิมพ์ในช่องกรอกข้อความ", () => {
    const onEvent = vi.fn();
    render(
      <>
        <input data-testid="f" />
        <ExamProtection active label="x" onEvent={onEvent} />
      </>
    );
    fireEvent.keyDown(screen.getByTestId("f"), { key: "c", ctrlKey: true });
    expect(onEvent).not.toHaveBeenCalled();
  });

  it("blur สั้นกว่า 3 วินาทีไม่นับ แต่ blur นานกว่านั้นนับ", () => {
    const onEvent = vi.fn();
    render(<ExamProtection active label="x" onEvent={onEvent} />);
    act(() => {
      window.dispatchEvent(new Event("blur"));
      vi.advanceTimersByTime(1000);
      window.dispatchEvent(new Event("focus"));
    });
    act(() => {
      window.dispatchEvent(new Event("blur"));
      vi.advanceTimersByTime(5000);
      window.dispatchEvent(new Event("focus"));
    });
    const blurs = onEvent.mock.calls.map((c) => c[0]).filter((e) => e.type === "window_blur");
    expect(blurs.map((b) => b.counted)).toEqual([false, true]);
  });

  it("การซ่อนแท็บนับเสมอ และ blur ที่ติดกันไม่ถูกนับซ้ำ", () => {
    const onEvent = vi.fn();
    render(<ExamProtection active label="x" onEvent={onEvent} />);
    const setHidden = (v: boolean) =>
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (v ? "hidden" : "visible") });
    act(() => {
      window.dispatchEvent(new Event("blur"));
      setHidden(true);
      document.dispatchEvent(new Event("visibilitychange"));
      vi.advanceTimersByTime(6000);
      setHidden(false);
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("focus"));
    });
    const events = onEvent.mock.calls.map((c) => c[0]);
    expect(events.find((e) => e.type === "tab_hidden")?.counted).toBe(true);
    expect(events.find((e) => e.type === "window_blur")?.counted).toBe(false);
  });

  it("แสดงจำนวนครั้งที่ออกจากหน้าสอบให้ผู้สอบเห็น", () => {
    render(<ExamProtection active label="x" onEvent={vi.fn()} />);
    expect(screen.getByTestId("exam-monitor").textContent).toContain("ออกจากหน้าสอบ 0 ครั้ง");
    const setHidden = (v: boolean) =>
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (v ? "hidden" : "visible") });
    act(() => {
      setHidden(true);
      document.dispatchEvent(new Event("visibilitychange"));
      setHidden(false);
      document.dispatchEvent(new Event("visibilitychange"));
      setHidden(true);
      document.dispatchEvent(new Event("visibilitychange"));
      setHidden(false);
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(screen.getByTestId("exam-monitor").textContent).toContain("ออกจากหน้าสอบ 2 ครั้ง");
  });

  it("ไม่ดักเหตุการณ์ใดเมื่อปิดใช้งาน", () => {
    const onEvent = vi.fn();
    render(<ExamProtection active={false} label="x" onEvent={onEvent} />);
    const copy = new Event("copy", { cancelable: true });
    document.dispatchEvent(copy);
    expect(copy.defaultPrevented).toBe(false);
    expect(onEvent).not.toHaveBeenCalled();
  });
});

describe("ExamProtection (full)", () => {
  const setFs = (enabled: boolean) => {
    Object.defineProperty(document, "fullscreenEnabled", { configurable: true, get: () => enabled });
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => null });
  };
  afterEach(() => {
    setFs(false);
    Object.defineProperty(window.screen, "isExtended", { configurable: true, value: undefined });
  });

  it("ระดับเต็มแสดงหน้าให้เข้าเต็มจอเมื่อเบราว์เซอร์รองรับ", () => {
    setFs(true);
    render(<ExamProtection active level="full" label="x" onEvent={vi.fn()} />);
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });

  it("ระดับเต็มไม่บังคับเมื่อเบราว์เซอร์ไม่รองรับเต็มจอ", () => {
    setFs(false);
    render(<ExamProtection active level="full" label="x" onEvent={vi.fn()} />);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("ระดับเบาไม่ขึ้นหน้าเต็มจอ แม้เบราว์เซอร์รองรับ", () => {
    setFs(true);
    render(<ExamProtection active level="light" label="x" onEvent={vi.fn()} />);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("รายงานเมื่อพบการต่อหลายจอ", () => {
    setFs(false);
    Object.defineProperty(window.screen, "isExtended", { configurable: true, value: true });
    const onEvent = vi.fn();
    render(<ExamProtection active level="full" label="x" onEvent={onEvent} />);
    expect(onEvent.mock.calls.map((c) => c[0].type)).toContain("multi_screen_detected");
  });

  it("แสดงข้อความตรวจพบการต่อหลายจอให้ผู้สอบเห็น", () => {
    setFs(false);
    Object.defineProperty(window.screen, "isExtended", { configurable: true, value: true });
    render(<ExamProtection active level="full" label="x" onEvent={vi.fn()} />);
    expect(screen.getByTestId("exam-monitor").textContent).toContain("ตรวจพบการต่อหลายจอ");
  });

  it("ข้อความต่อหลายจอหายเมื่อถอดจอ แต่บันทึกเหตุการณ์ยังอยู่", () => {
    setFs(false);
    const listeners: Array<() => void> = [];
    const fakeScreen = {
      isExtended: true,
      addEventListener: (_: string, fn: () => void) => listeners.push(fn),
      removeEventListener: () => {},
    };
    const orig = window.screen;
    Object.defineProperty(window, "screen", { configurable: true, value: fakeScreen });
    try {
      const onEvent = vi.fn();
      render(<ExamProtection active level="full" label="x" onEvent={onEvent} />);
      expect(screen.getByTestId("exam-monitor").textContent).toContain("ตรวจพบการต่อหลายจอ");
      act(() => {
        fakeScreen.isExtended = false;
        listeners.forEach((fn) => fn());
      });
      expect(screen.getByTestId("exam-monitor").textContent).toContain("ไม่พบการต่อหลายจอ");
      expect(onEvent.mock.calls.map((c) => c[0].type)).toContain("multi_screen_detected");
    } finally {
      Object.defineProperty(window, "screen", { configurable: true, value: orig });
    }
  });

  it("ข้อความต่อหลายจอหายแม้เบราว์เซอร์ไม่ส่งสัญญาณจอเปลี่ยน (อ่านสถานะซ้ำเป็นรอบ)", () => {
    vi.useFakeTimers();
    setFs(false);
    Object.defineProperty(window.screen, "isExtended", { configurable: true, writable: true, value: true });
    render(<ExamProtection active level="full" label="x" onEvent={vi.fn()} />);
    expect(screen.getByTestId("exam-monitor").textContent).toContain("ตรวจพบการต่อหลายจอ");
    act(() => {
      Object.defineProperty(window.screen, "isExtended", { configurable: true, writable: true, value: false });
      vi.advanceTimersByTime(2100);
    });
    expect(screen.getByTestId("exam-monitor").textContent).toContain("ไม่พบการต่อหลายจอ");
    vi.useRealTimers();
  });

  it("แสดงว่าไม่พบการต่อหลายจอเมื่อมีจอเดียว", () => {
    setFs(false);
    render(<ExamProtection active level="full" label="x" onEvent={vi.fn()} />);
    expect(screen.getByTestId("exam-monitor").textContent).toContain("ไม่พบการต่อหลายจอ");
  });
});
