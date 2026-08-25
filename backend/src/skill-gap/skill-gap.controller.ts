import { Controller, ForbiddenException, Get, Param, Req } from "@nestjs/common";
import { SkillGapService } from "./skill-gap.service";
import { Roles } from "../auth/roles.guard";

// GET /skill-gap/:userId — matches API Spec: /api/skill-gap/{userId}
@Controller("skill-gap")
export class SkillGapController {
  constructor(private readonly service: SkillGapService) {}

  @Get(":userId/status")
  async getStatus(@Param("userId") userId: string, @Req() req: any) {
    if (!(await this.service.canViewSkillGap(req.user?.sub, req.user?.roles, userId))) {
      throw new ForbiddenException("ดูสถานะทักษะได้เฉพาะของตัวเองหรือสมาชิกในทีมของคุณเท่านั้น");
    }
    return this.service.getIndividualStatus(userId);
  }

  @Get(":userId")
  async findForUser(@Param("userId") userId: string, @Req() req: any) {
    if (!(await this.service.canViewSkillGap(req.user?.sub, req.user?.roles, userId))) {
      throw new ForbiddenException("ดูช่องว่างทักษะได้เฉพาะของตัวเองหรือของสมาชิกในทีมคุณเท่านั้น");
    }
    return this.service.findForUser(userId);
  }

  @Get(":userId/recommendations")
  async recommend(@Param("userId") userId: string, @Req() req: any) {
    if (!(await this.service.canViewSkillGap(req.user?.sub, req.user?.roles, userId))) {
      throw new ForbiddenException("ดูคำแนะนำได้เฉพาะของตัวเองหรือของสมาชิกในทีมคุณเท่านั้น");
    }
    return this.service.recommendCourses(userId);
  }

  // Workflow 21's "แนะนำ Course หรือ Learning Path" — same ownership rule as
  // /recommendations above, just grouped into ordered tracks.
  @Get(":userId/learning-path")
  async learningPath(@Param("userId") userId: string, @Req() req: any) {
    if (!(await this.service.canViewSkillGap(req.user?.sub, req.user?.roles, userId))) {
      throw new ForbiddenException("ดู Learning Path ได้เฉพาะของตัวเองหรือของสมาชิกในทีมคุณเท่านั้น");
    }
    return this.service.recommendLearningPath(userId);
  }

  // "team/:managerId" is 2 segments vs. :userId's 1, so this never collides
  // with the routes above regardless of declaration order.
  //
  // Previously had NO ownership check at all — any logged-in user could
  // read any manager's whole team's skill-gap data just by guessing/knowing
  // a managerId, the same class of gap already closed on the equivalent
  // development-plan/feedback/skill-summary team routes in profile.controller.ts.
  @Get("team/:managerId")
  getSkillGapSummaryForTeam(@Param("managerId") managerId: string, @Req() req: any) {
    const isAdmin = req.user?.roles?.includes("admin");
    if (!isAdmin && req.user?.sub !== managerId) {
      throw new ForbiddenException("ดูข้อมูลทีมได้เฉพาะทีมของตัวเองเท่านั้น");
    }
    return this.service.getSkillGapSummaryForTeam(managerId);
  }

  // Executive Portal — real per-department Competency Framework rollup (see
  // SkillGapService.getDepartmentCompetencySummary).
  @Get("department/:department")
  @Roles("executive", "admin")
  getDepartmentCompetencySummary(@Param("department") department: string) {
    return this.service.getDepartmentCompetencySummary(department);
  }
}
