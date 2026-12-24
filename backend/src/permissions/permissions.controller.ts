import { Body, Controller, Delete, Get, Param, Post, Query, Req, Res } from "@nestjs/common";
import { IsBoolean, IsIn, IsNotEmpty, IsOptional, IsString } from "class-validator";
import { PermissionsService } from "./permissions.service";
import { Roles } from "../auth/roles.guard";
import { Permission } from "./permission.guard";
import { RoleTier } from "../org-structure/role-tier.entity";

class SetOverrideDto {
  @IsString()
  @IsNotEmpty()
  permissionKey: string;

  @IsBoolean()
  granted: boolean;

  @IsOptional()
  @IsString()
  userDisplayName?: string;

  @IsOptional()
  @IsString()
  setByAdminDisplayName?: string;
}

class SetRoleTierDto {
  @IsIn(["employee", "manager", "executive", "admin"])
  roleTier: RoleTier;

  @IsOptional()
  @IsString()
  changedByDisplayName?: string;

  @IsOptional()
  @IsString()
  targetUserDisplayName?: string;
}

// Admin-only individual-user permission management — real per-user
// exceptions layered on top of the role_tiers default catalog (see
// PermissionsService). Every route here is @Roles("admin") since granting/
// revoking someone else's access is inherently an admin action.
@Controller("permissions")
@Roles("admin")
export class PermissionsController {
  constructor(private readonly service: PermissionsService) {}

  @Get("users")
  listUsers() {
    return this.service.listUsersWithRoles();
  }

  @Get(":userId")
  getEffective(@Param("userId") userId: string, @Query("roleTier") roleTier: RoleTier) {
    return this.service.getEffectivePermissions(userId, roleTier);
  }

  @Get(":userId/role-tier")
  async getRoleTier(@Param("userId") userId: string) {
    return { roleTier: await this.service.getUserRoleTier(userId) };
  }

  @Get(":userId/role-tier/original")
  async getOriginalRoleTier(@Param("userId") userId: string) {
    return { originalRoleTier: await this.service.getOriginalRoleTier(userId) };
  }

  // Reassigns a user's role tier — a real Keycloak role-mapping change, not
  // cosmetic, so it's additionally gated behind the same "จัดการสิทธิ์
  // ผู้ใช้งาน" permission key the rest of this admin-only controller's
  // actions conceptually fall under (defense in depth beyond @Roles("admin")
  // above, and the one place in this controller that opts into the
  // per-user-overridable permission layer).
  @Post(":userId/role-tier")
  @Permission("จัดการสิทธิ์ผู้ใช้งาน")
  setRoleTier(@Param("userId") userId: string, @Body() dto: SetRoleTierDto, @Req() req: any) {
    return this.service.setUserRoleTier(
      userId,
      dto.roleTier,
      req.user?.sub,
      dto.changedByDisplayName,
      dto.targetUserDisplayName
    );
  }

  // Sets a new random temporary password (owner must change it at next login)
  // and returns it ONCE — same permission gate as a role change, since it
  // controls access to someone else's account.
  @Post(":userId/reset-password")
  @Permission("จัดการสิทธิ์ผู้ใช้งาน")
  async resetPassword(@Param("userId") userId: string, @Req() req: any, @Res({ passthrough: true }) res: any) {
    res.setHeader("Cache-Control", "no-store");
    return this.service.resetUserPassword(userId, req.user?.sub);
  }

  @Post(":userId")
  setOverride(@Param("userId") userId: string, @Body() dto: SetOverrideDto, @Req() req: any) {
    return this.service.setOverride(
      userId,
      dto.userDisplayName,
      dto.permissionKey,
      dto.granted,
      req.user?.sub,
      dto.setByAdminDisplayName
    );
  }

  @Delete(":userId/:permissionKey")
  removeOverride(@Param("userId") userId: string, @Param("permissionKey") permissionKey: string) {
    return this.service.removeOverride(userId, decodeURIComponent(permissionKey));
  }
}
