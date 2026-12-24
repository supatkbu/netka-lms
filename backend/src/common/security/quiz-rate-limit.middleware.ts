import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import type { Request, Response } from "express";

type Bucket = { windowStartedAt: number; count: number };
type AuthenticatedRequest = Request & { user?: { sub?: string } };

const buckets = new Map<string, Bucket>();
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 30;
const MAX_DRAFT_REQUESTS = 120;
// The normal frontend rewrite strips /api before forwarding. Accepting both
// forms keeps the same contract behind a direct API gateway.
const QUIZ_WRITE_PATH = /^(?:\/api)?\/courses\/[^/]+\/quiz\/(start|draft|submit|abandon)\/?$/;

/**
 * Returns a non-reversible limiter identity. The guard is registered after
 * KeycloakGuard, so a bearer token is used only when req.user proves that the
 * token was authenticated. The raw token is never retained, returned, or
 * logged. req.ip is safe as the fallback because main.ts configures only a
 * bounded, explicit TRUST_PROXY_HOPS value; otherwise Express uses the direct
 * socket peer.
 */
export function quizRateLimitIdentity(req: AuthenticatedRequest): string {
  const authorization = req.headers.authorization;
  if (req.user?.sub && authorization?.startsWith("Bearer ")) {
    const token = authorization.slice("Bearer ".length);
    if (token) {
      return "token:" + createHash("sha256").update(token).digest("hex");
    }
  }
  return "ip:" + (req.ip || req.socket.remoteAddress || "unknown");
}

@Injectable()
export class QuizRateLimitGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const req = http.getRequest<AuthenticatedRequest>();
    const res = http.getResponse<Response>();

    if (req.method !== "POST" && req.method !== "PATCH") return true;
    const route = req.path.match(QUIZ_WRITE_PATH);
    if (!route) return true;

    const now = Date.now();
    // Answer autosaves are expected once per question and must not exhaust
    // the stricter bucket protecting attempt-control operations. A complete
    // 40-question exam can otherwise hit 429 before the learner submits.
    const isDraftSave = route[1] === "draft";
    const limit = isDraftSave ? MAX_DRAFT_REQUESTS : MAX_REQUESTS;
    const key = quizRateLimitIdentity(req) + (isDraftSave ? ":draft" : ":control");
    const current = buckets.get(key);
    const bucket =
      !current || now - current.windowStartedAt >= WINDOW_MS
        ? { windowStartedAt: now, count: 0 }
        : current;
    bucket.count += 1;
    buckets.set(key, bucket);

    res.setHeader("RateLimit-Limit", String(limit));
    res.setHeader("RateLimit-Remaining", String(Math.max(0, limit - bucket.count)));
    if (bucket.count > limit) {
      res.setHeader("Retry-After", String(Math.ceil((WINDOW_MS - (now - bucket.windowStartedAt)) / 1000)));
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: "Too many quiz requests. Please wait and try again.",
          error: "Too Many Requests",
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}

// Keycloak login/token endpoints are served by Keycloak, not this Nest
// process. This guard cannot rate-limit those attempts; that control must be
// configured in Keycloak or its reverse proxy.

export function resetQuizRateLimitForTests(): void {
  buckets.clear();
}
