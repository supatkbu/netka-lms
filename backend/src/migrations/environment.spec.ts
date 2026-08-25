import {
  getReportingDatabaseConfig,
  isTypeOrmSynchronizeEnabled,
  requireKeycloakAudience,
  requireRuntimeEnvironment,
} from "./environment";

const ORIGINAL_ENV = process.env;

describe("migration environment safety", () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    delete process.env.NODE_ENV;
    delete process.env.TYPEORM_SYNCHRONIZE;
    delete process.env.KEYCLOAK_AUDIENCE;
  });

  afterAll(() => {
    process.env = ORIGINAL_ENV;
  });

  it("requires an explicit NODE_ENV", () => {
    expect(() => requireRuntimeEnvironment()).toThrow("NODE_ENV is required");
  });

  it("keeps synchronize off by default in development", () => {
    process.env.NODE_ENV = "development";
    expect(isTypeOrmSynchronizeEnabled()).toBe(false);
  });

  it("allows an explicit development opt-in", () => {
    process.env.NODE_ENV = "development";
    process.env.TYPEORM_SYNCHRONIZE = "true";
    expect(isTypeOrmSynchronizeEnabled()).toBe(true);
  });

  it("rejects synchronize in production", () => {
    process.env.NODE_ENV = "production";
    process.env.TYPEORM_SYNCHRONIZE = "true";
    expect(() => isTypeOrmSynchronizeEnabled()).toThrow("forbidden in production");
  });

  it("requires an explicit Keycloak access-token audience", () => {
    expect(() => requireKeycloakAudience()).toThrow("KEYCLOAK_AUDIENCE is required");
    process.env.KEYCLOAK_AUDIENCE = " reviewed-api-audience ";
    expect(requireKeycloakAudience()).toBe("reviewed-api-audience");
  });

  it("requires every database setting in production", () => {
    process.env.NODE_ENV = "production";
    process.env.PG_PORT = "5432";
    process.env.PG_USER = "lms";
    process.env.PG_PASSWORD = "test-only";
    process.env.PG_DATABASE = "lms_reporting";
    delete process.env.PG_HOST;
    expect(() => getReportingDatabaseConfig()).toThrow("PG_HOST is required in production");
  });
});
