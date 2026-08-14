import { Body, Controller, ForbiddenException, Get, Param, Post, Query, Req } from "@nestjs/common";
import { IsIn, IsNotEmpty, IsOptional, IsString } from "class-validator";
import { DiscussionModerationService } from "./discussion-moderation.service";
import { DiscussionTopicService } from "./discussion-topic.service";
import { Roles } from "../auth/roles.guard";
import { Permission } from "../permissions/permission.guard";

const REPORT_REASONS = ["off_topic", "personal_data_leak", "secret_leak", "harassment", "spam", "duplicate", "other"];

class CreateReportDto {
  @IsOptional() @IsString() topicId?: string;
  @IsOptional() @IsString() replyId?: string;
  @IsIn(REPORT_REASONS) reason: string;
  @IsOptional() @IsString() details?: string;
  @IsOptional() @IsString() reportedByDisplayName?: string;
}

class ResolveReportDto {
  @IsIn(["actioned", "dismissed"]) status: "actioned" | "dismissed";
  @IsOptional() @IsString() resolvedByDisplayName?: string;
  @IsOptional() @IsString() resolutionNote?: string;
}

class HideReplyDto {
  @IsString() @IsNotEmpty() reason: string;
  @IsOptional() @IsString() actedByDisplayName?: string;
}

class SuspendDto {
  @IsString() @IsNotEmpty() reason: string;
  @IsOptional() suspendedByDisplayName?: string;
  @IsOptional() days?: number;
}

@Controller("discussion")
export class DiscussionModerationController {
  constructor(private readonly service: DiscussionModerationService, private readonly topics: DiscussionTopicService) {}

  @Post("reports")
  createReport(@Body() dto: CreateReportDto, @Req() req: any) {
    return this.service.createReport(dto as any, req.user?.sub, dto.reportedByDisplayName);
  }

  // Workflow 33 ("Discussion") — no @Roles(...) here anymore: admin/manager
  // still get full access, but a course Instructor or product SME (real
  // per-user permission grant, see /admin/permissions) can now reach these
  // too. The actual check happens inside the service (canModerateTopic),
  // since it needs to resolve the report/reply/topic's course/product first
  // to know WHICH Instructor:<courseId>/SME:<productTag> grant applies —
  // a @Roles(...) guard can't see that far.
  @Get("reports")
  listReports(@Query("status") status: "open" | "actioned" | "dismissed" | undefined, @Req() req: any) {
    return this.service.listReports(status, req.user?.sub, req.user?.roles);
  }

  @Post("reports/:id/resolve")
  resolveReport(@Param("id") id: string, @Body() dto: ResolveReportDto, @Req() req: any) {
    return this.service.resolveReport(id, dto.status, req.user?.sub, dto.resolvedByDisplayName, req.user?.roles, dto.resolutionNote);
  }

  @Post("replies/:id/hide")
  hideReply(@Param("id") id: string, @Body() dto: HideReplyDto, @Req() req: any) {
    return this.service.hideReply(id, dto.reason, req.user?.sub, dto.actedByDisplayName, req.user?.roles);
  }

  @Post("replies/:id/restore")
  restoreReply(@Param("id") id: string, @Body() dto: HideReplyDto, @Req() req: any) {
    return this.service.restoreReply(id, dto.reason, req.user?.sub, dto.actedByDisplayName, req.user?.roles);
  }

  @Post("users/:userId/suspend")
  @Roles("admin")
  suspend(@Param("userId") userId: string, @Body() dto: SuspendDto, @Req() req: any) {
    return this.service.suspendUser(userId, dto.reason, req.user?.sub, dto.suspendedByDisplayName, dto.days);
  }

  @Post("users/:userId/lift-suspension")
  @Roles("admin")
  liftSuspension(@Param("userId") userId: string, @Body() dto: HideReplyDto, @Req() req: any) {
    return this.service.liftSuspension(userId, req.user?.sub, dto.actedByDisplayName, dto.reason);
  }

  @Get("moderation-logs")
  @Roles("admin")
  moderationLogs() {
    return this.service.listModerationLogs();
  }

  @Get("suspensions")
  @Roles("admin")
  suspensions() {
    return this.service.listSuspensions();
  }

  @Get("score/:userId")
  score(@Param("userId") userId: string) {
    return this.service.score(userId);
  }

  // @Roles("manager", "admin") only checked that the caller HAD the manager
  // role, not that managerId was actually THEIR OWN id — any manager could
  // pass ANY OTHER manager's id and see that manager's discussion insights.
  // Same fix already applied to team.controller.ts's GET
  // managers/:managerId/members (see assertIsThisManager there).
  @Get("manager-dashboard")
  @Roles("manager", "admin")
  @Permission("ดูข้อมูลเชิงลึกกระดานสนทนา")
  managerDashboard(@Query("managerId") managerId: string, @Req() req: any) {
    const isAdmin = req.user?.roles?.includes("admin");
    if (!isAdmin && req.user?.sub !== managerId) {
      throw new ForbiddenException("ดูข้อมูลเชิงลึกได้เฉพาะทีมของตัวเองเท่านั้น");
    }
    return this.service.managerDashboard(managerId);
  }

  @Get("executive-insights")
  @Roles("executive", "admin")
  @Permission("ดูข้อมูลเชิงลึกกระดานสนทนา")
  executiveInsights() {
    return this.service.executiveInsights();
  }
}
