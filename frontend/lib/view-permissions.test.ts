import { describe, expect, it } from "vitest";
import { canModerateInView, canReopenInView, viewRoleFromBasePath } from "./view-permissions";

describe("view-permissions", () => {
  it("derives the view from the route, not from the account's highest role", () => {
    expect(viewRoleFromBasePath("/discussion")).toBe("employee");
    expect(viewRoleFromBasePath("/manager/discussion")).toBe("manager");
    expect(viewRoleFromBasePath("/executive/discussion")).toBe("executive");
    expect(viewRoleFromBasePath("/admin/discussion")).toBe("admin");
  });

  it("hides moderation tools in the employee view even for an admin account", () => {
    expect(canModerateInView("/discussion", ["admin", "employee"])).toBe(false);
    expect(canReopenInView("/discussion", ["admin"])).toBe(false);
  });

  it("shows them in the views that own them", () => {
    expect(canModerateInView("/admin/discussion", ["admin"])).toBe(true);
    expect(canModerateInView("/manager/discussion", ["manager"])).toBe(true);
    expect(canModerateInView("/manager/discussion", ["admin"])).toBe(true);
    expect(canReopenInView("/admin/discussion", ["admin"])).toBe(true);
  });

  it("never grants a tool the account does not hold", () => {
    expect(canModerateInView("/admin/discussion", ["manager"])).toBe(false);
    expect(canModerateInView("/manager/discussion", ["employee"])).toBe(false);
    expect(canReopenInView("/admin/discussion", ["manager"])).toBe(false);
  });
});
