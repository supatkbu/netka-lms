import { Injectable, NestMiddleware } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

/**
 * Assigns every inbound request a correlation id (reuses an incoming
 * `X-Request-Id` header if the frontend/a proxy already set one, otherwise
 * mints a new one) — stashed on the request object so AllExceptionsFilter
 * can log and echo back the SAME id an error happened under, and set as a
 * response header so a report from a real user ("it broke") can be matched
 * to one exact `docker compose logs backend` line instead of guessing by
 * timestamp. See SYSTEM_HARDENING_PLAN.md item 5 — this + the exception
 * filter is the "achievable without an external Sentry account" half of
 * that request; a real hosted error-monitoring SaaS is still a genuine gap
 * (see NETKA_IMPROVEMENTS.md).
 */
@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const incoming = req.headers["x-request-id"];
    const requestId = (Array.isArray(incoming) ? incoming[0] : incoming) || randomUUID();
    (req as Request & { requestId: string }).requestId = requestId;
    res.setHeader("X-Request-Id", requestId);
    next();
  }
}
