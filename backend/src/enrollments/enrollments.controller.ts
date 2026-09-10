import { Body, Controller, ForbiddenException, Get, Param, Patch, Post, Query, Req } from "@nestjs/common";
import { IsNotEmpty, IsOptional, IsString } from "class-validator";
import { EnrollmentsService } from "./enrollments.service";
import { CreateEnrollmentDto } from "./dto/create-enrollment.dto";
import { Roles } from "../auth/roles.guard";

class UpdateDueDateDto {
  @IsString()
  @IsNotEmpty()
  dueDate: string;
}

class WithdrawDto {
  @IsOptional()
  @IsString()
  reason?: string;
}

class UpdateExamTargetDateDto {
  // Nullable/optional, unlike UpdateDueDateDto's required dueDate above —
  // this lets the learner clear a previously-set target date, not just
  // change it (see EnrollmentsService.updateExamTargetDate).
  @IsOptional()
  @IsString()
  examTargetDate?: string | null;
}

// POST  /enrollments                    — matches API Spec section 1: /api/enrollments
// GET   /enrollments?userId             — list a user's enrollments (used by Dashboard page)
// GET   /enrollments?assignedBy         — Manager Console team roster (Section 4)
// PATCH /enrollments/:id/fail | /pass   — Retry Loop quiz result (Section 1)
@Controller("enrollments")
export class EnrollmentsController {
  constructor(private readonly service: EnrollmentsService) {}

  @Post()
  create(@Body() dto: CreateEnrollmentDto, @Req() req: any) {
    const callerId = req.user?.sub;
    if (!callerId) throw new ForbiddenException("ไม่พบตัวตนผู้ใช้งาน");
    const isAdmin = !!req.user?.roles?.includes("admin");
    const targetUserId = isAdmin && dto.userId ? dto.userId : callerId;
    // Only bypasses when an admin is enrolling THEMSELVES (no dto.userId, or
    // dto.userId === their own id) — an admin enrolling another employee via
    // this same endpoint still gets targetUserId !== callerId, so that path
    // keeps enforcing both locks exactly as today.
    const bypassLocks = isAdmin && targetUserId === callerId;
    return this.service.create(
      {
        ...dto,
        userId: targetUserId,
        type: "self",
        assignedBy: undefined,
        assignedByDisplayName: undefined,
        assignmentType: undefined,
        assignmentId: undefined,
        dueDate: undefined,
        reason: undefined,
      },
      bypassLocks
    );
  }

  // Previously neither branch checked ownership at all — any logged-in user
  // could pass ANY OTHER user's userId (their whole enrollment history) or
  // ANY OTHER manager's assignedBy id (their whole team-assignment roster)
  // and read it back. Same self-or-admin / this-manager-or-admin pattern as
  // TeamController.find (enrollment-requests) below.
  @Get()
  find(@Query("userId") userId?: string, @Query("assignedBy") assignedBy?: string, @Req() req?: any) {
    const isAdmin = req?.user?.roles?.includes("admin");
    if (assignedBy) {
      if (!isAdmin && req?.user?.sub !== assignedBy) {
        throw new ForbiddenException("ดูรายการที่มอบหมายได้เฉพาะของตัวเองเท่านั้น");
      }
      return this.service.findAllAssignedBy(assignedBy);
    }
    const targetUserId = userId ?? req?.user?.sub;
    if (!targetUserId) throw new ForbiddenException("ไม่พบตัวตนผู้ใช้งาน");
    if (!isAdmin && req?.user?.sub !== targetUserId) {
      throw new ForbiddenException("ดูรายการลงทะเบียนของผู้อื่นไม่ได้");
    }
    return this.service.findAllForUser(targetUserId);
  }

  // Admin-only manual override — a learner must pass through a real quiz
  // (quiz.service.ts's submit(), which calls these same service methods
  // directly, bypassing this HTTP route/guard entirely) for an enrollment
  // to become "passed" anywhere in the app. Previously ungated, any logged-in
  // learner could call this directly and self-mark 100%/passed without
  // taking any real assessment.
  @Patch(":id/fail")
  @Roles("admin")
  fail(@Param("id") id: string) {
    return this.service.markQuizFailed(id);
  }

  @Patch(":id/pass")
  @Roles("admin")
  pass(@Param("id") id: string) {
    return this.service.markPassed(id);
  }

  @Patch(":id/due-date")
  @Roles("manager", "admin")
  updateDueDate(@Param("id") id: string, @Body() dto: UpdateDueDateDto, @Req() req: any) {
    const callerId = req?.user?.sub;
    if (!callerId) throw new ForbiddenException("ไม่พบตัวตนผู้ใช้งาน");
    const isAdmin = !!req.user?.roles?.includes("admin");
    return this.service.updateDueDate(id, dto.dueDate, callerId, isAdmin);
  }

  // ผู้เรียนยกเลิกการลงทะเบียนของตัวเอง (ปิด gap: เดิมมีแต่ enroll ไม่มี unenroll)
  @Post(":id/withdraw")
  withdraw(@Param("id") id: string, @Body() dto: WithdrawDto, @Req() req: any) {
    return this.service.withdraw(id, req.user.sub, dto.reason);
  }

  // "กำหนดวันครบกำหนดของใบรับรอง" widget — learner-owned, no @Roles gate
  // (compare against req.user.sub server-side instead, same pattern as
  // withdraw() above) since this is the learner's own exam-readiness target,
  // not a manager/admin decision like updateDueDate above.
  @Patch(":id/exam-target-date")
  updateExamTargetDate(@Param("id") id: string, @Body() dto: UpdateExamTargetDateDto, @Req() req: any) {
    return this.service.updateExamTargetDate(id, req.user.sub, dto.examTargetDate ?? null);
  }
}
