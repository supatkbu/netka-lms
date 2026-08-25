import { resolveHttpSecurityConfig } from "./http-security.config";

describe("resolveHttpSecurityConfig", () => {
  it("keeps local HTTP free of HSTS and does not trust proxies by default", () => {
    expect(resolveHttpSecurityConfig({})).toEqual({
      publicHttps: false,
      trustProxyHops: 0,
      hsts: false,
    });
  });

  it("enables HSTS only with the explicit public HTTPS flag", () => {
    expect(resolveHttpSecurityConfig({ PUBLIC_HTTPS: "true", TRUST_PROXY_HOPS: "1" })).toEqual({
      publicHttps: true,
      trustProxyHops: 1,
      hsts: { maxAge: 31_536_000, includeSubDomains: true, preload: false },
    });
  });

  it.each(["true", "0", "4", "all", "1.5"])("rejects unsafe TRUST_PROXY_HOPS=%s", (value) => {
    expect(() => resolveHttpSecurityConfig({ TRUST_PROXY_HOPS: value })).toThrow(/TRUST_PROXY_HOPS/);
  });
});
