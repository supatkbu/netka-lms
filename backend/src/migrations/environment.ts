export type RuntimeEnvironment = "development" | "test" | "production";

export interface ReportingDatabaseConfig {
  host: string;
  port: number;
  username: string;
  password: string;
  database: string;
}

const VALID_ENVIRONMENTS = new Set<RuntimeEnvironment>([
  "development",
  "test",
  "production",
]);

export function requireRuntimeEnvironment(): RuntimeEnvironment {
  const value = process.env.NODE_ENV?.trim();
  if (!value) {
    throw new Error(
      "NODE_ENV is required (development, test, or production); refusing an ambiguous runtime environment.",
    );
  }
  if (!VALID_ENVIRONMENTS.has(value as RuntimeEnvironment)) {
    throw new Error(
      `Unsupported NODE_ENV=${JSON.stringify(value)}; expected development, test, or production.`,
    );
  }
  return value as RuntimeEnvironment;
}

function parsePort(value: string): number {
  if (!/^\d+$/.test(value)) {
    throw new Error("PG_PORT must be an integer between 1 and 65535.");
  }
  const port = Number(value);
  if (port < 1 || port > 65535) {
    throw new Error("PG_PORT must be an integer between 1 and 65535.");
  }
  return port;
}

function requiredProductionValue(name: string, fallback: string, environment: RuntimeEnvironment): string {
  const value = process.env[name]?.trim();
  if (value) return value;
  if (environment === "production") {
    throw new Error(`${name} is required in production; development defaults are forbidden.`);
  }
  return fallback;
}

export function isTypeOrmSynchronizeEnabled(): boolean {
  const environment = requireRuntimeEnvironment();
  const raw = process.env.TYPEORM_SYNCHRONIZE?.trim().toLowerCase();
  if (raw && raw !== "true" && raw !== "false") {
    throw new Error("TYPEORM_SYNCHRONIZE must be exactly true or false when set.");
  }
  if (environment === "production" && raw === "true") {
    throw new Error("TYPEORM_SYNCHRONIZE=true is forbidden in production; use reviewed migrations.");
  }
  return environment !== "production" && raw === "true";
}

export function getReportingDatabaseConfig(): ReportingDatabaseConfig {
  const environment = requireRuntimeEnvironment();
  const portValue = requiredProductionValue("PG_PORT", "5432", environment);
  return {
    host: requiredProductionValue("PG_HOST", "localhost", environment),
    port: parsePort(portValue),
    username: requiredProductionValue("PG_USER", "lms", environment),
    password: requiredProductionValue("PG_PASSWORD", "lms", environment),
    database: requiredProductionValue("PG_DATABASE", "lms_reporting", environment),
  };
}

export function requireKeycloakAudience(): string {
  const audience = process.env.KEYCLOAK_AUDIENCE?.trim();
  if (!audience) {
    throw new Error(
      "KEYCLOAK_AUDIENCE is required; configure the Keycloak access-token audience mapper and use its exact reviewed value.",
    );
  }
  return audience;
}
