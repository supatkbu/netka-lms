import { Body, Controller, Get, Param, Post, Req } from "@nestjs/common";
import { IsOptional, IsString } from "class-validator";
import { AuditService } from "./audit.service";
import { Roles } from "../auth/roles.guard";

// GET /audit/users/:userId — admin-only history of org/HR edits made to
// this user (department, position, manager, mentor, role tier changes).
@Controller("audit/users")
@Roles("admin")
export class AuditController {
  constructor(private readonly service: AuditService) {}

  @Get(":userId")
  listForUser(@Param("userId") userId: string) {
    return this.service.listForUser(userId);
  }
}

class LogImpersonationDto {
  @IsString()
  targetUserId: string;

  @IsOptional()
  @IsString()
  targetDisplayName?: string;

  @IsOptional()
  @IsString()
  adminDisplayName?: string;

  @IsOptional()
  @IsString()
  route?: string;
}

// POST /audit/impersonation — called once per "view as employee" switch
// (frontend/lib/useEffectiveUserId.ts), not per subsequent API call, so this
// stays cheap: one row per admin employee-switch, not per page load/request.
// GET /audit/impersonation — admin-only list of recent impersonation events,
// the main mitigation for "any admin can view any employee's data with no
// finer-grained permission gating" — makes it fully reviewable after the fact.
@Controller("audit/impersonation")
@Roles("admin")
export class ImpersonationAuditController {
  constructor(private readonly service: AuditService) {}

  @Post()
  async log(@Body() dto: LogImpersonationDto, @Req() req: any) {
    // adminUserId comes from the verified JWT (req.user.sub), never trusted
    // from the request body — same convention as changedBy in
    // department.controller.ts/team.controller.ts, so it can't be spoofed to
    // attribute an impersonation event to a different admin.
    await this.service.recordImpersonation({
      adminUserId: req.user?.sub,
      adminDisplayName: dto.adminDisplayName,
      targetUserId: dto.targetUserId,
      targetDisplayName: dto.targetDisplayName,
      route: dto.route,
    });
    return { ok: true };
  }

  @Get()
  list() {
    return this.service.listImpersonation();
  }
}
