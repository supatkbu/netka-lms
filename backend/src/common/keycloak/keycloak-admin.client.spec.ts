import { generateTemporaryPassword } from "./keycloak-admin.client";

describe("generateTemporaryPassword", () => {
  it("creates a long, non-deterministic password not derived from a username", () => {
    const values = new Set(Array.from({ length: 64 }, () => generateTemporaryPassword()));
    expect(values.size).toBe(64);
    for (const value of values) {
      expect(value).toHaveLength(20);
      expect(value).not.toContain("Netka-");
      expect(value).toMatch(/^[A-Za-z2-9!@#$%^&*]+$/);
    }
  });
});
