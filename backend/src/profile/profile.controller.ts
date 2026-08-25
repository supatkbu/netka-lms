import { Body, Controller, Delete, ForbiddenException, Get, Param, Patch, Post, Put, Query, Req, Res, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { IsArray, IsDateString, IsIn as IsInValidator, IsNotEmpty, IsNumber, IsOptional, IsString, MaxLength } from "class-validator";
import { ProfileService } from "./profile.service";
import { DevelopmentPlanStatus, DevelopmentPlanGoalType } from "./development-plan-item.entity";
import { Roles } from "../auth/roles.guard";
import { LogsPiiAccess } from "../audit/pii-access.decorator";

class CreateExternalLearningDto {
  @IsString() @IsNotEmpty() userId: string;
  @IsString() @IsNotEmpty() institution: string;
  @IsString() @IsNotEmpty() subject: string;
  @IsString() @IsNotEmpty() startDate: string;
  @IsOptional() @IsString() endDate?: string;
  @IsOptional() @IsString() notes?: string;
}

class UpdateExternalLearningDto {
  @IsOptional() @IsString() institution?: string;
  @IsOptional() @IsString() subject?: string;
  @IsOptional() @IsString() startDate?: string;
  @IsOptional() @IsString() endDate?: string;
  @IsOptional() @IsString() notes?: string;
}

class SetGoalDto {
  @IsOptional()
  @IsString()
  quarterlyGoalText?: string;

  @IsOptional()
  @IsNumber()
  weeklyHoursGoal?: number;
}

class CreatePlanItemDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title: string;

  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsString() @MaxLength(160) responsibleDisplayName?: string;

  @IsOptional()
  @IsInValidator(["COURSE_COMPLETION", "CERTIFICATION_PREP", "SKILL_DEVELOPMENT", "CUSTOM"])
  goalType?: DevelopmentPlanGoalType;

  @IsOptional() @IsString() relatedCourseId?: string;
  @IsOptional() @IsDateString() deadline?: string;
  @IsOptional() @IsInValidator(["not_started", "in_progress", "completed"]) status?: DevelopmentPlanStatus;
  @IsOptional() @IsString() mentorId?: string;
  @IsOptional() @IsString() mentorDisplayName?: string;
  @IsOptional() @IsString() createdBy?: string;
}

class UpdatePlanItemDto {
  @IsOptional()
  @IsInValidator(["not_started", "in_progress", "completed"])
  status?: DevelopmentPlanStatus;

  @IsOptional() @IsString() title?: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsString() @MaxLength(160) responsibleDisplayName?: string;
  @IsOptional() @IsDateString() deadline?: string;
}

class SetCareerGoalDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsString()
  @IsNotEmpty()
  targetPosition: string;

  @IsArray()
  @IsString({ each: true })
  requiredCourseIds: string[];

  @IsOptional() @IsString() setByManagerId?: string;
  @IsOptional() @IsString() setByManagerDisplayName?: string;
}

class UpdateFeedbackDto {
  @IsString()
  @IsNotEmpty()
  text: string;
}

class CreateFeedbackDto {
  @IsString()
  @IsNotEmpty()
  authorId: string;

  @IsOptional() @IsString() authorDisplayName?: string;

  @IsInValidator(["manager", "mentor"])
  authorRole: "manager" | "mentor";

  @IsString()
  @IsNotEmpty()
  recipientId: string;

  @IsString()
  @IsNotEmpty()
  text: string;
}

// GET /profile/:userId/summary — real points/level/badges/weekly-hours/team-info
// GET /profile/:userId/goal     — this employee's own quarterly/weekly goal
// PUT /profile/:userId/goal     — set it
//
// Class-level @LogsPiiAccess() — every route here reads or writes one
// person's personal data (goals, IDP, feedback, career info, external
// learning records), so PiiAccessInterceptor logs an access-metadata row
// (audit/pii-access-log.entity.ts) for all of them.
@Controller("profile")
@LogsPiiAccess()
export class ProfileController {
  constructor(private readonly service: ProfileService) {}

  // Previously had no ownership check — any logged-in user could read any
  // other user's points/level/badges/weekly-hours/team-info just by knowing
  // their userId, same class of gap already closed on the readiness/
  // career-goal/skill-summary routes below.
  @Get(":userId/summary")
  async getSummary(@Param("userId") userId: string, @Req() req: any) {
    if (!(await this.service.canActOnBehalfOf(req.user?.sub, req.user?.roles, userId))) {
      throw new ForbiddenException("ดูข้อมูลสรุปได้เฉพาะของตัวเองหรือของสมาชิกในทีมคุณเท่านั้น");
    }
    return this.service.getSummary(userId);
  }

  // Same gap as getSummary above — this is the employee's own quarterly/
  // weekly goal, just as personal as the readiness/IDP/feedback data this
  // controller already gates.
  @Get(":userId/goal")
  async getGoal(@Param("userId") userId: string, @Req() req: any) {
    if (!(await this.service.canActOnBehalfOf(req.user?.sub, req.user?.roles, userId))) {
      throw new ForbiddenException("ดูเป้าหมายได้เฉพาะของตัวเองหรือของสมาชิกในทีมคุณเท่านั้น");
    }
    return this.service.getGoal(userId);
  }

  @Put(":userId/goal")
  async setGoal(@Param("userId") userId: string, @Body() dto: SetGoalDto, @Req() req: any) {
    const isSelf = req.user?.sub === userId;
    const isAdminPreview = req.user?.roles?.includes("admin");
    if (!isSelf && !isAdminPreview) {
      throw new ForbiddenException("แก้ไขเป้าหมายได้เฉพาะของตัวเองหรือแอดมินที่กำลังตรวจมุมมองพนักงานเท่านั้น");
    }
    return this.service.setGoal(userId, dto);
  }

  // Previously had no ownership check — any logged-in user could read any
  // other user's readiness (now including their manager-set Career Goal),
  // same class of gap already closed on the other :userId routes here.
  @Get(":userId/readiness")
  async getReadiness(@Param("userId") userId: string, @Req() req: any) {
    if (!(await this.service.canActOnBehalfOf(req.user?.sub, req.user?.roles, userId))) {
      throw new ForbiddenException("ดูความพร้อมได้เฉพาะของตัวเองหรือของสมาชิกในทีมคุณเท่านั้น");
    }
    return this.service.getReadiness(userId);
  }

  // Career Growth — real, in-app-authored "next role" (see
  // ProfileService/CareerGoal for why this doesn't need an external HR feed).
  @Get(":userId/career-goal")
  async getCareerGoal(@Param("userId") userId: string, @Req() req: any) {
    if (!(await this.service.canActOnBehalfOf(req.user?.sub, req.user?.roles, userId))) {
      throw new ForbiddenException("ดูเป้าหมายตำแหน่งถัดไปได้เฉพาะของตัวเองหรือของสมาชิกในทีมคุณเท่านั้น");
    }
    return this.service.getCareerGoal(userId);
  }

  @Post("career-goal")
  async setCareerGoal(@Body() dto: SetCareerGoalDto, @Req() req: any) {
    if (!(await this.service.canManageCareerGoal(req.user?.sub, req.user?.roles, dto.userId))) {
      throw new ForbiddenException("กำหนดตำแหน่งเป้าหมายได้เฉพาะหัวหน้างานของพนักงานหรือแอดมินที่มีสิทธิ์เท่านั้น");
    }
    return this.service.setCareerGoal({
      userId: dto.userId,
      targetPosition: dto.targetPosition,
      requiredCourseIds: dto.requiredCourseIds,
      actorId: req.user.sub,
      actorDisplayName: req.user.email,
    });
  }

  @Patch("career-goal/:userId/approve")
  async approveCareerGoal(@Param("userId") userId: string, @Req() req: any) {
    if (!(await this.service.canManageCareerGoal(req.user?.sub, req.user?.roles, userId))) {
      throw new ForbiddenException("อนุมัติเป้าหมายตำแหน่งถัดไปได้เฉพาะของสมาชิกในทีมคุณเท่านั้น");
    }
    return this.service.approveCareerGoal(userId);
  }

  // Previously had no ownership check — any logged-in user could read any
  // other user's Individual Development Plan (IDP) items just by knowing
  // their userId, same class of gap already closed on the other :userId
  // routes here (see the mutating development-plan/:itemId routes below,
  // which already gate via getDevelopmentPlanItem + canActOnBehalfOf).
  @Get(":userId/development-plan")
  async listDevelopmentPlan(@Param("userId") userId: string, @Req() req: any) {
    if (!(await this.service.canActOnBehalfOf(req.user?.sub, req.user?.roles, userId))) {
      throw new ForbiddenException("ดูแผนพัฒนาได้เฉพาะของตัวเองหรือของสมาชิกในทีมคุณเท่านั้น");
    }
    return this.service.listDevelopmentPlan(userId);
  }

  // Real per-sub-skill "จุดเด่น/ยังขาด" summary from quiz history — same
  // ownership check as the goal/IDP/feedback routes above (self, admin, or
  // this user's real manager), since it's just as personal a record.
  @Get(":userId/skill-summary")
  async getSkillSummary(@Param("userId") userId: string, @Query("courseId") courseId: string | undefined, @Req() req: any) {
    if (!(await this.service.canActOnBehalfOf(req.user?.sub, req.user?.roles, userId))) {
      throw new ForbiddenException("ดูสรุปทักษะได้เฉพาะของตัวเองหรือทีมของคุณเท่านั้น");
    }
    return this.service.getSkillSummary(userId, courseId);
  }

  // Manager Portal bulk routes — declared with a literal "team" first
  // segment, so path shape alone (3 segments vs. 2) keeps these distinct
  // from the :userId routes above, regardless of declaration order.
  //
  // These three previously had NO ownership check at all — any logged-in
  // user could read ANY manager's whole team's IDP/Feedback/skill data just
  // by guessing/knowing a managerId, the exact same class of gap this
  // controller's other routes were already fixed for.
  @Get("team/:managerId/development-plan")
  listDevelopmentPlanForTeam(@Param("managerId") managerId: string, @Req() req: any) {
    this.assertIsThisManager(managerId, req);
    return this.service.listDevelopmentPlanForTeam(managerId);
  }

  @Get("team/:managerId/feedback")
  listFeedbackForTeam(@Param("managerId") managerId: string, @Req() req: any) {
    this.assertIsThisManager(managerId, req);
    return this.service.listFeedbackForTeam(managerId);
  }

  @Get("team/:managerId/skill-summary")
  getSkillSummaryForTeam(@Param("managerId") managerId: string, @Req() req: any) {
    this.assertIsThisManager(managerId, req);
    return this.service.getSkillSummaryForTeam(managerId);
  }

  // Executive Portal — real org-wide จุดเด่น/ยังขาด rollup for a whole
  // department (see ProfileService.getSkillSummaryForDepartment), same data
  // source as the manager/employee views, just aggregated wider.
  @Get("department/:department/skill-summary")
  @Roles("executive", "admin")
  getSkillSummaryForDepartment(@Param("department") department: string) {
    return this.service.getSkillSummaryForDepartment(department);
  }

  private assertIsThisManager(managerId: string, req: any): void {
    const isAdmin = req.user?.roles?.includes("admin");
    if (!isAdmin && req.user?.sub !== managerId) {
      throw new ForbiddenException("ดูข้อมูลทีมได้เฉพาะทีมของตัวเองเท่านั้น");
    }
  }

  @Post("development-plan")
  async createDevelopmentPlanItem(@Body() dto: CreatePlanItemDto, @Req() req: any) {
    if (!(await this.service.canActOnBehalfOf(req.user?.sub, req.user?.roles, dto.userId))) {
      throw new ForbiddenException("สร้างแผนพัฒนาได้เฉพาะของตัวเองหรือของสมาชิกในทีมคุณเท่านั้น");
    }
    return this.service.createDevelopmentPlanItem({ ...dto, createdBy: req.user.sub });
  }

  @Patch("development-plan/:itemId")
  async updateDevelopmentPlanItem(@Param("itemId") itemId: string, @Body() dto: UpdatePlanItemDto, @Req() req: any) {
    const item = await this.service.getDevelopmentPlanItem(itemId);
    if (!(await this.service.canActOnBehalfOf(req.user?.sub, req.user?.roles, item.userId))) {
      throw new ForbiddenException("แก้ไขแผนพัฒนาได้เฉพาะของตัวเองหรือของสมาชิกในทีมคุณเท่านั้น");
    }
    return this.service.updateDevelopmentPlanItem(itemId, dto);
  }

  @Delete("development-plan/:itemId")
  async deleteDevelopmentPlanItem(@Param("itemId") itemId: string, @Req() req: any) {
    const item = await this.service.getDevelopmentPlanItem(itemId);
    if (!(await this.service.canActOnBehalfOf(req.user?.sub, req.user?.roles, item.userId))) {
      throw new ForbiddenException("ลบแผนพัฒนาได้เฉพาะของตัวเองหรือของสมาชิกในทีมคุณเท่านั้น");
    }
    await this.service.deleteDevelopmentPlanItem(itemId);
    return { itemId, deleted: true };
  }

  // Previously had NO ownership check — any logged-in user could read any
  // other user's Feedback notes just by knowing their userId (flagged in
  // NETKA_IMPROVEMENTS.md §6.1, same IDOR class already closed on every
  // other :userId route in this controller — this one was out of scope for
  // that earlier pass and got missed).
  @Get(":userId/feedback")
  async listFeedback(@Param("userId") userId: string, @Req() req: any) {
    if (!(await this.service.canActOnBehalfOf(req.user?.sub, req.user?.roles, userId))) {
      throw new ForbiddenException("ดู Feedback ได้เฉพาะของตัวเองหรือของสมาชิกในทีมคุณเท่านั้น");
    }
    return this.service.listFeedback(userId);
  }

  @Post("feedback")
  async createFeedback(@Body() dto: CreateFeedbackDto, @Req() req: any) {
    if (!(await this.service.canAuthorFeedback(req.user?.sub, req.user?.roles, dto.recipientId, dto.authorRole))) {
      throw new ForbiddenException("ส่ง Feedback ได้เฉพาะสมาชิกในทีม (ในฐานะหัวหน้างานหรือ mentor) ของคุณเท่านั้น");
    }
    return this.service.createFeedback(dto);
  }

  // Admin-only override — feedback was previously immutable once posted
  // (no edit/delete existed for anyone, author included).
  @Patch("feedback/:feedbackId")
  @Roles("admin")
  updateFeedback(@Param("feedbackId") feedbackId: string, @Body() dto: UpdateFeedbackDto) {
    return this.service.updateFeedback(feedbackId, dto.text);
  }

  @Delete("feedback/:feedbackId")
  @Roles("admin")
  deleteFeedback(@Param("feedbackId") feedbackId: string) {
    return this.service.deleteFeedback(feedbackId);
  }

  // The recipient's own act — not the manager/mentor who wrote it, since
  // "I've read this" only means something coming from the actual person it
  // was written to. Admin IS allowed through, same as every other write
  // route in this controller (canActOnBehalfOf) — without it, an admin
  // using "view as employee" preview to test/verify this exact flow gets a
  // silent 403 (the frontend has no error UI for it — the button just
  // reverts as if nothing happened), which is indistinguishable from the
  // feature actually being broken.
  @Patch("feedback/:feedbackId/acknowledge")
  async acknowledgeFeedback(@Param("feedbackId") feedbackId: string, @Req() req: any) {
    const isAdmin = req.user?.roles?.includes("admin");
    if (!isAdmin) {
      const note = await this.service.listFeedback(req.user?.sub).then((notes) => notes.find((n) => n.feedbackId === feedbackId));
      if (!note) {
        throw new ForbiddenException("ยอมรับ Feedback ได้เฉพาะของตัวเองเท่านั้น");
      }
    }
    return this.service.acknowledgeFeedback(feedbackId);
  }

  @Get(":userId/external-learning")
  async listExternalLearning(@Param("userId") userId: string, @Req() req: any) {
    if (!(await this.service.canActOnBehalfOf(req.user?.sub, req.user?.roles, userId))) {
      throw new ForbiddenException("ดูข้อมูลการเรียนภายนอกได้เฉพาะของตัวเองหรือของสมาชิกในทีมคุณเท่านั้น");
    }
    return this.service.listExternalLearning(userId);
  }

  @Post("external-learning")
  async createExternalLearning(@Body() dto: CreateExternalLearningDto, @Req() req: any) {
    if (!(await this.service.canActOnBehalfOf(req.user?.sub, req.user?.roles, dto.userId))) {
      throw new ForbiddenException("เพิ่มข้อมูลการเรียนภายนอกได้เฉพาะของตัวเองหรือของสมาชิกในทีมคุณเท่านั้น");
    }
    return this.service.createExternalLearningRecord(dto);
  }

  @Patch("external-learning/:recordId")
  async updateExternalLearning(@Param("recordId") recordId: string, @Body() dto: UpdateExternalLearningDto, @Req() req: any) {
    const record = await this.service.getExternalLearningRecord(recordId);
    if (!(await this.service.canActOnBehalfOf(req.user?.sub, req.user?.roles, record.userId))) {
      throw new ForbiddenException("แก้ไขข้อมูลการเรียนภายนอกได้เฉพาะของตัวเองหรือของสมาชิกในทีมคุณเท่านั้น");
    }
    return this.service.updateExternalLearningRecord(recordId, dto);
  }

  @Delete("external-learning/:recordId")
  async deleteExternalLearning(@Param("recordId") recordId: string, @Req() req: any) {
    const record = await this.service.getExternalLearningRecord(recordId);
    if (!(await this.service.canActOnBehalfOf(req.user?.sub, req.user?.roles, record.userId))) {
      throw new ForbiddenException("ลบข้อมูลการเรียนภายนอกได้เฉพาะของตัวเองหรือของสมาชิกในทีมคุณเท่านั้น");
    }
    await this.service.deleteExternalLearningRecord(recordId);
    return { recordId, deleted: true };
  }

  @Post("external-learning/:recordId/certificate")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 10 * 1024 * 1024 } }))
  async uploadExternalLearningCertificate(
    @Param("recordId") recordId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req: any
  ) {
    const record = await this.service.getExternalLearningRecord(recordId);
    if (!(await this.service.canActOnBehalfOf(req.user?.sub, req.user?.roles, record.userId))) {
      throw new ForbiddenException("แนบไฟล์ใบประกาศได้เฉพาะของตัวเองหรือของสมาชิกในทีมคุณเท่านั้น");
    }
    return this.service.uploadExternalLearningCertificate(recordId, file);
  }

  @Get("external-learning/:recordId/certificate")
  async downloadExternalLearningCertificate(@Param("recordId") recordId: string, @Req() req: any, @Res() res: Response) {
    const record = await this.service.getExternalLearningRecord(recordId);
    if (!(await this.service.canActOnBehalfOf(req.user?.sub, req.user?.roles, record.userId))) {
      throw new ForbiddenException("ดาวน์โหลดไฟล์ใบประกาศได้เฉพาะของตัวเองหรือของสมาชิกในทีมคุณเท่านั้น");
    }
    const { record: r, stream } = await this.service.getExternalLearningCertificateStream(recordId);
    res.setHeader("Content-Type", r.certificateMimeType || "application/octet-stream");
    res.setHeader("Content-Disposition", `inline; filename="${r.certificateFileName}"`);
    (stream as any).pipe(res);
  }
}
