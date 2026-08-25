import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/catalog",
}));
vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: { user: { name: "admin Test" }, userId: "admin-1", roles: ["admin"] } }),
  signIn: vi.fn(),
}));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: any) => <a href={href} {...props}>{children}</a> }));
vi.mock("@/lib/useEffectiveUserId", () => ({
  useEffectiveUserId: () => ({
    userId: "employee-2", isPreviewing: true,
    selectedEmployee: { userId: "employee-2", userDisplayName: "สมชาย ใจดี" },
  }),
}));
vi.mock("@/components/ui/NavItem", () => ({ NavItem: ({ label }: any) => <span>{label}</span> }));
vi.mock("@/components/ui/NetkaLogo", () => ({ NetkaLogo: () => <span>Netka</span> }));
vi.mock("@/components/ui/NotificationBell", () => ({ NotificationBell: () => null }));
vi.mock("@/components/IdleSessionGuard", () => ({ IdleSessionGuard: () => null }));
vi.mock("@/components/PrivacyNoticeGate", () => ({ PrivacyNoticeGate: () => null }));

import { AppShell } from "./AppShell";

describe("AppShell effective employee context", () => {
  it("shows the same target identity and employee role used by /catalog", () => {
    render(<AppShell><main>Catalog</main></AppShell>);
    expect(screen.getByText("สมชาย ใจดี")).toBeInTheDocument();
    expect(screen.getByText("👤 พนักงาน")).toBeInTheDocument();
    expect(screen.getByText("ดูแทนโดย admin Test")).toBeInTheDocument();
    expect(screen.queryByText("🛠️ แอดมิน")).not.toBeInTheDocument();
  });
});