import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listAllCourses: vi.fn(),
  listChapters: vi.fn(),
  listLessons: vi.fn(),
  listOpenForAdmin: vi.fn(),
  listForLesson: vi.fn(),
  listBookings: vi.fn(),
}));

vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: { user: { name: "Admin Test" } } }),
}));

vi.mock("@/lib/api", () => ({
  api: {
    admin: { listAllCourses: mocks.listAllCourses },
    content: { listChapters: mocks.listChapters, listLessons: mocks.listLessons },
    trainingSessions: {
      listOpenForAdmin: mocks.listOpenForAdmin,
      listForLesson: mocks.listForLesson,
      listBookings: mocks.listBookings,
      create: vi.fn(),
      update: vi.fn(),
      markAttendance: vi.fn(),
    },
  },
}));

vi.mock("@/components/ui/Combobox", () => ({
  Combobox: ({ items, value, onChange, placeholder }: any) => (
    <select aria-label={placeholder?.includes("Lesson") ? "lesson" : "course"} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="" />
      {items.map((item: any) => (
        <option key={item.key} value={item.key}>
          {item.label}
        </option>
      ))}
    </select>
  ),
}));

vi.mock("@/components/ui/Pill", () => ({ Pill: ({ children }: any) => <span>{children}</span> }));

import AdminTrainingSessionsPage from "./page";

const round = {
  sessionId: "session-1",
  courseId: "course-2",
  lessonId: "lesson-2",
  title: "Open Workshop",
  startAt: "2099-09-03T10:00:00.000Z",
  location: "Training Room",
  capacity: 20,
  status: "scheduled",
  createdBy: "admin-1",
  createdAt: "2099-01-01T00:00:00.000Z",
  confirmedCount: 1,
  waitlistCount: 0,
  seatsRemaining: 19,
  myBooking: null,
};

describe("Admin training sessions page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listAllCourses.mockResolvedValue([
      { courseId: "course-1", code: "C01", title: "Other Course" },
      { courseId: "course-2", code: "C02", title: "Scheduled Course" },
    ]);
    mocks.listOpenForAdmin.mockResolvedValue([round]);
    mocks.listChapters.mockResolvedValue([{ chapterId: "chapter-2" }]);
    mocks.listLessons.mockResolvedValue([
      { lessonId: "lesson-2", title: "Workshop Lesson", type: "Workshop", completionRule: "session_attendance" },
    ]);
    mocks.listForLesson.mockResolvedValue([round]);
    mocks.listBookings.mockResolvedValue([]);
  });

  it("automatically selects the course and lesson that have an open round", async () => {
    render(<AdminTrainingSessionsPage />);

    await waitFor(() => expect(mocks.listForLesson).toHaveBeenCalledWith("lesson-2"));
    expect(screen.getByLabelText("course")).toHaveValue("course-2");
    expect(screen.getByLabelText("lesson")).toHaveValue("lesson-2");
    expect(await screen.findByText("Open Workshop")).toBeInTheDocument();
  });

  it("shows the employee name in the roster and never exposes the UUID as a fallback", async () => {
    mocks.listBookings.mockResolvedValue([
      {
        bookingId: "booking-1",
        sessionId: "session-1",
        userId: "28cde71b-c2d6-417a-a91f-014b1b6b695d",
        userDisplayName: "Employee One",
        status: "confirmed",
        bookedAt: "2099-01-01T00:00:00.000Z",
      },
    ]);
    render(<AdminTrainingSessionsPage />);

    await screen.findByText("Open Workshop", {}, { timeout: 5_000 });
    fireEvent.click(await screen.findByRole("button", { name: "ดูรายชื่อ" }));

    expect(await screen.findByText("Employee One")).toBeInTheDocument();
    expect(screen.queryByText("28cde71b-c2d6-417a-a91f-014b1b6b695d")).not.toBeInTheDocument();
  });
});
