import { daysUntilDueBangkok, weekStartDateKeyBangkok } from "./due-status";

describe("daysUntilDueBangkok", () => {
  it("changes calendar day at Bangkok midnight", () => {
    expect(daysUntilDueBangkok("2026-08-24", new Date("2026-08-23T16:59:59Z"))).toBe(1);
    expect(daysUntilDueBangkok("2026-08-24", new Date("2026-08-23T17:00:00Z"))).toBe(0);
  });

  it("returns negative days for overdue dates", () => {
    expect(daysUntilDueBangkok("2026-08-21", new Date("2026-08-24T05:00:00Z"))).toBe(-3);
  });

  it("uses Monday as the Bangkok week boundary", () => {
    expect(weekStartDateKeyBangkok(new Date("2026-08-23T16:59:59Z"))).toBe("2026-08-17");
    expect(weekStartDateKeyBangkok(new Date("2026-08-23T17:00:00Z"))).toBe("2026-08-24");
    expect(weekStartDateKeyBangkok(new Date("2026-08-30T16:59:59Z"))).toBe("2026-08-24");
  });
});
