import { describe, expect, it } from "vitest";
import { formatPercent, statusFromPercent } from "./status-v2";
import { resolveUiV2 } from "./ui-v2";

describe("statusFromPercent", () => {
  it("uses the shared thresholds", () => {
    expect(statusFromPercent(80)).toBe("success");
    expect(statusFromPercent(79.9)).toBe("warning");
    expect(statusFromPercent(50)).toBe("warning");
    expect(statusFromPercent(49)).toBe("danger");
    expect(statusFromPercent(0)).toBe("danger");
  });
  it("treats missing data as none, not 0%", () => {
    expect(statusFromPercent(null)).toBe("none");
    expect(statusFromPercent(undefined)).toBe("none");
    expect(statusFromPercent(NaN)).toBe("none");
    expect(formatPercent(null)).toBe("—");
    expect(formatPercent(66.666, 1)).toBe("66.7%");
  });
});

describe("resolveUiV2", () => {
  it("stored choice wins over the build default", () => {
    expect(resolveUiV2("v1", "all")).toBe(false);
    expect(resolveUiV2("v2", "optin")).toBe(true);
  });
  it("falls back to the build default", () => {
    expect(resolveUiV2(null, "all")).toBe(true);
    expect(resolveUiV2(null, undefined)).toBe(false);
    expect(resolveUiV2(null, "optin")).toBe(false);
  });
});
