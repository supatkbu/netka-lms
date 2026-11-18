import { describe, expect, it } from "vitest";
import { formatDueDateLabel, formatScoreDisplay } from "@/lib/dashboard-formatters";
import { getCourseCardCtaLabel, getOverviewDueLabel, LEVEL_LABEL } from "@/components/CourseCard";

describe("dashboard formatting", () => {
  it("formats overdue labels as exceed-days text instead of negative countdowns", () => {
    expect(formatDueDateLabel(-3, "2026-08-21")).toBe("เกินกำหนด 3 วัน (21 ส.ค.)");
    expect(formatDueDateLabel(2, "2026-08-25")).toBe("อีก 2 วัน (25 ส.ค.)");
  });

  it("shows a placeholder when there are no quiz attempts, even if the raw average is 0", () => {
    expect(formatScoreDisplay(0, 0)).toBe("ยังไม่มีคะแนนสอบ");
    expect(formatScoreDisplay(0, 2)).toBe("0%");
  });

  it("treats past due dates as overdue and enrolled learners as continue-learning", () => {
    expect(getOverviewDueLabel("2026-08-21", "2026-08-24")).toBe("เกินกำหนด 3 วัน");
    expect(getCourseCardCtaLabel({ status: "in-progress" })).toBe("เรียนต่อ");
    expect(LEVEL_LABEL["101"]).toBe("ระดับเริ่มต้น");
    expect(LEVEL_LABEL["201"]).toBe("ระดับกลาง");
  });

  it("gives every course level its own label so the catalog filter never shows duplicate buttons", () => {
    const labels = Object.values(LEVEL_LABEL);
    expect(new Set(labels).size).toBe(labels.length);
  });
});
