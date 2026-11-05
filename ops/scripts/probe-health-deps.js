const probes = {
  moodle: process.env.MOODLE_URL,
  minio: process.env.MINIO_ENDPOINT && process.env.MINIO_PORT
    ? `http://${process.env.MINIO_ENDPOINT}:${process.env.MINIO_PORT}/minio/health/live`
    : undefined,
  jwks: process.env.KEYCLOAK_JWKS_URI,
};

for (const [name, url] of Object.entries(probes)) {
  if (!url) {
    console.log(`${name}: missing`);
    continue;
  }
  const controller = new AbortController();
  const parsed = new URL(url);
  console.log(`${name}: target=${parsed.hostname}:${parsed.port || (parsed.protocol === "https:" ? "443" : "80")}`);
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const response = await fetch(url, { signal: controller.signal, redirect: name === "moodle" ? "manual" : "follow" });
    const body = name === "jwks" && response.ok ? await response.json() : null;
    const extra = name === "jwks" ? ` keys=${Array.isArray(body?.keys) ? body.keys.length : 0}` : "";
    const redirectTarget = name === "moodle" && response.status >= 300 && response.status < 400
      ? new URL(response.headers.get("location"), url)
      : null;
    const redirectInfo = redirectTarget ? ` redirect=${redirectTarget.hostname}:${redirectTarget.port || "80"}` : "";
    console.log(`${name}: ${response.status} ok=${response.ok}${extra}${redirectInfo}`);
  } catch (error) {
    console.log(`${name}: ERROR ${error.name} cause=${error.cause?.code ?? "none"}`);
  } finally {
    clearTimeout(timer);
  }
}
