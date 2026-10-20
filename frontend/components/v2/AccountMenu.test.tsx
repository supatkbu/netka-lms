import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccountMenu } from "./AccountMenu";

const views = [
  { role: "employee" as const, href: "/dashboard", label: "พนักงาน" },
  { role: "admin" as const, href: "/admin", label: "แอดมิน" },
];

describe("AccountMenu", () => {
  beforeEach(() => document.documentElement.classList.add("ui-v2"));

  it("shows the current view and switches views from the menu, not from header buttons", () => {
    render(<AccountMenu name="สมชาย" activeRole="admin" views={views} onLogout={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /บัญชีของ สมชาย/ }));
    expect(screen.getByText("มุมมอง: แอดมิน")).toBeTruthy();
    expect(screen.getByRole("menuitemradio", { name: "พนักงาน" }).getAttribute("href")).toBe("/dashboard");
  });

  it("lets anyone go back to the old look with one click", () => {
    render(<AccountMenu name="สมชาย" activeRole="admin" views={views} onLogout={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /บัญชีของ สมชาย/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "กลับไปหน้าตาเดิม" }));
    expect(document.documentElement.classList.contains("ui-v2")).toBe(false);
    expect(localStorage.getItem("netka-ui-v2")).toBe("v1");
  });

  it("logs out through the callback", () => {
    const onLogout = vi.fn();
    render(<AccountMenu name="สมชาย" activeRole="admin" views={views} onLogout={onLogout} />);
    fireEvent.click(screen.getByRole("button", { name: /บัญชีของ สมชาย/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "ออกจากระบบ" }));
    expect(onLogout).toHaveBeenCalled();
  });
});
