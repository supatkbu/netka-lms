import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listUsers: vi.fn(),
  listDepartments: vi.fn(),
  listCourses: vi.fn(),
  listMemberships: vi.fn(),
  listPendingDeletions: vi.fn(),
  scheduleDeletion: vi.fn(),
  cancelDeletion: vi.fn(),
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: { user: { name: "Admin One" } } }),
}));

vi.mock("@/lib/api", () => ({
  api: {
    permissions: { listUsers: mocks.listUsers },
    admin: { listAllUserDepartments: mocks.listDepartments, listAllCourses: mocks.listCourses },
    team: { listAllMemberships: mocks.listMemberships },
    bulkImport: {
      listPendingDeletions: mocks.listPendingDeletions,
      scheduleDeletion: mocks.scheduleDeletion,
      cancelDeletion: mocks.cancelDeletion,
    },
  },
}));

vi.mock("@/components/admin/CreateEmployeePanel", () => ({ CreateEmployeePanel: () => <div /> }));
vi.mock("@/components/admin/DepartmentAssignmentPanel", () => ({ DepartmentAssignmentPanel: () => <div /> }));
vi.mock("@/components/admin/SupervisorAssignmentPanel", () => ({ SupervisorAssignmentPanel: () => <div /> }));
vi.mock("@/components/admin/EmployeeGoalPanel", () => ({ EmployeeGoalPanel: () => <div /> }));
vi.mock("@/components/admin/EmployeeIdpPanel", () => ({ EmployeeIdpPanel: () => <div /> }));
vi.mock("@/components/admin/EmployeeFeedbackPanel", () => ({ EmployeeFeedbackPanel: () => <div /> }));
vi.mock("@/components/admin/QuizAttemptCorrectionPanel", () => ({ QuizAttemptCorrectionPanel: () => <div /> }));
vi.mock("@/components/admin/PendingSsoUsersPanel", () => ({ PendingSsoUsersPanel: () => <div /> }));

import AdminUsersPage from "./page";

describe("Admin users deletion menu", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listUsers.mockResolvedValue([
      { userId: "user-1", userDisplayName: "Employee One", roleTier: "employee", enabled: true },
    ]);
    mocks.listDepartments.mockResolvedValue([]);
    mocks.listMemberships.mockResolvedValue([]);
    mocks.listCourses.mockResolvedValue([]);
    mocks.listPendingDeletions.mockResolvedValue([]);
  });

  it("schedules a 15-day deletion from the directory menu", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    mocks.scheduleDeletion.mockResolvedValue({
      userId: "user-1",
      status: "pending",
      requestedAt: "2026-08-28T03:00:00.000Z",
      scheduledFor: "2026-09-12T03:00:00.000Z",
    });

    render(<AdminUsersPage />);
    fireEvent.click(await screen.findByRole("button", { name: "ลบ" }));

    await waitFor(() =>
      expect(mocks.scheduleDeletion).toHaveBeenCalledWith("user-1", {
        changedByDisplayName: "Admin One",
        targetUserDisplayName: "Employee One",
      })
    );
    expect(await screen.findByText(/รอลบ/)).toBeInTheDocument();
    confirm.mockRestore();
  });

  it("shows pending deletion and allows cancellation before the deadline", async () => {
    mocks.listUsers.mockResolvedValue([
      { userId: "user-1", userDisplayName: "Employee One", roleTier: "employee", enabled: false },
    ]);
    mocks.listPendingDeletions.mockResolvedValue([
      {
        userId: "user-1",
        status: "pending",
        requestedAt: "2026-08-28T03:00:00.000Z",
        scheduledFor: "2026-09-12T03:00:00.000Z",
      },
    ]);
    mocks.cancelDeletion.mockResolvedValue({ userId: "user-1", enabled: true, status: "cancelled" });

    render(<AdminUsersPage />);
    fireEvent.click(await screen.findByRole("button", { name: "ยกเลิกการลบ" }));

    await waitFor(() => expect(mocks.cancelDeletion).toHaveBeenCalledWith("user-1", expect.any(Object)));
    expect(await screen.findByRole("button", { name: "ลบ" })).toBeInTheDocument();
  });
});
