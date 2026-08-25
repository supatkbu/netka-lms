import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Observable, tap } from "rxjs";
import { AuditService } from "./audit.service";

// Registered globally in main.ts (same enhancer pattern as
// KeycloakGuard/RolesGuard/PermissionGuard — a cheap metadata check runs on
// every request, but the actual DB write only happens for routes explicitly
// tagged @LogsPiiAccess()). This is intentionally NOT "log every request" —
// see pii-access-log.entity.ts for why that would be its own problem.
//
// Runs after KeycloakGuard/RolesGuard (guards execute before interceptors in
// Nest's request lifecycle), so req.user is already populated and verified
// by the time this reads it — actor is never trusted from anywhere else.
@Injectable()
export class PiiAccessInterceptor implements NestInterceptor {
  constructor(
    private reflector: Reflector,
    private auditService: AuditService
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const shouldLog = this.reflector.getAllAndOverride<boolean>("logsPiiAccess", [context.getHandler(), context.getClass()]);
    if (!shouldLog) return next.handle();

    const req = context.switchToHttp().getRequest();

    return next.handle().pipe(
      tap(() => {
        // Fire-and-forget: a logging hiccup must never fail the real
        // request it's describing. Written after the handler resolves
        // successfully (an error response means nothing was actually
        // accessed/returned).
        this.auditService
          .recordPiiAccess({
            actorUserId: req.user?.sub ?? "unknown",
            actorDisplayName: req.user?.email,
            // Literal :userId param only — a route like PATCH
            // /pdpa/requests/:id has an :id that's a requestId, not a
            // person's userId, so it's deliberately left unset there rather
            // than guessed at.
            targetUserId: req.params?.userId,
            route: req.route?.path ?? req.originalUrl ?? req.url,
            method: req.method,
          })
          .catch((err) => console.error("[PiiAccessInterceptor] failed to write pii_access_logs row:", err));
      })
    );
  }
}
