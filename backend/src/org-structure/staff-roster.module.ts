import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { KeycloakAdminModule } from "../common/keycloak/keycloak-admin.module";
import { DepartmentModule } from "../department/department.module";
import { UserDepartment } from "../department/user-department.entity";
import { TeamMembership } from "../team/team-membership.entity";
import { OrgUnit } from "./org-unit.entity";
import { UserOrgUnit } from "./org-structure.entities";
import { StaffAutoClaimInterceptor } from "./staff-auto-claim.interceptor";
import { StaffRosterController } from "./staff-roster.controller";
import { StaffRoster } from "./staff-roster.entity";
import { StaffRosterService } from "./staff-roster.service";

@Module({
  imports: [
    TypeOrmModule.forFeature([StaffRoster, UserDepartment, UserOrgUnit, OrgUnit, TeamMembership]),
    KeycloakAdminModule,
    DepartmentModule,
  ],
  controllers: [StaffRosterController],
  providers: [StaffRosterService, StaffAutoClaimInterceptor],
  exports: [StaffRosterService, StaffAutoClaimInterceptor],
})
export class StaffRosterModule {}
