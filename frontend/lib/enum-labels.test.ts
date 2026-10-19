import { describe, expect, it } from "vitest";
import { badgeStatusLabel, criterionStatusLabel, ownerLabel, readinessOverallLabel } from "./enum-labels";

describe("enum labels", () => {
  it("translates the codes that used to leak onto the career-path tab", () => {
    expect(readinessOverallLabel("NOT_READY")).toBe("ยังไม่พร้อม");
    expect(criterionStatusLabel("NOT_CONFIGURED")).toBe("ยังไม่ได้ตั้งค่า");
    expect(ownerLabel("MANAGER")).toBe("หัวหน้างาน");
    expect(badgeStatusLabel("UNLOCKED")).toBe("ปลดล็อกแล้ว");
    expect(badgeStatusLabel("LOCKED")).toBe("ยังล็อก");
  });

  it("never returns an English code for an unknown value", () => {
    expect(readinessOverallLabel("SOMETHING_NEW")).toBe("ไม่ระบุ");
    expect(ownerLabel(undefined)).toBe("ไม่ระบุ");
  });
});
