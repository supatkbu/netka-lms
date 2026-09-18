import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const setSelected = vi.hoisted(() => vi.fn());
const retryEmployeeList = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/catalog",
}));
vi.mock("next-auth/react", () => ({
  useSession: () => ({
    data: { user: { name: "Admin Test" }, userId: "admin-1", roles: ["admin"] },
  }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: any) => <a href={href} {...props}>{children}</a>,
}));
vi.mock("@/lib/useEffectiveUserId", () => ({
  useEffectiveUserId: () => ({
    userId: "admin-1",
    isPreviewing: false,
    canPreview: true,
    employees: [{ userId: "employee-2", userDisplayName: "Employee Two" }],
    selected: null,
    setSelected,
    retryEmployeeList,
    employeeListLoading: false,
    employeeListError: null,
    selectedEmployee: null,
    previewContext: null,
  }),
}));
vi.mock("@/components/ui/NavItem", () => ({
  NavItem: ({ label }: any) => <span>{label}</span>,
}));
vi.mock("@/components/ui/NetkaLogo", () => ({ NetkaLogo: () => <span>Netka</span> }));
vi.mock("@/components/ui/NotificationBell", () => ({ NotificationBell: () => null }));
vi.mock("@/components/IdleSessionGuard", () => ({ IdleSessionGuard: () => null }));
vi.mock("@/components/PresenceHeartbeat", () => ({ PresenceHeartbeat: () => null }));
vi.mock("@/components/PrivacyNoticeGate", () => ({ PrivacyNoticeGate: () => null }));

import { AppShell } from "./AppShell";

describe("AppShell admin learner mode", () => {
  it("shows an explicit View As entry point while keeping the admin in their own learner context", () => {
    render(<AppShell><main>Catalog</main></AppShell>);

    const viewAsButton = screen.getByRole("button", { name: "ดูแทนพนักงาน" });
    expect(viewAsButton).not.toHaveClass("hidden");

    fireEvent.click(viewAsButton);
    expect(setSelected).toHaveBeenCalledWith("employee-2");
  });
});
