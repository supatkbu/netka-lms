import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CertificateApprovalsPage from "./page";

const { pendingApprovals, approve } = vi.hoisted(() => ({
  pendingApprovals: vi.fn(),
  approve: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: any) => <a href={href} {...rest}>{children}</a>,
}));

vi.mock("@/lib/api", () => ({
  api: { certificates: { pendingApprovals, approve } },
}));

const rows = [
  {
    approvalId: "approval-1", userId: "employee-1", userDisplayName: "Employee One",
    courseId: "course-1", courseTitle: "Privacy Concept", eligibleAt: "2026-11-10T03:00:00.000Z", status: "pending",
  },
  {
    approvalId: "approval-2", userId: "employee-2", userDisplayName: "Employee Two",
    courseId: "course-2", courseTitle: "NLG101", eligibleAt: "2026-11-12T03:00:00.000Z", status: "pending",
  },
];

describe("CertificateApprovalsPage (central admin queue)", () => {
  beforeEach(() => {
    pendingApprovals.mockReset().mockResolvedValue(rows);
    approve.mockReset().mockResolvedValue({ certificateId: "cert-1" });
  });

  it("lists every learner waiting for approval with an approve button", async () => {
    render(<CertificateApprovalsPage />);
    expect(await screen.findByText("Employee One")).toBeInTheDocument();
    expect(screen.getByText("Employee Two")).toBeInTheDocument();
    expect(screen.getByText("Privacy Concept")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "อนุมัติและออกใบประกาศ" })).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Employee One" })).toHaveAttribute("href", "/admin/users/employee-1");
  });

  it("approves the chosen row with its own approvalId and removes it from the queue", async () => {
    render(<CertificateApprovalsPage />);
    await screen.findByText("Employee One");
    fireEvent.click(screen.getAllByRole("button", { name: "อนุมัติและออกใบประกาศ" })[0]);
    await waitFor(() => expect(approve).toHaveBeenCalledWith("approval-1"));
    await waitFor(() => expect(screen.queryByText("Employee One")).not.toBeInTheDocument());
    expect(screen.getByText("Employee Two")).toBeInTheDocument();
    expect(approve).toHaveBeenCalledTimes(1);
  });

  it("keeps the row and shows the error when approval fails", async () => {
    approve.mockRejectedValueOnce(new Error("อนุมัติไม่สำเร็จ: ไม่มีสิทธิ์"));
    render(<CertificateApprovalsPage />);
    await screen.findByText("Employee One");
    fireEvent.click(screen.getAllByRole("button", { name: "อนุมัติและออกใบประกาศ" })[0]);
    expect(await screen.findByText("อนุมัติไม่สำเร็จ: ไม่มีสิทธิ์")).toBeInTheDocument();
    expect(screen.getByText("Employee One")).toBeInTheDocument();
  });

  it("filters by employee name or course title", async () => {
    render(<CertificateApprovalsPage />);
    await screen.findByText("Employee One");
    fireEvent.change(screen.getByPlaceholderText("ค้นหาชื่อพนักงานหรือรายวิชา"), { target: { value: "nlg" } });
    expect(screen.queryByText("Employee One")).not.toBeInTheDocument();
    expect(screen.getByText("Employee Two")).toBeInTheDocument();
  });

  it("shows the empty state and the load error", async () => {
    pendingApprovals.mockResolvedValueOnce([]);
    const { unmount } = render(<CertificateApprovalsPage />);
    expect(await screen.findByText("ไม่มีรายการรออนุมัติ")).toBeInTheDocument();
    unmount();

    pendingApprovals.mockRejectedValueOnce(new Error("โหลดไม่ได้"));
    render(<CertificateApprovalsPage />);
    expect(await screen.findByText("โหลดไม่ได้")).toBeInTheDocument();
  });
});
