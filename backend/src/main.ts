import { NestFactory, Reflector } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import helmet from "helmet";
import { AppModule } from "./app.module";
import { KeycloakGuard } from "./auth/keycloak.guard";
import { RolesGuard } from "./auth/roles.guard";
import { PermissionGuard } from "./permissions/permission.guard";
import { PermissionsService } from "./permissions/permissions.service";
import { AllExceptionsFilter } from "./common/logging/all-exceptions.filter";
import { PiiAccessInterceptor } from "./audit/pii-access.interceptor";
import { StaffAutoClaimInterceptor } from "./org-structure/staff-auto-claim.interceptor";
import { QuizRateLimitGuard } from "./common/security/quiz-rate-limit.middleware";
import { resolveHttpSecurityConfig } from "./common/security/http-security.config";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const httpSecurity = resolveHttpSecurityConfig();
  if (httpSecurity.trustProxyHops > 0) {
    app.getHttpAdapter().getInstance().set("trust proxy", httpSecurity.trustProxyHops);
  }

  // Security headers on every response. This container has no published
  // host port (see docker-compose.yml — `backend` has no `ports:` entry at
  // all, only `frontend`'s /api/* rewrite reaches it), so the browser never
  // talks to it directly — but the browser DOES end up seeing these headers
  // on every /api/* response anyway, because Next.js rewrites proxy the
  // backend's real response (headers included) straight through. Config
  // here deliberately diverges from helmet's defaults in three ways:
  //   - contentSecurityPolicy: default-src 'none' (not helmet's HTML-page
  //     default) — this API only ever returns JSON or raw file bytes
  //     (backend/src/content/content.controller.ts's download/thumbnail/
  //     subtitle endpoints), never an HTML document of its own, so there's
  //     nothing here that needs to load a script/style/image itself.
  //   - hsts: disabled for local HTTP; enabled only when PUBLIC_HTTPS=true.
  //     A bounded TRUST_PROXY_HOPS value configures the known TLS proxy chain
  //     without broadly trusting client-supplied forwarding headers.
  //   - crossOriginResourcePolicy: cross-origin — content.controller's
  //     download/thumbnail endpoints are fetched by the frontend's own
  //     server-side rewrite proxy (a different "site" from this container's
  //     own origin as far as fetch metadata is concerned) as well as
  //     directly from the browser via <img>/<video>/blob-fetch through that
  //     proxy; helmet's default `same-origin` CORP would incorrectly block
  //     that despite CORS already being configured correctly below for the
  //     same requests.
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'self'"],
        },
      },
      hsts: httpSecurity.hsts,
      crossOriginResourcePolicy: { policy: "cross-origin" },
    }),
  );

  // Frontend (Next.js) calls this API through the /api/* proxy rewrite
  app.enableCors({ origin: process.env.FRONTEND_URL || "http://localhost:3000" });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));

  // Structured error logging + correlation id (see all-exceptions.filter.ts)
  // — the "achievable without an external Sentry account" half of
  // SYSTEM_HARDENING_PLAN.md item 5, since a real hosted error-monitoring
  // SaaS needs a DSN this environment doesn't have.
  app.useGlobalFilters(new AllExceptionsFilter());

  // Every endpoint requires a valid Keycloak token by default (Section 1: Login),
  // except routes marked @Public() (e.g. health check). @Roles(...) enforces
  // the Permission Matrix on top of that. @Permission(...) (PermissionGuard)
  // is a further, per-route-opt-in layer on top of both — checks the real
  // admin-editable per-user permission catalog (see permissions module) —
  // only applies to the handful of routes explicitly decorated with it.
  const reflector = app.get(Reflector);
  const permissionsService = app.get(PermissionsService);
  // QuizRateLimitGuard follows KeycloakGuard deliberately: only a token that
  // has already produced req.user is fingerprinted, avoiding one shared
  // frontend-proxy IP bucket without trusting an unverified bearer string.
  // Keycloak's own login/token routes never traverse Nest and still require
  // brute-force controls at Keycloak or its reverse proxy.
  app.useGlobalGuards(
    new KeycloakGuard(reflector),
    new QuizRateLimitGuard(),
    new RolesGuard(reflector),
    new PermissionGuard(reflector, permissionsService),
  );

  // Runs after the guards above (interceptors execute after guards in
  // Nest's request lifecycle, so req.user is already verified). Cheap
  // metadata check on every request, but only writes a pii_access_logs row
  // for routes tagged @LogsPiiAccess() — see audit/pii-access.interceptor.ts
  // and audit/pii-access.decorator.ts. Same global-enhancer +
  // per-route-metadata shape as the guards above.
  // StaffAutoClaimInterceptor fills department/position/supervisor from the
  // HR roster the first time a not-yet-set-up user makes a request (background,
  // never blocks the request) — see org-structure/staff-roster.service.ts.
  app.useGlobalInterceptors(app.get(PiiAccessInterceptor), app.get(StaffAutoClaimInterceptor));

  const port = process.env.PORT || 4000;
  await app.listen(port);
  console.log(`LMS backend listening on port ${port}`);
}
bootstrap();
