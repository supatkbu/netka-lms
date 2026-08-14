import { Module } from "@nestjs/common";
import { KeycloakAdminClient } from "./keycloak-admin.client";

@Module({
  providers: [KeycloakAdminClient],
  exports: [KeycloakAdminClient],
})
export class KeycloakAdminModule {}
