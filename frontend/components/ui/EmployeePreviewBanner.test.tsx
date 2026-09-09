import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EmployeePreviewBanner } from "./EmployeePreviewBanner";

const previewContext = { viewerName: "Admin Test", subjectName: "สมชาย ใจดี", subjectRoleLabel: "พนักงาน" };

const employees = [
  { userId: "u1", userDisplayName: "สมชาย ใจดี", position: "Engineer" },
  { userId: "u2", userDisplayName: "สมหญิง จริงใจ", position: "Analyst" },
];

describe("EmployeePreviewBanner", () => {
  it("shows only the selected employee until the searchable picker is opened", () => {
    render(<EmployeePreviewBanner employees={employees} selected="u1" onChange={vi.fn()} previewContext={previewContext} onExit={vi.fn()} />);
    expect(screen.getByText("Admin Test กำลังดูแทน สมชาย ใจดี · บทบาทพนักงาน")).toBeInTheDocument();
    expect(screen.queryByText("สมหญิง จริงใจ")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "เปลี่ยนพนักงานที่กำลังดูแทน" }));
    fireEvent.change(screen.getByPlaceholderText("ค้นหาชื่อหรือตำแหน่ง"), { target: { value: "Analyst" } });
    expect(screen.getByRole("option", { name: /สมหญิง จริงใจ/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /สมชาย ใจดี/ })).not.toBeInTheDocument();
  });

  it("changes exactly one employee and exits preview mode", () => {
    const onChange = vi.fn();
    const onExit = vi.fn();
    render(<EmployeePreviewBanner employees={employees} selected="u1" onChange={onChange} previewContext={previewContext} onExit={onExit} />);
    fireEvent.click(screen.getByRole("button", { name: "เปลี่ยนพนักงานที่กำลังดูแทน" }));
    fireEvent.click(screen.getByRole("option", { name: /สมหญิง จริงใจ/ }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("u2");
    fireEvent.click(screen.getByRole("button", { name: "ออกจากโหมดดูแทน" }));
    expect(onExit).toHaveBeenCalledTimes(1);
  });
});
