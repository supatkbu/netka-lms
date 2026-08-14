import { NestFactory, Reflector } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { AppModule } from "./app.module";
import { KeycloakGuard } from "./auth/keycloak.guard";
import { RolesGuard } from "./auth/roles.guard";
import { PermissionGuard } from "./permissions/permission.guard";
import { PermissionsService } from "./permissions/permissions.service";
import { AllExceptionsFilter } from "./common/logging/all-exceptions.filter";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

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
  app.useGlobalGuards(new KeycloakGuard(reflector), new RolesGuard(reflector), new PermissionGuard(reflector, permissionsService));

  const port = process.env.PORT || 4000;
  await app.listen(port);
  console.log(`LMS backend listening on port ${port}`);
}
bootstrap();
