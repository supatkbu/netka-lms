import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExamProgress } from "./ExamProgress";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("ExamProgress", () => {
  it("แสดงข้อปัจจุบันและแถบความคืบหน้า โดยไม่มีแถบเวลาถ้าไม่ตั้งเวลาต่อข้อ", () => {
    render(<ExamProgress index={2} total={10} onTimeout={vi.fn()} />);
    expect(screen.getByTestId("exam-progress").textContent).toContain("ข้อ 3 / 10");
    expect(screen.queryByTestId("exam-time-bar")).toBeNull();
  });

  it("แสดงเวลาที่เหลือต่อข้อ และเรียก onTimeout หนึ่งครั้งเมื่อหมดเวลา", () => {
    const onTimeout = vi.fn();
    render(<ExamProgress index={0} total={5} secondsPerQuestion={10} onTimeout={onTimeout} />);
    expect(screen.getByTestId("exam-question-time").textContent).toContain("เหลือ 10 วินาที");
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(screen.getByTestId("exam-question-time").textContent).toContain("เหลือ 6 วินาที");
    expect(onTimeout).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(7000);
    });
    expect(onTimeout).toHaveBeenCalledTimes(1);
    expect(onTimeout).toHaveBeenCalledWith(10);
  });

  it("เปลี่ยนข้อแล้วเริ่มนับเวลาใหม่", () => {
    const onTimeout = vi.fn();
    const { rerender } = render(<ExamProgress index={0} total={5} secondsPerQuestion={10} onTimeout={onTimeout} />);
    act(() => {
      vi.advanceTimersByTime(8000);
    });
    rerender(<ExamProgress index={1} total={5} secondsPerQuestion={10} onTimeout={onTimeout} />);
    expect(screen.getByTestId("exam-question-time").textContent).toContain("เหลือ 10 วินาที");
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(onTimeout).not.toHaveBeenCalled();
  });
});
