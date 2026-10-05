import { Body, Controller, Delete, ForbiddenException, Get, Param, Post, Put, Query, Req, Res } from "@nestjs/common";
import { Response } from "express";
import { IsArray, IsNotEmpty, IsNumber, IsOptional, IsString, Max, Min } from "class-validator";
import { Roles } from "../auth/roles.guard";
import { Permission } from "../permissions/permission.guard";
import { SkillWorkspaceService } from "./skill-workspace.service";
import { SkillEvaluationService } from "../skill-evaluation/skill-evaluation.service";
import { SKILL_PERM } from "./skill-permissions";
import { SkillSuggestionService } from "./skill-suggestion.service";
import { SkillWorkspaceSummaryService } from "./skill-workspace-summary.service";
import { assertSkillSemantic } from "../competency/skill-semantics";

class RecordAssessmentDto {
  @IsString() @IsNotEmpty() skillName: string;
  @IsNumber() @Min(0) @Max(100) score: number;
  @IsOptional() @IsString() comment?: string;
}

class UpsertRuleDto {
  @IsOptional() @IsNumber() @Min(0) @Max(100) passScore?: number;
  @IsOptional() @IsNumber() @Min(0) requiredCovered?: number;
  @IsOptional() @IsNumber() @Min(1) reassessMonths?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) managerWeight?: number;
  @IsOptional() @IsArray() @IsString({ each: true }) mustHave?: string[];
  @IsOptional() @IsString() note?: string;
}

// Skill Workspace (/admin/skill-workspace) — API หลังบ้านตัวจริง แทนที่
// "app/api/skills/route.ts" ที่เอกสารออกแบบต้นฉบับเสนอ (ไม่มีอยู่จริงในสถาปัตยกรรม
// ของระบบนี้ — frontend ไม่มี route handler ของตัวเอง, /api/* ทั้งหมด proxy ไป
// backend นี้ตาม next.config.js rewrites เดียวกันทุก endpoint) ดู
// frontend/lib/skills/* + frontend/app/(app)/admin/skill-workspace/page.tsx
//
// GET  /skill-workspace/:employeeId              — ข้อมูลจริง (evidence/history,
//                                                    isMock=true ถ้า evidence ว่าง)
// POST /skill-workspace/:employeeId/assessments   — หัวหน้าบันทึกผลประเมินทักษะ
//                                                    (skill.assess) — เขียนลง
//                                                    manager_skill_evaluations
//                                                    ตารางเดิมที่มีอยู่แล้ว
//                                                    (skill-evaluation module)
//                                                    ไม่สร้างตาราง manager_
//                                                    assessments ใหม่ซ้ำซ้อน
//                                                    ตามที่เอกสารต้นฉบับเสนอ
// GET  /skill-workspace/rules                     — เกณฑ์รายแผนกทั้งหมด
// PUT  /skill-workspace/rules/:department         — แก้เกณฑ์รายแผนก (skill.manage_rules, admin)
@Controller("skill-workspace")
export class SkillWorkspaceController {
  constructor(
    private readonly service: SkillWorkspaceService,
    private readonly evaluations: SkillEvaluationService,
    private readonly suggestions: SkillSuggestionService,
    private readonly summaries: SkillWorkspaceSummaryService
  ) {}

  // "rules" routes must be declared before ":employeeId" — Nest/Express match in
  // declaration order, so GET /skill-workspace/rules would otherwise be caught
  // by getWorkspace("rules") and listRules would never run.
  @Get("rules")
  @Roles("admin")
  @Permission(SKILL_PERM.MANAGE_RULES)
  listRules() {
    return this.service.listRules();
  }

  // ทักษะที่เกี่ยวกับแผนก/ทีมนี้จริง — ใช้เป็นตัวเลือกแนะนำของ "ทักษะบังคับ"
  @Get("rules/:department/suggested-skills")
  @Roles("admin")
  @Permission(SKILL_PERM.MANAGE_RULES)
  suggestedSkills(@Param("department") department: string) {
    return this.suggestions.suggestForDepartment(department);
  }

  @Put("rules/:department")
  @Roles("admin")
  @Permission(SKILL_PERM.MANAGE_RULES)
  upsertRule(@Param("department") department: string, @Body() dto: UpsertRuleDto, @Req() req: any) {
    return this.service.upsertRule(department, dto, req.user?.sub);
  }

  // ถอนการอนุมัตินโยบายของแผนก — คะแนนรวมของแผนกนั้นหยุดแสดงทันที
  @Delete("rules/:department")
  @Roles("admin")
  @Permission(SKILL_PERM.MANAGE_RULES)
  deleteRule(@Param("department") department: string, @Req() req: any) {
    return this.service.deleteRule(department, req.user?.sub);
  }

  // แอดมิน: ผลทักษะพนักงานทุกคนในตารางเดียว + export .xlsx (ต้องอยู่ก่อน ":employeeId")
  @Get("admin/summary")
  @Roles("admin")
  adminSummary() {
    return this.summaries.summary();
  }

  @Get("admin/summary/export")
  @Roles("admin")
  async exportSummary(@Res() res: Response) {
    const wb = await this.summaries.buildWorkbook();
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="skill-results-${stamp}.xlsx"`);
    await wb.xlsx.write(res);
    res.end();
  }

  // หัวหน้างาน: heatmap ระดับทักษะของลูกทีมตัวเอง (admin ส่ง ?managerId= ดูทีมใครก็ได้)
  @Get("team")
  @Roles("manager", "admin")
  teamOverview(@Query("managerId") managerId: string | undefined, @Req() req: any) {
    const isAdmin = (req.user?.roles ?? []).includes("admin");
    return this.service.teamOverview(isAdmin && managerId ? managerId : req.user?.sub);
  }

  // หัวหน้าแผนก/ผู้บริหาร: ภาพรวมแผนก (จำนวนคนต่อทักษะ ไม่เปิดรายบุคคล) + ทักษะเสี่ยง
  @Get("departments/:department/overview")
  @Roles("executive", "admin")
  departmentOverview(@Param("department") department: string) {
    return this.service.departmentOverview(department);
  }

  // คอร์สที่เผยแพร่แล้ว → ทักษะที่ได้เมื่อเรียนผ่าน (ข้อมูลแคตตาล็อก ทุกคนที่ login ดูได้)
  @Get("course-skills")
  courseSkills() {
    return this.service.courseSkillCatalog();
  }

  @Get(":employeeId/learning-map")
  async learningMap(@Param("employeeId") employeeId: string, @Req() req: any) {
    if (!(await this.service.canView(req.user?.sub, req.user?.roles, employeeId))) {
      throw new ForbiddenException("ดู Skill Profile ได้เฉพาะของตัวเอง, ของทีม (หัวหน้างาน), หรือ admin เท่านั้น");
    }
    return this.service.learningMap(employeeId, { callerId: req.user?.sub, callerRoles: req.user?.roles });
  }

  @Get(":employeeId")
  async getWorkspace(@Param("employeeId") employeeId: string, @Req() req: any) {
    if (!(await this.service.canView(req.user?.sub, req.user?.roles, employeeId))) {
      throw new ForbiddenException("ดู Skill Profile ได้เฉพาะของตัวเอง, ของทีม (หัวหน้างาน), หรือ admin เท่านั้น");
    }
    return this.service.getWorkspace(employeeId, { callerId: req.user?.sub, callerRoles: req.user?.roles });
  }

  // แผนการเรียนรู้ของทักษะเดียว (ทักษะที่เลือกบนเรดาร์ หรือทักษะที่อยากเพิ่ม) —
  // สิทธิ์เดียวกับการดู workspace
  @Get(":employeeId/learning-plan/:skillName")
  async learningPlan(@Param("employeeId") employeeId: string, @Param("skillName") skillName: string, @Req() req: any) {
    if (!(await this.service.canView(req.user?.sub, req.user?.roles, employeeId))) {
      throw new ForbiddenException("ดู Skill Profile ได้เฉพาะของตัวเอง, ของทีม (หัวหน้างาน), หรือ admin เท่านั้น");
    }
    return this.service.learningPlan(employeeId, skillName, { callerId: req.user?.sub, callerRoles: req.user?.roles });
  }

  @Post(":employeeId/assessments")
  @Permission(SKILL_PERM.ASSESS)
  async recordAssessment(@Param("employeeId") employeeId: string, @Body() dto: RecordAssessmentDto, @Req() req: any) {
    assertSkillSemantic(dto.skillName);
    if (!(await this.service.canManageEvidence(req.user?.sub, req.user?.roles, employeeId))) {
      throw new ForbiddenException("ประเมินทักษะได้เฉพาะหัวหน้าของสมาชิกในทีมคุณ (หรือ admin) เท่านั้น");
    }
    // เขียนลง manager_skill_evaluations ตัวจริง (skill-evaluation module) —
    // ดูคอมเมนต์ด้านบน class นี้ว่าทำไมไม่สร้าง manager_assessments ใหม่
    const evaluation = await this.evaluations.create({
      userId: employeeId,
      evaluatorId: req.user?.sub,
      evaluatorDisplayName: req.user?.name,
      skillName: dto.skillName,
      score: dto.score,
      comment: dto.comment,
    });
    // ไม่เขียน skill_history ซ้ำที่นี่ — listHistory ผสม manager_skill_evaluations
    // เข้ามาตอนอ่านอยู่แล้ว เขียนสองที่จะทำให้ผลประเมินเดียวแสดงซ้ำ 2 แถว
    return evaluation;
  }

}
