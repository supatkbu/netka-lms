import { BadRequestException, Logger } from "@nestjs/common";
import { AllExceptionsFilter } from "./all-exceptions.filter";

describe("AllExceptionsFilter", () => {
  const makeHost = (request: any) => {
    const response = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    return {
      host: {
        switchToHttp: () => ({
          getRequest: () => request,
          getResponse: () => response,
        }),
      } as any,
      response,
    };
  };

  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    errorSpy = jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it("echoes the request's correlation id in both the response body and the log line", () => {
    const request = { method: "POST", originalUrl: "/enrollments", requestId: "req-abc", user: { sub: "user-1" } };
    const { host, response } = makeHost(request);
    new AllExceptionsFilter().catch(new BadRequestException("ไม่พบรายวิชานี้ในระบบ"), host);

    expect(response.status).toHaveBeenCalledWith(400);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({ requestId: "req-abc", statusCode: 400, message: "ไม่พบรายวิชานี้ในระบบ" })
    );

    const logged = JSON.parse(errorSpy.mock.calls[0][0] as string);
    expect(logged).toMatchObject({
      level: "error",
      requestId: "req-abc",
      statusCode: 400,
      method: "POST",
      path: "/enrollments",
      userId: "user-1",
      message: "ไม่พบรายวิชานี้ในระบบ",
    });
    expect(logged.stack).toBeUndefined();
  });

  it("defaults to a 500 with a stack trace for a non-HttpException error, without leaking it into the response", () => {
    const request = { method: "GET", originalUrl: "/courses", requestId: "req-xyz" };
    const { host, response } = makeHost(request);
    const err = new Error("unexpected db failure");
    new AllExceptionsFilter().catch(err, host);

    expect(response.status).toHaveBeenCalledWith(500);
    const [body] = response.json.mock.calls[0];
    expect(body.stack).toBeUndefined();

    const logged = JSON.parse(errorSpy.mock.calls[0][0] as string);
    expect(logged.statusCode).toBe(500);
    expect(logged.stack).toContain("unexpected db failure");
  });

  it("falls back to requestId 'unknown' if RequestIdMiddleware never ran (defensive, shouldn't happen once wired globally)", () => {
    const request = { method: "GET", originalUrl: "/courses" };
    const { host, response } = makeHost(request);
    new AllExceptionsFilter().catch(new BadRequestException("bad"), host);
    expect(response.json).toHaveBeenCalledWith(expect.objectContaining({ requestId: "unknown" }));
  });
});
