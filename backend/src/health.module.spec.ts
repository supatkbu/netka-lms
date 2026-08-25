import { ServiceUnavailableException } from "@nestjs/common";
import {
  assertRequiredDependenciesReady,
  HealthController,
  resolveRequiredDependencyUrls,
} from "./health.module";

const readinessEnv = {
  MOODLE_URL: "http://moodle/",
  MINIO_ENDPOINT: "minio",
  MINIO_PORT: "9000",
  KEYCLOAK_JWKS_URI: "http://keycloak/realms/netka/protocol/openid-connect/certs",
};

describe("HealthController", () => {
  it("preserves root liveness without querying dependencies", () => {
    const dependencies = { assertReady: jest.fn() } as any;
    const controller = new HealthController(dependencies);

    expect(controller.health()).toEqual({ status: "ok", service: "netka-academy-backend" });
    expect(dependencies.assertReady).not.toHaveBeenCalled();
  });

  it("returns only a minimal public readiness response", async () => {
    const dependencies = { assertReady: jest.fn().mockResolvedValue(undefined) } as any;
    const controller = new HealthController(dependencies);

    await expect(controller.readiness()).resolves.toEqual({ status: "ok" });
    expect(dependencies.assertReady).toHaveBeenCalledTimes(1);
  });

  it("fails readiness with a minimal 503 response", async () => {
    const dependencies = { assertReady: jest.fn().mockRejectedValue(new Error("connection refused")) } as any;
    const controller = new HealthController(dependencies);

    await expect(controller.readiness()).rejects.toEqual(expect.objectContaining({
      response: { status: "unavailable" },
      status: 503,
    }));
    await controller.readiness().catch((error) => {
      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect(error.getResponse()).toEqual({ status: "unavailable" });
    });
  });
});

describe("assertRequiredDependenciesReady", () => {
  it("checks database, Moodle, MinIO, and non-empty JWKS without external calls", async () => {
    const dataSource = { query: jest.fn().mockResolvedValue([{ one: 1 }]) };
    const fetcher = jest.fn(async (url: string) => ({
      ok: true,
      json: async () => url.includes("certs") ? { keys: [{ kid: "test" }] } : {},
    }));

    await expect(assertRequiredDependenciesReady({
      dataSource: dataSource as any,
      env: readinessEnv,
      fetcher: fetcher as any,
      timeoutMs: 100,
    })).resolves.toBeUndefined();
    expect(dataSource.query).toHaveBeenCalledWith("SELECT 1");
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("fails closed when a required dependency URL is missing", () => {
    expect(() => resolveRequiredDependencyUrls({ ...readinessEnv, KEYCLOAK_JWKS_URI: "" }))
      .toThrow("KEYCLOAK_JWKS_URI is required");
  });
});
