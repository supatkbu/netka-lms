import "reflect-metadata";
import { PracticalController } from "./practical.module";

const rolesOf = (method: keyof PracticalController) =>
  Reflect.getMetadata("roles", PracticalController.prototype[method] as unknown as object) as string[] | undefined;

describe("practical review permissions (2026-10-20)", () => {
  it("only an admin can list the org-wide review queue", () => {
    expect(rolesOf("pending")).toEqual(["admin"]);
  });

  it("only an admin can grade a practical attempt (the result decides certificates)", () => {
    expect(rolesOf("review")).toEqual(["admin"]);
  });

  it("a manager cannot reach either route", () => {
    for (const m of ["pending", "review"] as const) expect(rolesOf(m)).not.toContain("manager");
  });
});
