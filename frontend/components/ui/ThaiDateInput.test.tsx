import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ThaiDateInput, formatThaiDate } from "./ThaiDateInput";

describe("formatThaiDate", () => {
  it("shows dd/mm/yyyy in the Buddhist era, without a timezone shift", () => {
    expect(formatThaiDate("2026-10-19")).toBe("19/10/2569");
    expect(formatThaiDate("2026-01-01")).toBe("01/01/2569");
  });
  it("returns an empty string for empty or invalid input", () => {
    expect(formatThaiDate("")).toBe("");
    expect(formatThaiDate(undefined)).toBe("");
    expect(formatThaiDate("not-a-date")).toBe("");
  });
});

describe("ThaiDateInput", () => {
  it("opens the native picker from the visible calendar button", () => {
    const showPicker = vi.fn();
    Object.defineProperty(HTMLInputElement.prototype, "showPicker", {
      configurable: true,
      value: showPicker,
    });

    render(<ThaiDateInput aria-label="วันครบกำหนด" value="" onChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "เปิดปฏิทิน" }));

    expect(showPicker).toHaveBeenCalledOnce();
    expect(screen.getByLabelText("วันครบกำหนด")).toHaveFocus();
  });

  it("displays the Thai-format date while keeping an ISO value on the real input", () => {
    render(<ThaiDateInput aria-label="วันเริ่ม" value="2026-10-19" onChange={() => {}} />);
    expect(screen.getByText("19/10/2569")).toBeInTheDocument();
    expect((screen.getByLabelText("วันเริ่ม") as HTMLInputElement).value).toBe("2026-10-19");
  });

  it("shows a Thai placeholder when empty and passes changes through as ISO strings", () => {
    const onChange = vi.fn();
    render(<ThaiDateInput aria-label="วันสิ้นสุด" value="" onChange={(e) => onChange(e.target.value)} />);
    expect(screen.getByText("วว/ดด/ปปปป")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("วันสิ้นสุด"), { target: { value: "2026-12-31" } });
    expect(onChange).toHaveBeenCalledWith("2026-12-31");
  });
});
