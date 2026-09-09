import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  forUser: vi.fn(),
  markRead: vi.fn(),
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: { user: { name: "Admin Test" }, userId: "admin-1", roles: ["admin"] } }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/api", () => ({
  api: { notifications: { forUser: mocks.forUser, markRead: mocks.markRead } },
}));

import { NotificationBell } from "./NotificationBell";

describe("NotificationBell accessibility", () => {
  it("labels the real notification count and keeps the visual badge out of the screen-reader name", async () => {
    mocks.forUser.mockResolvedValue({ items: [], unreadCount: 3 });
    render(<NotificationBell userId="admin-1" ownerName="Admin Test" />);

    const button = await screen.findByRole("button", { name: "การแจ้งเตือนของ Admin Test 3 รายการที่ยังไม่ได้อ่าน" });
    expect(mocks.forUser).toHaveBeenCalledWith("admin-1");
    expect(screen.getByText("3")).toHaveAttribute("aria-hidden", "true");

    button.focus();
    expect(button).toHaveFocus();
    fireEvent.click(button);
    expect(await screen.findByText("การแจ้งเตือนของ Admin Test")).toBeInTheDocument();
    await waitFor(() => expect(button).toHaveAttribute("aria-expanded", "true"));
  });

  it("does not render a badge when the API reports no unread notifications", async () => {
    mocks.forUser.mockResolvedValue({ items: [], unreadCount: 0 });
    render(<NotificationBell userId="admin-1" ownerName="Admin Test" />);
    await screen.findByRole("button", { name: "การแจ้งเตือนของ Admin Test ไม่มีรายการที่ยังไม่ได้อ่าน" });
    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });
});