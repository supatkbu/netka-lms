import { describe, expect, it } from "vitest";
import { isUuidLike, safeDisplayName } from "./displayName";

describe("isUuidLike", () => {
  it("recognizes a Keycloak-style UUID", () => {
    expect(isUuidLike("b3a1c2d4-e5f6-4789-a0b1-c2d3e4f5a6b7")).toBe(true);
  });

  it("is not fooled by a real Thai name", () => {
    expect(isUuidLike("สุพัฒน์ แตงอ่อน")).toBe(false);
  });

  it("is not fooled by a real English name", () => {
    expect(isUuidLike("Somchai Jaidee")).toBe(false);
  });

  it("treats missing values as not UUID-like", () => {
    expect(isUuidLike(undefined)).toBe(false);
    expect(isUuidLike(null)).toBe(false);
    expect(isUuidLike("")).toBe(false);
  });
});

describe("safeDisplayName", () => {
  it("returns the real name when present", () => {
    expect(safeDisplayName("สุพัฒน์ แตงอ่อน")).toBe("สุพัฒน์ แตงอ่อน");
  });

  it("never returns a raw UUID even if the caller passes one in as the name", () => {
    const uuid = "b3a1c2d4-e5f6-4789-a0b1-c2d3e4f5a6b7";
    const result = safeDisplayName(uuid);
    expect(result).not.toBe(uuid);
    expect(isUuidLike(result)).toBe(false);
    expect(result).toBe("ไม่ทราบชื่อ");
  });

  it("falls back to ไม่ทราบชื่อ for blank/missing names", () => {
    expect(safeDisplayName(undefined)).toBe("ไม่ทราบชื่อ");
    expect(safeDisplayName(null)).toBe("ไม่ทราบชื่อ");
    expect(safeDisplayName("")).toBe("ไม่ทราบชื่อ");
    expect(safeDisplayName("   ")).toBe("ไม่ทราบชื่อ");
  });
});
