import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import CertificatesPage from "./page";

const mocks = {
  // previewContext explicitly typed as the union (not left to infer as the
  // literal `null` from this initial value) — the second test below
  // reassigns it to a real object, which `tsc` (run as part of `npm run
  // build`, see next.config.js) rejects otherwise as assigning a non-null
  // object to a `null`-only inferred type.
  effective: {
    userId: "admin-1", isPreviewing: false, employees: [] as unknown[], selected: null as string | null,
    // Typed as the plain function shape (not left to infer as vi.fn()'s
    // Mock type) — the third test below reassigns this to a bare `() => {}`,
    // which isn't assignable to a Mock's much larger interface.
    setSelected: vi.fn() as (id: string | null) => void,
    previewContext: null as { viewerName: string; subjectName: string; subjectRoleLabel: string } | null,
  },
  mine: vi.fn().mockResolvedValue([]),
  preview: vi.fn().mockResolvedValue([]),
};

vi.mock("@/lib/useEffectiveUserId", () => ({ useEffectiveUserId: () => mocks.effective }));
vi.mock("@/components/CertificateCard", () => ({ default: () => <div>certificate</div> }));
vi.mock("@/lib/api", () => ({
  api: {
    certificates: { mine: (...args: unknown[]) => mocks.mine(...args), forPreview: (...args: unknown[]) => mocks.preview(...args), downloadPdf: vi.fn() },
    enrollments: { mine: vi.fn().mockResolvedValue([]) },
    courses: { list: vi.fn().mockResolvedValue([]) },
    quizAttempts: { results: vi.fn().mockResolvedValue([]), downloadResultsPdf: vi.fn() },
  },
}));

describe("CertificatesPage effective user context", () => {
  it("uses the signed-in user route and first-person copy in normal mode", async () => {
    render(<CertificatesPage />);
    expect(await screen.findByRole("heading", { name: "ใบประกาศนียบัตรของฉัน" })).toBeInTheDocument();
    expect(screen.getByText(/ยังไม่มีใบประกาศนียบัตร/)).toBeInTheDocument();
    expect(mocks.mine).toHaveBeenCalled();
    expect(mocks.preview).not.toHaveBeenCalled();
  });

  it("uses the selected employee route and never calls the previewed record 'mine'", async () => {
    mocks.effective = { ...mocks.effective, userId: "employee-2", isPreviewing: true, previewContext: { viewerName: "Admin Test", subjectName: "สุพัฒน์ แตงอ่อน", subjectRoleLabel: "พนักงาน" } };
    render(<CertificatesPage />);
    expect(await screen.findByRole("heading", { name: "ใบประกาศนียบัตรของ สุพัฒน์ แตงอ่อน" })).toBeInTheDocument();
    expect(screen.getByText(/สุพัฒน์ แตงอ่อน ยังไม่มีใบประกาศนียบัตร/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ดูรายวิชาของผู้ใช้นี้" })).toHaveAttribute("href", "/catalog");
    expect(mocks.preview).toHaveBeenCalledWith("employee-2");
  });

  it("shows a distinct error banner with a retry action when the load fails, never the empty-state copy", async () => {
    mocks.effective = { userId: "admin-1", isPreviewing: false, employees: [], selected: null, setSelected: () => {}, previewContext: null };
    mocks.mine.mockRejectedValueOnce(new Error("network down"));
    render(<CertificatesPage />);

    expect(await screen.findByText("ไม่สามารถโหลดข้อมูลใบประกาศนียบัตรได้ กรุณาลองใหม่")).toBeInTheDocument();
    expect(screen.queryByText(/ยังไม่มีใบประกาศนียบัตร/)).not.toBeInTheDocument();

    mocks.mine.mockResolvedValueOnce([]);
    screen.getByRole("button", { name: "ลองใหม่" }).click();

    expect(await screen.findByText(/ยังไม่มีใบประกาศนียบัตร/)).toBeInTheDocument();
    expect(screen.queryByText("ไม่สามารถโหลดข้อมูลใบประกาศนียบัตรได้ กรุณาลองใหม่")).not.toBeInTheDocument();
  });
});