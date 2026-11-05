import "reflect-metadata";
import { PracticalController } from "./practical.module";

const rolesOf = (method: keyof PracticalController) =>
  Reflect.getMetadata("roles", PracticalController.prototype[method] as unknown as object) as string[] | undefined;

describe("practical review permissions (2026-10-20)", () => {
  it("admin and manager can reach the review queue and grading; the service scopes a manager to their team", () => {
    for (const m of ["pending", "review"] as const) expect(rolesOf(m)).toEqual(["admin", "manager"]);
  });

  it("authoring a practical stays admin-only", () => {
    for (const m of ["create", "update", "remove", "publish", "unpublish"] as const) expect(rolesOf(m)).toEqual(["admin"]);
  });
});
