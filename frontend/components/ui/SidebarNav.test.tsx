import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Layers, ListChecks, ClipboardList } from "lucide-react";

vi.mock("next/link", () => ({ default: ({ href, children, ...props }: any) => <a href={href} {...props}>{children}</a> }));

import { NavGroup, SidebarNav, findActiveHref } from "./SidebarNav";

const GROUPS: NavGroup[] = [
  { items: [{ href: "/admin", label: "ภาพรวมระบบ", icon: ListChecks }] },
  {
    group: "จัดการรายวิชา",
    items: [
      { href: "/admin/courses", label: "รายวิชาทั้งหมด", icon: ListChecks },
      {
        label: "การลงทะเบียน",
        icon: ClipboardList,
        items: [{ href: "/admin/enrollment-requests", label: "อนุมัติคำขอลงทะเบียน", icon: ClipboardList }],
      },
    ],
  },
  { group: "รายงาน", items: [{ href: "/admin/reports", label: "รายงาน / Analytics", icon: Layers }] },
];

describe("SidebarNav", () => {
  beforeEach(() => window.localStorage.clear());

  it("starts collapsed except the section and sub-menu holding the current page", () => {
    render(<SidebarNav groups={GROUPS} activeHref={findActiveHref(GROUPS, "/admin/enrollment-requests/42")} />);
    expect(screen.getByText("ภาพรวมระบบ")).toBeInTheDocument();
    expect(screen.getByText("อนุมัติคำขอลงทะเบียน")).toBeInTheDocument();
    expect(screen.queryByText("รายงาน / Analytics")).not.toBeInTheDocument();
  });

  it("opens and closes a section and remembers the choice", () => {
    const { unmount } = render(<SidebarNav groups={GROUPS} activeHref="/admin" />);
    fireEvent.click(screen.getByRole("button", { name: /รายงาน/ }));
    expect(screen.getByText("รายงาน / Analytics")).toBeInTheDocument();
    unmount();

    render(<SidebarNav groups={GROUPS} activeHref="/admin" />);
    expect(screen.getByText("รายงาน / Analytics")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /รายงาน/ }));
    expect(screen.queryByText("รายงาน / Analytics")).not.toBeInTheDocument();
  });

  it("expands nested sub-menus and toggles everything at once", () => {
    render(<SidebarNav groups={GROUPS} activeHref="/admin" />);
    fireEvent.click(screen.getByRole("button", { name: "ขยายเมนูทั้งหมด" }));
    expect(screen.getByText("อนุมัติคำขอลงทะเบียน")).toBeInTheDocument();
    expect(screen.getByText("รายงาน / Analytics")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "ยุบเมนูทั้งหมด" }));
    expect(screen.queryByText("รายวิชาทั้งหมด")).not.toBeInTheDocument();
  });
});
