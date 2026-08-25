import { Body, Controller, ForbiddenException, Get, Param, Post, Req } from "@nestjs/common";
import { IsArray, IsNotEmpty, IsNumber, IsOptional, IsString, Max, Min, ValidateNested } from "class-validator";
import { Type } from "class-transformer";
import { ProgressService } from "./progress.service";
import { LogsPiiAccess } from "../audit/pii-access.decorator";

// Workflow 28 ("การประเมินโดยหัวหน้า") ขั้นตอน 7 "ให้คะแนน Skill" — ต่อ skill
// หนึ่งแถว, เขียนเป็น ManagerSkillEvaluation (ดู ProgressService.createCourseEvaluation)
class SkillScoreDto {
  @IsString() @IsNotEmpty() skillName: string;
  @IsNumber() @Min(0) @Max(100) score: number;
}

// Workflow 28 ขั้นตอน 4-9 ("ประเมินการนำไปใช้งานจริง/คุณภาพงาน/พฤติกรรม" ->
// "ให้คะแนน Skill" -> "เขียนข้อเสนอแนะ" -> "ส่งผลประเมิน") ในคำขอเดียว
class CreateCourseEvaluationDto {
  @IsString() @IsNotEmpty() userId: string;
  @IsString() @IsNotEmpty() courseId: string;
  @IsNumber() @Min(0) @Max(100) applicationScore: number;
  @IsNumber() @Min(0) @Max(100) qualityScore: number;
  @IsNumber() @Min(0) @Max(100) behaviorScore: number;
  @IsOptional() @IsString() comment?: string;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => SkillScoreDto) skillScores?: SkillScoreDto[];
}

// POST /progress/course-evaluations             — หัวหน้าเปิด Manager Assessment ให้คะแนน
//                                                   ลูกทีมครบทุกมิติ (Workflow 27 "ดึงผลประเมินจากหัวหน้า"
//                                                   + Workflow 28 "การประเมินโดยหัวหน้า" เต็มรูปแบบ)
// GET  /progress/course-evaluations/:userId/:courseId — ประวัติการประเมินวิชานี้ของ user คนนี้
// GET  /progress/overall/:userId/:courseId       — Overall Progress ถ่วงน้ำหนัก
//                                                   (Workflow 27 "สร้าง Overall Progress")
@Controller("progress")
export class ProgressController {
  constructor(private readonly service: ProgressService) {}

  @Post("course-evaluations")
  async create(@Body() dto: CreateCourseEvaluationDto, @Req() req: any) {
    if (!(await this.service.canEvaluate(req.user?.sub, req.user?.roles, dto.userId))) {
      throw new ForbiddenException("ประเมินรายวิชาได้เฉพาะหัวหน้าของสมาชิกในทีมคุณ (หรือ admin) เท่านั้น");
    }
    return this.service.createCourseEvaluation({
      userId: dto.userId,
      courseId: dto.courseId,
      evaluatorId: req.user?.sub,
      evaluatorDisplayName: req.user?.name,
      applicationScore: dto.applicationScore,
      qualityScore: dto.qualityScore,
      behaviorScore: dto.behaviorScore,
      comment: dto.comment,
      skillScores: dto.skillScores,
    });
  }

  // :userId-scoped personal-data reads — tagged @LogsPiiAccess() (per-user
  // progress/evaluation history is exactly the "enrollment/progress
  // endpoints for a specific user" category this Phase 2 sweep targets).
  @Get("course-evaluations/:userId/:courseId")
  @LogsPiiAccess()
  async listForUser(@Param("userId") userId: string, @Param("courseId") courseId: string, @Req() req: any) {
    if (!(await this.service.canView(req.user?.sub, req.user?.roles, userId))) {
      throw new ForbiddenException("ดูผลประเมินได้เฉพาะของตัวเองหรือของสมาชิกในทีมคุณเท่านั้น");
    }
    return this.service.listCourseEvaluations(userId, courseId);
  }

  @Get("overall/:userId/:courseId")
  @LogsPiiAccess()
  async overall(@Param("userId") userId: string, @Param("courseId") courseId: string, @Req() req: any) {
    if (!(await this.service.canView(req.user?.sub, req.user?.roles, userId))) {
      throw new ForbiddenException("ดูความคืบหน้าได้เฉพาะของตัวเองหรือของสมาชิกในทีมคุณเท่านั้น");
    }
    return this.service.computeOverallProgress(userId, courseId);
  }
}
