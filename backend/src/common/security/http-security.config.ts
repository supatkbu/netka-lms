export interface HttpSecurityConfig {
  publicHttps: boolean;
  trustProxyHops: number;
  hsts: false | { maxAge: number; includeSubDomains: boolean; preload: boolean };
}

export function resolveHttpSecurityConfig(env: NodeJS.ProcessEnv = process.env): HttpSecurityConfig {
  const publicHttps = env.PUBLIC_HTTPS === "true";
  const rawHops = env.TRUST_PROXY_HOPS?.trim();
  let trustProxyHops = 0;

  if (rawHops) {
    if (!/^[1-9]\d*$/.test(rawHops)) {
      throw new Error("TRUST_PROXY_HOPS must be a positive integer");
    }
    trustProxyHops = Number(rawHops);
    // This deployment has a short, known reverse-proxy chain. Refuse broad
    // or accidental values instead of turning Express trust proxy on for an
    // unbounded set of client-supplied forwarding headers.
    if (!Number.isSafeInteger(trustProxyHops) || trustProxyHops > 3) {
      throw new Error("TRUST_PROXY_HOPS must be between 1 and 3");
    }
  }

  return {
    publicHttps,
    trustProxyHops,
    hsts: publicHttps
      ? { maxAge: 31_536_000, includeSubDomains: true, preload: false }
      : false,
  };
}
