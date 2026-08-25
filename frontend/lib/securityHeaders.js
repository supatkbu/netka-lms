function parseMediaOrigins(raw = "") {
  return [...new Set(raw.split(",").map((value) => value.trim()).filter(Boolean).map((value) => {
    let url;
    try { url = new URL(value); } catch { throw new Error(`Invalid MEDIA_ORIGINS entry: ${value}`); }
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
      throw new Error(`MEDIA_ORIGINS entries must be exact http(s) origins: ${value}`);
    }
    return url.origin;
  }))];
}

function buildSecurityHeaders(env = process.env) {
  const minioOrigin = `${env.MINIO_PUBLIC_USE_SSL === "true" ? "https" : "http"}://${
    env.MINIO_PUBLIC_ENDPOINT || "localhost"
  }:${env.MINIO_PUBLIC_PORT || "9000"}`;
  const mediaOrigins = parseMediaOrigins([minioOrigin, env.MEDIA_ORIGINS].filter(Boolean).join(","));
  const csp = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `media-src 'self' blob: ${mediaOrigins.join(" ")}`,
    "connect-src 'self'",
    "frame-src 'self' blob:",
    "frame-ancestors 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");

  return [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "SAMEORIGIN" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()",
    },
    { key: "Content-Security-Policy", value: csp },
    ...(env.ENABLE_HSTS === "true" && env.PUBLIC_HTTPS === "true"
      ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]
      : []),
  ];
}

module.exports = { parseMediaOrigins, buildSecurityHeaders };
