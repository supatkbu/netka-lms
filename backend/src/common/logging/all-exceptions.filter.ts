import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from "@nestjs/common";
import type { Request, Response } from "express";
import { EntityNotFoundError } from "typeorm";

/**
 * Global error boundary — NestJS's default behavior already dumps a stack
 * trace to stdout for a genuinely unhandled 500, but every OTHER thrown
 * exception (the 400/403/404s each page's `loadError` pattern already
 * surfaces to the user — see NETKA_IMPROVEMENTS.md §3.2) previously left NO
 * server-side trace at all: if a real user hit one and never reported it,
 * the team had no way to find out (SYSTEM_HARDENING_PLAN.md item 5 — "ไม่มี
 * Sentry หรือบริการ log error ใดๆ เลย"). A hosted service (Sentry etc.)
 * needs a real external account + DSN this environment doesn't have; this
 * filter is what's achievable without one:
 *
 *   (a) every error response carries a `requestId` (set by
 *       RequestIdMiddleware, reused here) — a user/QA can hand that single
 *       id to whoever's looking, and it's grep-able directly out of
 *       `docker compose logs backend`,
 *   (b) one single-line structured JSON record per error, tagged
 *       `"level":"error"` and distinct from Nest's normal per-request
 *       access logging, so `docker compose logs backend | grep
 *       '"level":"error"'` finds every real error without reading the
 *       whole log or needing a log aggregator.
 *
 * Response body shape (statusCode/message/error) is otherwise unchanged
 * from Nest's own default ExceptionFilter — frontend/lib/api.ts's
 * parseErrorMessage() keeps working exactly as before; requestId is purely
 * additive.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger("ExceptionFilter");

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const isHttpException = exception instanceof HttpException;
    const status = isHttpException
      ? exception.getStatus()
      : exception instanceof EntityNotFoundError ? HttpStatus.NOT_FOUND : HttpStatus.INTERNAL_SERVER_ERROR;
    const rawBody = isHttpException ? exception.getResponse() : undefined;
    const normalizedBody: Record<string, unknown> =
      typeof rawBody === "string"
        ? { message: rawBody }
        : rawBody && typeof rawBody === "object"
          ? (rawBody as Record<string, unknown>)
          : { message: "Internal server error" };

    const requestId = (request as Request & { requestId?: string })?.requestId ?? "unknown";
    const userId = (request as Request & { user?: { sub?: string } })?.user?.sub;

    // Deliberately plain Logger.error with a JSON string, not a 3rd-party
    // logging lib — matches every other log line this app already emits
    // (Nest's own Logger, straight to stdout), so no new infra/dependency,
    // just structure on top of the same `docker compose logs backend`.
    this.logger.error(
      JSON.stringify({
        level: "error",
        requestId,
        statusCode: status,
        method: request?.method,
        path: request?.originalUrl ?? request?.url,
        userId,
        message: (normalizedBody.message as unknown) ?? String(exception),
        // Stack traces only for genuine 5xx — 4xx bodies already carry a
        // human message and a stack trace there is just noise (every
        // BadRequestException in this codebase is an intentional business
        // rule, not a bug).
        ...(status >= 500 && exception instanceof Error ? { stack: exception.stack } : {}),
      })
    );

    response.status(status).json({
      ...normalizedBody,
      statusCode: status,
      requestId,
    });
  }
}
