import { describe, expect, it } from "vitest";
import { getPrimaryRole } from "./role";

describe("getPrimaryRole", () => {
  it.each([
    [["employee"], "employee"],
    [["manager", "employee"], "manager"],
    [["executive", "manager", "employee"], "executive"],
    [["admin", "executive", "manager", "employee"], "admin"],
    [[], "employee"],
    [["unknown"], "employee"],
  ])("maps %j to %s", (roles, expected) => {
    expect(getPrimaryRole(roles)).toBe(expected);
  });
});