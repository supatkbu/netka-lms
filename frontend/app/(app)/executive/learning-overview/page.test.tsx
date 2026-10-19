import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ executive: vi.fn(), courses: vi.fn() }));
vi.mock("@/lib/api", () => ({
  api: { dashboard: { executive: mocks.executive }, courses: { list: mocks.courses } },
}));
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: any) => <a href={href} {...p}>{children}</a> }));

import LearningOverviewPage from "./page";

describe("LearningOverviewPage level bars", () => {
  it("draws each bar as its real percentage, not relative to the largest bar", async () => {
    mocks.executive.mockResolvedValue({
      coursePerformance: [
        { courseId: "a", completionRate: 50, learners: 3 },
        { courseId: "b", completionRate: 80, learners: 1 },
      ],
    });
    mocks.courses.mockResolvedValue([
      { courseId: "a", level: "101", formats: ["Video"] },
      { courseId: "b", level: "201", formats: ["Video"] },
    ]);
    const { container } = render(<LearningOverviewPage />);
    await waitFor(() => expect(screen.getByText("50%", { selector: "div" })).toBeInTheDocument());
    const widths = [...container.querySelectorAll<HTMLElement>(".bg-teal")].map((el) => el.style.width);
    // level section first: 101 -> 50%, 201 -> 80% (old code scaled these to 62.5% and 100%)
    expect(widths.slice(0, 2)).toEqual(["50%", "80%"]);
  });
});
