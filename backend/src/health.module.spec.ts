import { ServiceUnavailableException } from "@nestjs/common";
import { createServer, type Server } from "http";
import {
  assertRequiredDependenciesReady,
  HealthController,
  probeMoodle,
  resolveRequiredDependencyUrls,
} from "./health.module";

const readinessEnv = {
  MOODLE_URL: "http://moodle/",
  MOODLE_WWWROOT_HOST: "localhost:8080",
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
    const moodleProbe = jest.fn().mockResolvedValue(undefined);

    await expect(assertRequiredDependenciesReady({
      dataSource: dataSource as any,
      env: readinessEnv,
      fetcher: fetcher as any,
      moodleProbe,
      timeoutMs: 100,
    })).resolves.toBeUndefined();
    expect(dataSource.query).toHaveBeenCalledWith("SELECT 1");
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(moodleProbe).toHaveBeenCalledWith("http://moodle/", "localhost:8080", 100);
  });

  it("fails closed when a required dependency URL is missing", () => {
    expect(() => resolveRequiredDependencyUrls({ ...readinessEnv, KEYCLOAK_JWKS_URI: "" }))
      .toThrow("KEYCLOAK_JWKS_URI is required");
  });
});

describe("probeMoodle", () => {
  let server: Server | undefined;
  afterEach(() => new Promise<void>((resolve) => {
    if (server?.listening) server.close(() => resolve());
    else resolve();
  }));

  it("uses the canonical Host and requires a real 200 response", async () => {
    server = createServer((request, response) => {
      expect(request.url).toBe("/login/index.php");
      expect(request.headers.host).toBe("academy.example.test");
      response.writeHead(200).end("login");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("test server has no TCP address");
    await expect(probeMoodle(`http://127.0.0.1:${address.port}`, "academy.example.test", 500))
      .resolves.toBeUndefined();
  });

  it("rejects redirects instead of masking a bad Moodle target", async () => {
    server = createServer((_request, response) => response.writeHead(303, { Location: "http://localhost:8080" }).end());
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("test server has no TCP address");
    await expect(probeMoodle(`http://127.0.0.1:${address.port}`, "wrong.example.test", 500))
      .rejects.toThrow("non-success");
  });

  it("fails when Moodle is unavailable", async () => {
    server = createServer();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("test server has no TCP address");
    const closedPort = address.port;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    server = undefined;
    await expect(probeMoodle(`http://127.0.0.1:${closedPort}`, "academy.example.test", 500))
      .rejects.toBeTruthy();
  });

  it("fails on an absolute deadline when Moodle stalls", async () => {
    server = createServer(() => undefined);
    await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("test server has no TCP address");
    await expect(probeMoodle(`http://127.0.0.1:${address.port}`, "academy.example.test", 50))
      .rejects.toThrow("timed out");
  });
});
