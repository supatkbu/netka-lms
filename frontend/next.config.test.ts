import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const securityHeaders = require("./lib/securityHeaders.js") as {
  parseMediaOrigins: (raw?: string) => string[];
  buildSecurityHeaders: (env?: Record<string, string | undefined>) => Array<{ key: string; value: string }>;
};
const { parseMediaOrigins, buildSecurityHeaders } = securityHeaders;

describe("frontend security headers", () => {
  it("adds only validated, de-duplicated media origins to CSP", () => {
    expect(parseMediaOrigins("https://media.example.com, https://media.example.com/,http://localhost:9000"))
      .toEqual(["https://media.example.com", "http://localhost:9000"]);
    expect(() => parseMediaOrigins("javascript:alert(1)")).toThrow(/exact http\(s\) origins/);
    expect(() => parseMediaOrigins("https://media.example.com/video/path")).toThrow(/exact http\(s\) origins/);

    const headers = buildSecurityHeaders({
      MINIO_PUBLIC_ENDPOINT: "minio.example.test",
      MINIO_PUBLIC_PORT: "443",
      MINIO_PUBLIC_USE_SSL: "true",
      MEDIA_ORIGINS: "https://media.example.com",
    });
    const csp = headers.find(({ key }) => key === "Content-Security-Policy")?.value;
    expect(csp).toContain("media-src 'self' blob: https://minio.example.test https://media.example.com");
  });

  it("does not send HSTS by default on HTTP", () => {
    expect(buildSecurityHeaders({}).some(({ key }) => key === "Strict-Transport-Security")).toBe(false);
  });

  it("builds the production media policy without a localhost origin", () => {
    const headers = buildSecurityHeaders({
      MINIO_PUBLIC_ENDPOINT: "learn.netka.internal",
      MINIO_PUBLIC_PORT: "443",
      MINIO_PUBLIC_USE_SSL: "true",
    });
    const csp = headers.find(({ key }) => key === "Content-Security-Policy")?.value;
    expect(csp).toContain("media-src 'self' blob: https://learn.netka.internal");
    expect(csp).not.toContain("localhost:9000");
  });

  it("does not send HSTS if the public endpoint is not declared HTTPS", () => {
    expect(buildSecurityHeaders({ ENABLE_HSTS: "true", PUBLIC_HTTPS: "false" })
      .some(({ key }) => key === "Strict-Transport-Security")).toBe(false);
  });

  it("sends HSTS only when explicitly enabled for a public HTTPS endpoint", () => {
    const hsts = buildSecurityHeaders({ ENABLE_HSTS: "true", PUBLIC_HTTPS: "true" })
      .find(({ key }) => key === "Strict-Transport-Security");
    expect(hsts?.value).toBe("max-age=31536000; includeSubDomains");
  });
});
