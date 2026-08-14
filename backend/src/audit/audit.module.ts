import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { OrgAuditLog } from "./org-audit-log.entity";
import { ImpersonationAuditLog } from "./impersonation-audit-log.entity";
import { AuditService } from "./audit.service";
import { AuditController, ImpersonationAuditController } from "./audit.controller";

@Module({
  imports: [TypeOrmModule.forFeature([OrgAuditLog, ImpersonationAuditLog])],
  controllers: [AuditController, ImpersonationAuditController],
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
