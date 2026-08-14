import { Body, Controller, ForbiddenException, Get, Param, Post, Req } from "@nestjs/common";
import { IsNotEmpty, IsNumber, IsOptional, IsString, Max, Min } from "class-validator";
import { SkillEvaluationService } from "./skill-evaluation.service";

class CreateEvaluationDto {
  @IsString() @IsNotEmpty() userId: string;
  @IsString() @IsNotEmpty() skillName: string;
  @IsNumber() @Min(0) @Max(100) score: number;
  @IsOptional() @IsString() comment?: string;
}

// POST /skill-evaluations         — หัวหน้าประเมินทักษะลูกทีมทีละ skill (Workflow 21
//                                    "ดึงผลประเมินจากหัวหน้า")
// GET  /skill-evaluations/:userId — ประวัติการประเมินของ user คนนี้ทั้งหมด
@Controller("skill-evaluations")
export class SkillEvaluationController {
  constructor(private readonly service: SkillEvaluationService) {}

  @Post()
  async create(@Body() dto: CreateEvaluationDto, @Req() req: any) {
    if (!(await this.service.canEvaluate(req.user?.sub, req.user?.roles, dto.userId))) {
      throw new ForbiddenException("ประเมินทักษะได้เฉพาะหัวหน้าของสมาชิกในทีมคุณ (หรือ admin) เท่านั้น");
    }
    return this.service.create({
      userId: dto.userId,
      evaluatorId: req.user?.sub,
      evaluatorDisplayName: req.user?.name,
      skillName: dto.skillName,
      score: dto.score,
      comment: dto.comment,
    });
  }

  @Get(":userId")
  async listForUser(@Param("userId") userId: string, @Req() req: any) {
    if (!(await this.service.canView(req.user?.sub, req.user?.roles, userId))) {
      throw new ForbiddenException("ดูผลประเมินได้เฉพาะของตัวเองหรือของสมาชิกในทีมคุณเท่านั้น");
    }
    return this.service.listForUser(userId);
  }
}
