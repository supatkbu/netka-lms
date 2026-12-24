import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Regression coverage for the impersonation bug: this page used to read
// session?.userId directly instead of calling useEffectiveUserId(), so
// while an admin previewed an employee, the department/external-learning/
// notification cards silently loaded and mutated the ADMIN's own data
// instead of the employee being viewed (see AGENTS.md task background).
const mocks = vi.hoisted(() => ({
  getUserDepartment: vi.fn(),
  getSummary: vi.fn(),
  getPreferences: vi.fn(),
  updatePreferences: vi.fn(),
  systemSettingsGet: vi.fn(),
  effective: {
    userId: "admin-1",
    isPreviewing: false,
    previewContext: null as { viewerName: string; subjectName: string; subjectRoleLabel: string } | null,
  },
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: { user: { name: "Admin Test", email: "admin@netka.test" }, userId: "admin-1", roles: ["admin"] } }),
}));
vi.mock("@/lib/useEffectiveUserId", () => ({ useEffectiveUserId: () => mocks.effective }));
vi.mock("@/lib/api", () => ({
  api: {
    admin: { getUserDepartment: (...args: unknown[]) => mocks.getUserDepartment(...args) },
    profile: { getSummary: (...args: unknown[]) => mocks.getSummary(...args) },
    notifications: {
      getPreferences: (...args: unknown[]) => mocks.getPreferences(...args),
      updatePreferences: (...args: unknown[]) => mocks.updatePreferences(...args),
    },
    systemSettings: { get: () => mocks.systemSettingsGet(), myLogin: () => Promise.resolve({ identityProviders: [], hasPassword: true }) },
  },
}));
// Stubbed so this test asserts on the real prop it receives (the id this
// page decided to key the card off) rather than its own internal fetch —
// ExternalLearningCard's own data-fetching is covered by its own tests.
vi.mock("@/components/settings/ExternalLearningCard", () => ({
  ExternalLearningCard: ({ userId }: { userId: string }) => <div>external-learning-card:{userId}</div>,
}));
// AccountSecurityCard's own Keycloak-deep-link behavior is covered by its
// own component test — stubbed here so this file only asserts this page's
// job: that it's rendered at all (decision #2: security section always
// mounts, regardless of preview state) and always with the real admin's
// accountConsoleUrl (not something derived from the impersonated user).
vi.mock("@/components/settings/AccountSecurityCard", () => ({
  AccountSecurityCard: () => <div>account-security-card</div>,
}));

import AccountSettingsPage from "./page";

describe("AccountSettingsPage effective user context", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(mocks.effective, { userId: "admin-1", isPreviewing: false, previewContext: null });
    mocks.systemSettingsGet.mockResolvedValue({ otpSetupEnabled: true });
    // Distinct per-userId responses so a test can prove the UI reflects
    // whichever id was actually requested, not a coincidentally-shared mock.
    mocks.getUserDepartment.mockImplementation((userId: string) =>
      Promise.resolve(
        userId === "admin-1"
          ? { userId, department: "ฝ่ายไอที (แอดมิน)", position: "ผู้ดูแลระบบ" }
          : { userId, department: "ฝ่ายขาย", position: "พนักงานขาย" }
      )
    );
    mocks.getSummary.mockImplementation((userId: string) =>
      Promise.resolve({ teamInfo: { managerDisplayName: userId === "admin-1" ? "หัวหน้าแอดมิน" : "หัวหน้าฝ่ายขาย" } })
    );
    mocks.getPreferences.mockResolvedValue({ newCourseAssigned: true, discussionReply: true });
  });

  it("loads the admin's own data cards when not previewing, with no admin-account notice", async () => {
    render(<AccountSettingsPage />);
    expect(await screen.findByText("external-learning-card:admin-1")).toBeInTheDocument();
    expect(mocks.getUserDepartment).toHaveBeenCalledWith("admin-1");
    expect(mocks.getSummary).toHaveBeenCalledWith("admin-1");
    expect(mocks.getPreferences).toHaveBeenCalledWith("admin-1");
    expect(await screen.findByText("ฝ่ายไอที (แอดมิน)")).toBeInTheDocument();
    expect(screen.queryByText(/บัญชีแอดมิน/)).not.toBeInTheDocument();
    expect(screen.getByText("account-security-card")).toBeInTheDocument();
  });

  it("loads the impersonated employee's data cards while previewing, and shows the admin-account notice", async () => {
    Object.assign(mocks.effective, {
      userId: "employee-2",
      isPreviewing: true,
      previewContext: { viewerName: "Admin Test", subjectName: "สมชาย ใจดี", subjectRoleLabel: "พนักงาน" },
    });
    render(<AccountSettingsPage />);

    expect(await screen.findByText("external-learning-card:employee-2")).toBeInTheDocument();
    expect(mocks.getUserDepartment).toHaveBeenCalledWith("employee-2");
    expect(mocks.getUserDepartment).not.toHaveBeenCalledWith("admin-1");
    expect(mocks.getSummary).toHaveBeenCalledWith("employee-2");
    expect(mocks.getPreferences).toHaveBeenCalledWith("employee-2");

    // The card shows the impersonated employee's real department, not the
    // admin's own — this is the actual bug: before the fix these two lines
    // would both resolve to the admin's data ("ฝ่ายไอที (แอดมิน)").
    expect(await screen.findByText("ฝ่ายขาย")).toBeInTheDocument();
    expect(screen.queryByText("ฝ่ายไอที (แอดมิน)")).not.toBeInTheDocument();

    // Decision #2: the security section notice appears and is explicit
    // about still representing the admin's own account, not the employee's.
    expect(screen.getByText(/บัญชีแอดมิน "Admin Test"/)).toBeInTheDocument();
    expect(screen.getByText(/ไม่ใช่บัญชีของ "สมชาย ใจดี"/)).toBeInTheDocument();
    expect(screen.getByText("account-security-card")).toBeInTheDocument();

    // The top identity block still reflects the real logged-in admin
    // session, never the impersonated employee.
    expect(screen.getByText("Admin Test")).toBeInTheDocument();
    expect(screen.getByText("admin@netka.test")).toBeInTheDocument();
  });
});
