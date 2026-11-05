import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ pathname: "/catalog" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => nav.pathname,
}));
vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: { user: { name: "admin Test" }, userId: "admin-1", roles: ["admin"] } }),
  signIn: vi.fn(),
}));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: any) => <a href={href} {...props}>{children}</a> }));
vi.mock("@/lib/useEffectiveUserId", () => ({
  useEffectiveUserId: () => ({
    userId: "employee-2", isPreviewing: true,
    employees: [{ userId: "employee-2", userDisplayName: "สมชาย ใจดี" }],
    selected: "employee-2",
    setSelected: vi.fn(),
    selectedEmployee: { userId: "employee-2", userDisplayName: "สมชาย ใจดี" },
    previewContext: { viewerName: "Admin Test", subjectName: "สมชาย ใจดี", subjectRoleLabel: "พนักงาน" },
  }),
}));
vi.mock("@/components/ui/NavItem", () => ({ NavItem: ({ label }: any) => <span>{label}</span> }));
vi.mock("@/components/ui/NetkaLogo", () => ({ NetkaLogo: () => <span>Netka</span> }));
vi.mock("@/components/ui/NotificationBell", () => ({ NotificationBell: ({ userId, ownerName }: any) => <span>{`notifications:${userId}:${ownerName}`}</span> }));
vi.mock("@/components/IdleSessionGuard", () => ({ IdleSessionGuard: () => null }));
vi.mock("@/components/PrivacyNoticeGate", () => ({ PrivacyNoticeGate: () => null }));

import { AppShell } from "./AppShell";

describe("AppShell effective employee context", () => {
  it("shows the same target identity and employee role used by /catalog", () => {
    render(<AppShell><main>Catalog</main></AppShell>);
    expect(screen.getByText("สมชาย ใจดี")).toBeInTheDocument();
    expect(screen.getByText("👤 พนักงาน")).toBeInTheDocument();
    expect(screen.getByText("ผู้ถูกดูแทน")).toBeInTheDocument();
    expect(screen.getByText("ผู้ดูแทน: Admin Test · บทบาทแอดมิน")).toBeInTheDocument();
    expect(screen.getByText("notifications:admin-1:admin Test")).toBeInTheDocument();
    expect(screen.queryByText("🛠️ แอดมิน")).not.toBeInTheDocument();
  });
});

describe("AppShell impersonation banner", () => {
  // Regression coverage for moving <EmployeePreviewBanner> out of
  // certificates/dashboard/catalog and into this single shared layout —
  // it must now appear for ANY page rendered as `children` while
  // previewing, not just the handful of pages that used to remember to
  // render it themselves (settings/account never did, which was the bug).
  it("renders the banner for arbitrary page content, since it's owned by the layout now, not the page", () => {
    render(
      <AppShell>
        <main>Settings account page content</main>
      </AppShell>
    );
    expect(screen.getByText("Admin Test กำลังดูแทน สมชาย ใจดี · บทบาทพนักงาน")).toBeInTheDocument();
    expect(screen.getByText("Settings account page content")).toBeInTheDocument();
  });
});

describe("AppShell header search", () => {
  it("clears the typed search text when the user moves to another page", () => {
    nav.pathname = "/catalog";
    const { rerender } = render(<AppShell><main>x</main></AppShell>);
    const box = screen.getByPlaceholderText(/ค้นหารายวิชา/) as HTMLInputElement;
    fireEvent.change(box, { target: { value: "NDPP100" } });
    expect(box.value).toBe("NDPP100");
    nav.pathname = "/dashboard";
    rerender(<AppShell><main>x</main></AppShell>);
    expect((screen.getByPlaceholderText(/ค้นหารายวิชา/) as HTMLInputElement).value).toBe("");
  });
});
