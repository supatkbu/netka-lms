import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import CourseCard from "./CourseCard";
import type { Course } from "@/lib/api";

describe("CourseCard prerequisite state", () => {
  it("shows prerequisite code and name, stays non-interactive, and is accessible", () => {
    const course = {
      courseId: "privacy-201",
      code: "PRV201",
      title: "Advanced Privacy",
      hours: 2,
      tag: "Privacy",
      level: "201",
      prerequisiteCourseId: "privacy-101",
      prerequisiteCourseCode: "PRV101",
      prerequisiteCourseTitle: "Privacy Foundation",
      lockReason: "ต้องผ่าน PRV101 Privacy Foundation ก่อน",
    } as Course;

    render(<CourseCard course={course} href="/course/privacy-201" locked progress={0} statusLabel="ยังไม่ได้ลงทะเบียน" />);

    expect(screen.getByText(/ต้องผ่าน PRV101 · Privacy Foundation ก่อน/)).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("note")).toHaveAccessibleName(/Privacy Foundation/);
    expect(screen.queryByText("ลงทะเบียนเรียน")).not.toBeInTheDocument();
  });
});