import { Body, Controller, Delete, Get, Param, Post, Query, Req } from "@nestjs/common";
import { IsNotEmpty, IsNumber, IsString, Max, Min } from "class-validator";
import { Roles } from "../auth/roles.guard";
import { SkillTargetLevelService } from "./skill-target-level.service";

class SetTargetLevelDto {
  @IsString() @IsNotEmpty() position: string;
  @IsString() @IsNotEmpty() skillName: string;
  @IsNumber() @Min(0) @Max(100) targetLevel: number;
}

// GET    /skill-target-levels?position=   — รายการ target ที่ตั้งไว้ (ทั้งหมด หรือกรองตามตำแหน่ง)
// POST   /skill-target-levels             — ตั้ง/แก้ target ต่อ (position, skill) — admin เท่านั้น
// DELETE /skill-target-levels/:targetId   — ลบ target — admin เท่านั้น
@Controller("skill-target-levels")
export class SkillTargetLevelController {
  constructor(private readonly service: SkillTargetLevelService) {}

  @Get()
  list(@Query("position") position?: string) {
    return this.service.list(position);
  }

  @Post()
  @Roles("admin")
  set(@Body() dto: SetTargetLevelDto, @Req() req: any) {
    return this.service.upsert(dto.position, dto.skillName, dto.targetLevel, req.user?.sub);
  }

  @Delete(":targetId")
  @Roles("admin")
  remove(@Param("targetId") targetId: string) {
    return this.service.remove(targetId);
  }
}
