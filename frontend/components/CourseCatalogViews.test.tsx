import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Course } from "@/lib/api";
import { CatalogViewToggle, CourseListItem, CourseTable, loadCatalogViewMode, saveCatalogViewMode } from "./CourseCatalogViews";

const open = { courseId: "c1", code: "PMP101", title: "Foundations", hours: 3, tag: "PMP", level: "101" } as Course;
const locked = {
  courseId: "c2",
  code: "PMP201",
  title: "Performance Domains",
  hours: 4,
  tag: "PMP",
  level: "201",
  prerequisiteCourseCode: "PMP101",
  prerequisiteCourseTitle: "Foundations",
} as Course;

describe("CourseCatalogViews", () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("toggle marks the active mode and reports the chosen one", () => {
    const onChange = vi.fn();
    render(<CatalogViewToggle value="grid" onChange={onChange} />);
    expect(screen.getByRole("button", { name: /การ์ด/ })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: /ตาราง/ }));
    expect(onChange).toHaveBeenCalledWith("table");
  });

  it("remembers the view mode and falls back to grid when storage is unusable", () => {
    expect(loadCatalogViewMode()).toBe("grid");
    saveCatalogViewMode("list");
    expect(loadCatalogViewMode()).toBe("list");
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(loadCatalogViewMode()).toBe("grid");
  });

  it("list item links an open course and keeps a locked one non-interactive", () => {
    const { rerender } = render(<CourseListItem course={open} href="/course/c1" locked={false} recommended progress={40} statusLabel="กำลังเรียน" />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/course/c1");
    expect(screen.getByText("40%")).toBeInTheDocument();
    rerender(<CourseListItem course={locked} href="/course/c2" locked recommended={false} progress={0} statusLabel="ยังไม่ได้ลงทะเบียน" />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText(/ต้องผ่าน PMP101 · Foundations ก่อน/)).toBeInTheDocument();
  });

  it("table renders one row per course and links only unlocked titles", () => {
    render(
      <CourseTable
        items={[
          { course: open, href: "/course/c1", locked: false, recommended: false, progress: 100, statusLabel: "จบแล้ว" },
          { course: locked, href: "/course/c2", locked: true, recommended: false, progress: 0, statusLabel: "ยังไม่ได้ลงทะเบียน" },
        ]}
      />
    );
    expect(screen.getAllByRole("row")).toHaveLength(3);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByText("ล็อก")).toBeInTheDocument();
  });
});
