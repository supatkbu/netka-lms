import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { PermissionsService } from "./permissions.service";
import { RoleTier } from "../org-structure/role-tier.entity";

// Usage: @Permission("มอบหมายรายวิชา") — checks the real, admin-editable
// per-user permission catalog (role_tiers default + user_permission_overrides),
// layered on top of (not instead of) the existing @Roles(...) check on the
// same route. Only a small, deliberately-chosen set of routes carry this
// today (see each controller's comment) — most routes still rely on
// @Roles(...) alone, same as before this existed.
const TIERS: RoleTier[] = ["employee", "manager", "executive", "admin"];
export const Permission = (key: string) => SetMetadata("permission", key);

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private reflector: Reflector, private permissions: PermissionsService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.get<string>("permission", context.getHandler());
    if (!required) return true; // no @Permission(...) on this route = unaffected by this guard

    const { user } = context.switchToHttp().getRequest();
    // Same unconditional admin bypass as RolesGuard — a permission override
    // system doesn't get to accidentally lock admin out of their own app.
    if (user?.roles?.includes("admin")) return true;

    const roleTier = TIERS.find((t) => user?.roles?.includes(t));
    const allowed = await this.permissions.hasPermission(user?.sub, roleTier, required);
    if (!allowed) {
      throw new ForbiddenException(`คุณไม่มีสิทธิ์ "${required}" — กรุณาติดต่อแอดมินหากคิดว่าควรมีสิทธิ์นี้`);
    }
    return true;
  }
}
