import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { UserPermissionOverride } from "./user-permission-override.entity";
import { RoleTierDefinition } from "../org-structure/role-tier.entity";
import { PermissionsService } from "./permissions.service";
import { PermissionsController } from "./permissions.controller";
import { KeycloakAdminModule } from "../common/keycloak/keycloak-admin.module";
import { AuditModule } from "../audit/audit.module";
import { PresenceModule } from "../presence/presence.module";

@Module({
  imports: [
    TypeOrmModule.forFeature([UserPermissionOverride, RoleTierDefinition]),
    KeycloakAdminModule,
    AuditModule,
    PresenceModule,
  ],
  controllers: [PermissionsController],
  providers: [PermissionsService],
  exports: [PermissionsService],
})
export class PermissionsModule {}
