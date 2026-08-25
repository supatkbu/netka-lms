import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { OrgAuditLog } from "./org-audit-log.entity";
import { ImpersonationAuditLog } from "./impersonation-audit-log.entity";
import { DsrAuditLog } from "./dsr-audit-log.entity";
import { PiiAccessLog } from "./pii-access-log.entity";
import { AuditService } from "./audit.service";
import { AuditController, ImpersonationAuditController, DsrAuditController, PiiAccessAuditController } from "./audit.controller";
import { PiiAccessInterceptor } from "./pii-access.interceptor";

@Module({
  imports: [TypeOrmModule.forFeature([OrgAuditLog, ImpersonationAuditLog, DsrAuditLog, PiiAccessLog])],
  controllers: [AuditController, ImpersonationAuditController, DsrAuditController, PiiAccessAuditController],
  // PiiAccessInterceptor is exported so main.ts can pull a real DI-resolved
  // instance (app.get(PiiAccessInterceptor), which needs AuditService
  // already injected) and register it globally with
  // app.useGlobalInterceptors(...) — same idea as main.ts already does for
  // KeycloakGuard/RolesGuard/PermissionGuard (global enhancer + per-route
  // metadata decorator gating what it actually acts on).
  providers: [AuditService, PiiAccessInterceptor],
  exports: [AuditService, PiiAccessInterceptor],
})
export class AuditModule {}
