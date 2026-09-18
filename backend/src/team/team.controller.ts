import { Body, Controller, ForbiddenException, Get, Param, Patch, Post, Put, Query, Req } from "@nestjs/common";
import { ArrayMinSize, IsArray, IsNotEmpty, IsOptional, IsString, MaxLength } from "class-validator";
import { TeamService } from "./team.service";
import { Roles } from "../auth/roles.guard";
import { Permission } from "../permissions/permission.guard";

class SetMembershipDto {
  @IsString()
  @IsNotEmpty()
  managerId: string;

  @IsOptional()
  @IsString()
  position?: string;

  @IsOptional()
  @IsString()
  userDisplayName?: string;

  @IsOptional()
  @IsString()
  managerDisplayName?: string;

  @IsOptional()
  @IsString()
  mentorId?: string;

  @IsOptional()
  @IsString()
  mentorDisplayName?: string;

  @IsOptional()
  @IsString()
  changedByDisplayName?: string;
}

class AppointManagerDto {
  @IsArray()
  @ArrayMinSize(1, { message: "ต้องเลือกลูกทีมอย่างน้อย 1 คน" })
  @IsString({ each: true })
  reportUserIds: string[];

  @IsOptional()
  @IsString()
  managerDisplayName?: string;

  @IsOptional()
  @IsString()
  changedByDisplayName?: string;
}

class AskTeamQuestionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500, { message: "คำถามยาวเกินไป (ไม่เกิน 500 ตัวอักษร)" })
  question: string;
}

class CreateRequestDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsOptional()
  @IsString()
  userDisplayName?: string;

  @IsString()
  @IsNotEmpty()
  courseId: string;

  @IsOptional()
  @IsString()
  reason?: string;
}

class RejectRequestDto {
  @IsString()
  @IsNotEmpty()
  reason: string;
}

// PUT  /team/members/:userId               — admin assigns an employee's manager + position
// GET  /team/members/:userId                — look up a user's manager/team-membership record
// GET  /team/managers/:managerId/members    — a manager's real team roster
// POST /team/managers/:userId/appoint       — atomic "แต่งตั้งเป็นหัวหน้างาน": sets Keycloak role
//                                             tier to manager AND assigns >=1 direct report, together
// GET  /team/dashboard                      — Team Dashboard aggregation
// POST /team/:managerId/ask                 — grounded natural-language Q&A about own team (see TeamService.askAboutTeam)
@Controller("team")
export class TeamController {
  constructor(private readonly service: TeamService) {}

  @Put("members/:userId")
  @Roles("admin")
  setMembership(@Param("userId") userId: string, @Body() dto: SetMembershipDto, @Req() req: any) {
    return this.service.setMembership(
      userId,
      dto.managerId,
      dto.position,
      dto.userDisplayName,
      dto.managerDisplayName,
      dto.mentorId,
      dto.mentorDisplayName,
      req.user?.sub,
      dto.changedByDisplayName
    );
  }

  // Previously any logged-in user could pass ANY OTHER user's userId and
  // read their manager/team-membership record — same self-or-admin pattern
  // as the corrected GET managers/:managerId/members below.
  @Get("members/:userId")
  getMembership(@Param("userId") userId: string, @Req() req: any) {
    this.assertIsThisUser(userId, req);
    return this.service.getMembership(userId);
  }

  // Every real TeamMembership row — powers the /admin/users directory table.
  @Get("members")
  @Roles("admin")
  listAllMemberships() {
    return this.service.listAllMemberships();
  }

  // Previously any manager could pass ANY OTHER manager's id here and see
  // that manager's whole team — @Roles("manager", "admin") only checked
  // that the caller HAD the manager role, not that this was actually THEIR
  // team. Now a real manager only ever gets their own roster back; admin
  // still bypasses to preview any manager (see useEffectiveManagerId.ts).
  @Get("managers/:managerId/members")
  @Roles("manager", "admin")
  listTeam(@Param("managerId") managerId: string, @Req() req: any) {
    this.assertIsThisManager(managerId, req);
    return this.service.listTeam(managerId);
  }

  @Get("managers")
  @Roles("admin")
  listManagers() {
    return this.service.listManagers();
  }

  // Atomic "แต่งตั้งเป็นหัวหน้างาน" action — see TeamService.
  // appointManagerWithReports's header comment for the full data-model gap
  // this fixes. Gated behind the same "จัดการสิทธิ์ผู้ใช้งาน" permission
  // key as PermissionsController's own setRoleTier route, since this does
  // that exact same real Keycloak role-mapping change (plus the
  // TeamMembership writes) in one call.
  @Post("managers/:userId/appoint")
  @Roles("admin")
  @Permission("จัดการสิทธิ์ผู้ใช้งาน")
  appointManager(@Param("userId") userId: string, @Body() dto: AppointManagerDto, @Req() req: any) {
    return this.service.appointManagerWithReports(
      userId,
      dto.managerDisplayName,
      dto.reportUserIds,
      req.user?.sub,
      dto.changedByDisplayName
    );
  }

  // Every real employee (anyone with a TeamMembership row) — powers the
  // admin "view as พนักงาน" preview, same reasoning as listManagers above:
  // admin's own account has no real enrollments/goals worth looking at, so
  // the employee zone needs a real person to preview instead.
  @Get("employees")
  @Roles("admin")
  listEmployees() {
    return this.service.listEmployees();
  }

  @Get("dashboard")
  @Roles("manager", "admin")
  @Permission("ดูรายงานเปรียบเทียบสมาชิกในทีม") // real per-user override layer — see permissions module
  getDashboard(
    @Query("managerId") managerId: string,
    @Query("dateRange") dateRange: string,
    @Query("product") product?: string,
    @Query("status") status?: string,
    @Req() req?: any
  ) {
    this.assertIsThisManager(managerId, req);
    return this.service.getTeamDashboard(managerId, dateRange, product, status);
  }

  // Natural-language Q&A grounded ONLY in the caller's own real team data
  // (see TeamService.askAboutTeam) — reuses the EXACT same
  // assertIsThisManager guard as GET /team/dashboard above, so a manager
  // can never see another manager's team through a crafted managerId in
  // this route param, same as every other manager-scoped endpoint here.
  @Post(":managerId/ask")
  @Roles("manager", "admin")
  async askAboutTeam(@Param("managerId") managerId: string, @Body() dto: AskTeamQuestionDto, @Req() req: any) {
    this.assertIsThisManager(managerId, req);
    return this.service.askAboutTeam(managerId, dto.question);
  }

  private assertIsThisManager(managerId: string, req: any): void {
    const isAdmin = req?.user?.roles?.includes("admin");
    if (!isAdmin && req?.user?.sub !== managerId) {
      throw new ForbiddenException("ดูข้อมูลทีมได้เฉพาะทีมของตัวเองเท่านั้น");
    }
  }

  private assertIsThisUser(userId: string, req: any): void {
    const isAdmin = req?.user?.roles?.includes("admin");
    if (!isAdmin && req?.user?.sub !== userId) {
      throw new ForbiddenException("ดูข้อมูลของผู้อื่นไม่ได้");
    }
  }
}

// POST  /enrollment-requests                — employee requests approval to enroll
// GET   /enrollment-requests?userId=        — a learner's own requests (to show pending state)
// GET   /enrollment-requests?managerId=     — a manager's team's requests (read-only visibility —
//                                             managers can no longer act on these, see below)
// GET   /enrollment-requests (admin, no filter) — the real org-wide approval queue
// PATCH /enrollment-requests/:id/approve    — creates the real Enrollment (admin-only)
// PATCH /enrollment-requests/:id/reject     — requires a reason (admin-only)
//
// Approval authority moved from manager to admin-only at the user's explicit
// request — a manager could previously approve/reject their own team's
// requests; now every request (regardless of whose team) is decided by
// admin. Managers keep read-only visibility into their team's requests
// (the ?managerId= query) since that's still useful context, just no
// action buttons — see the removed handleApprove/handleReject in
// frontend/app/(app)/manager/page.tsx and the new
// frontend/app/(app)/admin/enrollment-requests/page.tsx.
@Controller("enrollment-requests")
export class EnrollmentRequestController {
  constructor(private readonly service: TeamService) {}

  @Post()
  create(@Body() dto: CreateRequestDto, @Req() req: any) {
    const callerId = req.user?.sub;
    if (!callerId) throw new ForbiddenException("ไม่พบตัวตนผู้ใช้งาน");
    const isAdmin = !!req.user?.roles?.includes("admin");
    const targetUserId = isAdmin && dto.userId ? dto.userId : callerId;
    return this.service.createRequest(targetUserId, dto.courseId, dto.reason);
  }

  @Get()
  find(@Query("userId") userId?: string, @Query("managerId") managerId?: string, @Query("status") status?: string, @Req() req?: any) {
    if (managerId) {
      const isAdmin = req?.user?.roles?.includes("admin");
      if (!isAdmin && req?.user?.sub !== managerId) {
        throw new ForbiddenException("ดูคำขอลงทะเบียนได้เฉพาะของทีมตัวเองเท่านั้น");
      }
      return this.service.listRequestsForManager(managerId, status);
    }
    if (userId) {
      const isAdmin = req?.user?.roles?.includes("admin");
      if (!isAdmin && req?.user?.sub !== userId) {
        throw new ForbiddenException("ดูคำขอลงทะเบียนของผู้อื่นไม่ได้");
      }
      return this.service.listRequestsForUser(userId);
    }
    // No userId/managerId given — the admin-only, org-wide approval queue.
    if (!req?.user?.roles?.includes("admin")) {
      throw new ForbiddenException("ดูคำขอลงทะเบียนทั้งหมดได้เฉพาะ admin เท่านั้น");
    }
    return this.service.listAllRequests(status);
  }

  @Patch(":id/approve")
  @Roles("admin")
  approve(@Param("id") id: string) {
    return this.service.approveRequest(id);
  }

  @Patch(":id/reject")
  @Roles("admin")
  reject(@Param("id") id: string, @Body() dto: RejectRequestDto) {
    return this.service.rejectRequest(id, dto.reason);
  }
}
