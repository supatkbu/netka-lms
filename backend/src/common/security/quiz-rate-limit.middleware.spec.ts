import { HttpException } from "@nestjs/common";
import {
  QuizRateLimitGuard,
  quizRateLimitIdentity,
  resetQuizRateLimitForTests,
} from "./quiz-rate-limit.middleware";

describe("QuizRateLimitGuard", () => {
  const guard = new QuizRateLimitGuard();

  const makeContext = ({
    path = "/courses/course-1/quiz/submit",
    method = "POST",
    token = "valid-token-a",
    authenticated = true,
    ip = "192.0.2.10",
  }: {
    path?: string;
    method?: string;
    token?: string;
    authenticated?: boolean;
    ip?: string;
  } = {}) => {
    const req = {
      method,
      path,
      ip,
      socket: { remoteAddress: "10.0.0.5" },
      headers: token ? { authorization: "Bearer " + token } : {},
      user: authenticated ? { sub: "user-1" } : undefined,
    } as any;
    const res = { setHeader: jest.fn() } as any;
    const context = {
      switchToHttp: () => ({
        getRequest: () => req,
        getResponse: () => res,
      }),
    } as any;
    return { context, req, res };
  };

  beforeEach(resetQuizRateLimitForTests);

  it("returns 429 after the per-minute quiz write limit", () => {
    const { context, res } = makeContext();
    for (let i = 0; i < 30; i++) expect(guard.canActivate(context)).toBe(true);

    expect(() => guard.canActivate(context)).toThrow(HttpException);
    expect(res.setHeader).toHaveBeenCalledWith("RateLimit-Limit", "30");
    expect(res.setHeader).toHaveBeenCalledWith("Retry-After", expect.any(String));
  });

  it("allows a 40-question exam to autosave every answer without consuming the submit limit", () => {
    const draft = makeContext({ path: "/courses/course-1/quiz/draft", method: "PATCH" });
    const submit = makeContext({ path: "/courses/course-1/quiz/submit", method: "POST" });

    for (let i = 0; i < 40; i++) expect(guard.canActivate(draft.context)).toBe(true);

    expect(draft.res.setHeader).toHaveBeenCalledWith("RateLimit-Limit", "120");
    expect(guard.canActivate(submit.context)).toBe(true);
    expect(submit.res.setHeader).toHaveBeenCalledWith("RateLimit-Remaining", "29");
  });

  it("uses distinct authenticated-token buckets behind the same frontend proxy", () => {
    const tokenA = makeContext({ token: "valid-token-a", ip: "10.0.0.2" });
    const tokenB = makeContext({ token: "valid-token-b", ip: "10.0.0.2" });

    for (let i = 0; i < 30; i++) expect(guard.canActivate(tokenA.context)).toBe(true);

    expect(() => guard.canActivate(tokenA.context)).toThrow(HttpException);
    expect(guard.canActivate(tokenB.context)).toBe(true);
  });

  it("never retains or exposes raw bearer-token material in limiter identity or errors", () => {
    const rawToken = "secret.jwt.material-that-must-not-leak";
    const { context, req } = makeContext({ token: rawToken });
    const identity = quizRateLimitIdentity(req);

    expect(identity).toMatch(/^token:[a-f0-9]{64}$/);
    expect(identity).not.toContain(rawToken);

    for (let i = 0; i < 30; i++) guard.canActivate(context);
    try {
      guard.canActivate(context);
      throw new Error("expected limiter to reject");
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect(JSON.stringify((error as HttpException).getResponse())).not.toContain(rawToken);
    }
  });

  it("falls back to the trusted request IP when no authenticated user is present", () => {
    const { req } = makeContext({ authenticated: false, token: "unverified-token", ip: "198.51.100.8" });

    expect(quizRateLimitIdentity(req)).toBe("ip:198.51.100.8");
  });

  it.each([
    "/courses/course-1/quiz/submit",
    "/api/courses/course-1/quiz/submit",
    "/courses/course-1/quiz/submit/",
  ])("applies rate-limit headers to quiz submission path %s", (path) => {
    const { context, res } = makeContext({ path });

    expect(guard.canActivate(context)).toBe(true);
    expect(res.setHeader).toHaveBeenCalledWith("RateLimit-Limit", "30");
  });

  it("does not limit read-only or unrelated routes", () => {
    const { context, res } = makeContext({ method: "GET", path: "/courses/course-1/quiz" });

    expect(guard.canActivate(context)).toBe(true);
    expect(res.setHeader).not.toHaveBeenCalled();
  });
});
