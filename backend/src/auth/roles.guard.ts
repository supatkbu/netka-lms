import { CanActivate, ExecutionContext, Injectable, SetMetadata, ForbiddenException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

// Usage: @Roles('manager', 'admin')  — matches LMS_Project_Readiness_Package.docx
// Permission Matrix (Section 2): e.g. only manager/admin can Assign Courses.
export const Roles = (...roles: string[]) => SetMetadata("roles", roles);

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    // Method-level @Roles(...) wins when present; otherwise fall back to a
    // controller-level @Roles(...) (e.g. PermissionsController, which is
    // @Roles("admin") on the whole class with no per-method decorators —
    // reading only getHandler() here previously missed that entirely and
    // left every /permissions/* route open to any authenticated user).
    const required = this.reflector.getAllAndOverride<string[]>("roles", [context.getHandler(), context.getClass()]);
    if (!required) return true; // no @Roles(...) anywhere on this route = open to any logged-in user

    const { user } = context.switchToHttp().getRequest();
    // Admin bypasses every role check, full stop — not just when a decorator
    // happens to list "admin" explicitly. Previously every @Roles(...) that
    // wanted admin to pass had to remember to include it by hand (still true
    // today, purely by convention); a route written as @Roles("manager")
    // alone would incorrectly 403 admin. This makes "admin can reach
    // everything" a real guarantee of the guard, not a per-decorator habit.
    if (user?.roles?.includes("admin")) return true;

    const allowed = user?.roles?.some((r: string) => required.includes(r));
    if (!allowed) {
      throw new ForbiddenException(`Requires one of roles: ${required.join(", ")}`);
    }
    return true;
  }
}
