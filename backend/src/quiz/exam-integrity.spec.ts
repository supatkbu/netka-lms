import { summarizeIntegrity } from "./exam-integrity";

const ev = (type: string, counted = true) => ({ type, counted });

describe("summarizeIntegrity", () => {
  it("ไม่มีเหตุการณ์ = ไม่มีข้อมูล (ไม่ใช่ ปกติ)", () => {
    expect(summarizeIntegrity([])).toBeUndefined();
  });

  it("มีเหตุการณ์แต่ไม่มีอะไรที่นับ = ปกติ", () => {
    const r = summarizeIntegrity([ev("tab_visible", false), ev("window_blur", false), ev("fullscreen_enter", false)])!;
    expect(r).toMatchObject({ tabSwitches: 0, fullscreenExits: 0, copyAttempts: 0, multiScreen: false, level: "ok", events: 3 });
  });

  it("ออกจากหน้าจอ 1-2 ครั้ง = ควรดู และ 3 ครั้งขึ้นไป = ควรทบทวน", () => {
    expect(summarizeIntegrity([ev("tab_hidden"), ev("window_blur")])!.level).toBe("watch");
    expect(summarizeIntegrity([ev("tab_hidden"), ev("tab_hidden"), ev("window_blur")])!).toMatchObject({ tabSwitches: 3, level: "review" });
  });

  it("blur ที่ไม่นับ ไม่รวมในยอด", () => {
    expect(summarizeIntegrity([ev("window_blur", false), ev("window_blur", false), ev("window_blur", false)])!).toMatchObject({ tabSwitches: 0, level: "ok" });
  });

  it("นับการออกจากเต็มจอ การคัดลอก/จับภาพ และการต่อหลายจอ", () => {
    const r = summarizeIntegrity([
      ev("fullscreen_exit"),
      ev("copy_attempt"),
      ev("shortcut_blocked"),
      ev("printscreen_key"),
      ev("context_menu"),
      ev("multi_screen_detected"),
    ])!;
    expect(r).toMatchObject({ fullscreenExits: 1, copyAttempts: 3, multiScreen: true, level: "watch" });
  });
});
