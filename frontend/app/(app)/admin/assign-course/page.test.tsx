import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminAssignCoursePage from "./page";

const { updateDueDate, assignCourse } = vi.hoisted(() => ({
  updateDueDate: vi.fn(),
  assignCourse: vi.fn(),
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: { userId: "admin-1", user: { name: "Admin One" } } }),
}));

vi.mock("@/lib/api", () => ({
  DEPARTMENTS: ["Project Delivery"],
  api: {
    courses: { list: vi.fn().mockResolvedValue([{ courseId: "course-1", code: "C1", title: "Course One" }]) },
    permissions: { listUsers: vi.fn().mockResolvedValue([{ userId: "employee-1", userDisplayName: "Employee One", roleTier: "employee" }]) },
    roleTiers: { list: vi.fn().mockResolvedValue([]) },
    enrollments: {
      assignedByMe: vi.fn().mockResolvedValue([{
        enrollmentId: "enrollment-1", userId: "employee-1", courseId: "course-1",
        type: "assigned", status: "in-progress", dueDate: "2026-11-11",
        assignmentId: "assignment-1", assignmentType: "mandatory",
      }]),
      updateDueDate,
    },
    manager: { assignCourse, deleteAssignment: vi.fn() },
  },
}));

vi.mock("@/lib/course-name", () => ({ courseLabel: (course: any) => `${course.code} — ${course.title}` }));
vi.mock("@/components/ui/Pill", () => ({ Pill: ({ children }: any) => <span>{children}</span> }));

describe("AdminAssignCoursePage due dates", () => {
  beforeEach(() => {
    updateDueDate.mockReset().mockResolvedValue({ dueDate: "2026-11-20" });
    assignCourse.mockReset().mockResolvedValue({ assignmentId: "assignment-2", affectedUsers: 1, skipped: [] });
  });

  it("edits an existing assignment due date", async () => {
    render(<AdminAssignCoursePage />);
    fireEvent.click(await screen.findByRole("button", { name: "แก้ไข" }));
    fireEvent.change(screen.getByLabelText("วันครบกำหนดใหม่ของ Employee One"), { target: { value: "2026-11-20" } });
    fireEvent.click(screen.getByRole("button", { name: "บันทึก" }));
    await waitFor(() => expect(updateDueDate).toHaveBeenCalledWith("enrollment-1", "2026-11-20"));
    expect(await screen.findByText("แก้ไขวันครบกำหนดเรียบร้อยแล้ว")).toBeInTheDocument();
  });

  it("sends the selected due date when creating an assignment", async () => {
    render(<AdminAssignCoursePage />);
    await screen.findByRole("button", { name: "แก้ไข" });
    fireEvent.change(screen.getAllByRole("combobox")[1], { target: { value: "Project Delivery" } });
    fireEvent.change(screen.getAllByRole("combobox")[2], { target: { value: "course-1" } });
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Required for onboarding" } });
    fireEvent.change(document.querySelector('form input[type="date"]') as HTMLInputElement, { target: { value: "2026-11-30" } });
    fireEvent.click(screen.getByRole("button", { name: "มอบหมายรายวิชา" }));
    await waitFor(() => expect(assignCourse).toHaveBeenCalledWith(
      "course-1", "department", "Project Delivery", "mandatory", "2026-11-30",
      "Required for onboarding", "admin-1", "Admin One"
    ));
  });
});
