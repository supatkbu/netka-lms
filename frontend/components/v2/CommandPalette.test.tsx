import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import axe from "axe-core";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
const listAllCourses = vi.fn();
const listUsers = vi.fn();
vi.mock("@/lib/api", () => ({ api: { admin: { listAllCourses: () => listAllCourses() }, permissions: { listUsers: () => listUsers() } } }));

import { CommandPalette } from "./CommandPalette";

const menu = [
  { label: "รายวิชา", href: "/admin/courses", group: "หลักสูตร" },
  { label: "ผู้ใช้และองค์กร", href: "/admin/users", group: "คนและสิทธิ์" },
];

const openWithKeyboard = () => fireEvent.keyDown(document, { key: "k", ctrlKey: true });

describe("CommandPalette", () => {
  beforeEach(() => {
    push.mockReset();
    listAllCourses.mockReset().mockResolvedValue([{ courseId: "1", code: "NDPP100", title: "Privacy Foundation" }]);
    listUsers.mockReset().mockResolvedValue([{ userId: "u1", userDisplayName: "Khatawut Thongyoy", roleTier: "admin", roles: ["admin"], enabled: true, online: false }]);
  });

  it("is closed until Ctrl+K, lists the menu first, and closes on Escape", async () => {
    render(<CommandPalette menu={menu} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    openWithKeyboard();
    expect(screen.getByRole("dialog", { name: "ค้นหา" })).toBeTruthy();
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([expect.stringContaining("รายวิชา"), expect.stringContaining("ผู้ใช้และองค์กร")]);
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("finds a person and goes to the users page with the name as the search", async () => {
    render(<CommandPalette menu={menu} />);
    openWithKeyboard();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "khata" } });
    await waitFor(() => expect(screen.getByRole("option", { name: /Khatawut Thongyoy/ })).toBeTruthy());
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/admin/users?q=Khatawut%20Thongyoy");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("moves with the arrow keys and opens a course with its code", async () => {
    render(<CommandPalette menu={menu} />);
    openWithKeyboard();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "ndpp" } });
    await waitFor(() => expect(screen.getByRole("option", { name: /NDPP100/ })).toBeTruthy());
    const box = screen.getByRole("combobox");
    expect(box.getAttribute("aria-activedescendant")).toBe("v2-palette-c:1");
    fireEvent.keyDown(box, { key: "ArrowDown" }); // only one result: stays on it
    fireEvent.keyDown(box, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/admin/courses?q=NDPP100");
  });

  it("still searches the menu when the people and course lists fail to load", async () => {
    listAllCourses.mockReset().mockRejectedValue(new Error("x"));
    listUsers.mockReset().mockRejectedValue(new Error("y"));
    render(<CommandPalette menu={menu} />);
    openWithKeyboard();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("ค้นหาได้เฉพาะเมนู"));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "ผู้ใช้" } });
    expect(screen.getByRole("option", { name: /ผู้ใช้และองค์กร/ })).toBeTruthy();
  });

  it("has no detectable accessibility violations when open", async () => {
    const { baseElement } = render(<CommandPalette menu={menu} />);
    openWithKeyboard();
    await waitFor(() => expect(listUsers).toHaveBeenCalled());
    const result = await axe.run(baseElement, { rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });
});
