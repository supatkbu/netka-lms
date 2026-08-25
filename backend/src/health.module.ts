import { Controller, Get, Injectable, Module, ServiceUnavailableException } from "@nestjs/common";
import { DataSource } from "typeorm";
import { Public } from "./auth/public.decorator";

const READINESS_TIMEOUT_MS = 2_000;

type HealthFetch = (
  url: string,
  init: { signal: AbortSignal },
) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

export interface RequiredDependencyUrls {
  moodle: string;
  minio: string;
  jwks: string;
}

function requiredHttpUrl(name: string, value: string | undefined): URL {
  if (!value?.trim()) throw new Error(name + " is required for readiness");
  let parsed: URL;
  try {
    parsed = new URL(value.trim());
  } catch {
    throw new Error(name + " must be a valid absolute URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(name + " must use http or https");
  }
  return parsed;
}

export function resolveRequiredDependencyUrls(env: NodeJS.ProcessEnv = process.env): RequiredDependencyUrls {
  const moodle = requiredHttpUrl("MOODLE_URL", env.MOODLE_URL);
  const jwks = requiredHttpUrl("KEYCLOAK_JWKS_URI", env.KEYCLOAK_JWKS_URI);
  const minioHost = env.MINIO_ENDPOINT?.trim();
  const minioPort = Number(env.MINIO_PORT);
  if (!minioHost) throw new Error("MINIO_ENDPOINT is required for readiness");
  if (!Number.isInteger(minioPort) || minioPort < 1 || minioPort > 65_535) {
    throw new Error("MINIO_PORT must be a valid TCP port");
  }
  const minio = requiredHttpUrl(
    "MINIO_ENDPOINT",
    "http://" + minioHost + ":" + minioPort + "/minio/health/live",
  );
  return { moodle: moodle.toString(), minio: minio.toString(), jwks: jwks.toString() };
}

function withTimeout<T>(operation: Promise<T>, timeoutMs: number, name: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(name + " readiness timed out")), timeoutMs);
    operation.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function probeHttp(
  name: string,
  url: string,
  fetcher: HealthFetch,
  timeoutMs: number,
  requireJwks = false,
): Promise<void> {
  const controller = new AbortController();
  try {
    const response = await withTimeout(fetcher(url, { signal: controller.signal }), timeoutMs, name);
    if (!response.ok) throw new Error(name + " readiness returned a non-success status");
    if (requireJwks) {
      const body = (await withTimeout(response.json(), timeoutMs, name)) as { keys?: unknown };
      if (!Array.isArray(body?.keys) || body.keys.length === 0) {
        throw new Error("JWKS readiness returned no signing keys");
      }
    }
  } finally {
    controller.abort();
  }
}

export async function assertRequiredDependenciesReady(params: {
  dataSource: Pick<DataSource, "query">;
  env?: NodeJS.ProcessEnv;
  fetcher?: HealthFetch;
  timeoutMs?: number;
}): Promise<void> {
  const urls = resolveRequiredDependencyUrls(params.env);
  const fetcher = params.fetcher ?? (globalThis.fetch as HealthFetch);
  const timeoutMs = params.timeoutMs ?? READINESS_TIMEOUT_MS;
  await Promise.all([
    withTimeout(params.dataSource.query("SELECT 1"), timeoutMs, "database"),
    probeHttp("moodle", urls.moodle, fetcher, timeoutMs),
    probeHttp("minio", urls.minio, fetcher, timeoutMs),
    probeHttp("jwks", urls.jwks, fetcher, timeoutMs, true),
  ]);
}

@Injectable()
export class HealthDependencyChecker {
  constructor(private readonly dataSource: DataSource) {}

  assertReady(): Promise<void> {
    return assertRequiredDependenciesReady({ dataSource: this.dataSource });
  }
}

@Controller()
export class HealthController {
  constructor(private readonly dependencies: HealthDependencyChecker) {}

  @Public()
  @Get()
  health() {
    return { status: "ok", service: "netka-academy-backend" };
  }

  // Externally available as /api/health through the frontend rewrite. Keep
  // public output deliberately minimal; dependency details stay server-side.
  @Public()
  @Get("health")
  async readiness() {
    try {
      await this.dependencies.assertReady();
      return { status: "ok" };
    } catch {
      throw new ServiceUnavailableException({ status: "unavailable" });
    }
  }
}

@Module({
  controllers: [HealthController],
  providers: [HealthDependencyChecker],
})
export class HealthModule {}
