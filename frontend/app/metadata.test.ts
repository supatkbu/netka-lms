import { describe, expect, it } from "vitest";
import manifest from "./manifest";
import robots from "./robots";

describe("public metadata routes", () => {
  it("publishes a Netka-branded install manifest", () => {
    const value = manifest();
    expect(value.name).toBe("Netka Academy");
    expect(value.icons).toContainEqual({ src: "/icon.svg", sizes: "any", type: "image/svg+xml" });
    expect(value.theme_color).toBe("#14213D");
  });

  it("prevents indexing of the internal LMS", () => {
    expect(robots()).toEqual({ rules: { userAgent: "*", disallow: "/" } });
  });
});