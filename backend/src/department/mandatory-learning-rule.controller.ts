import { Body, Controller, Get, Post } from "@nestjs/common";
import { IsArray, IsBoolean, IsIn, IsInt, IsNotEmpty, IsOptional, IsString } from "class-validator";
import { DepartmentService } from "./department.service";
import { Roles } from "../auth/roles.guard";
import { DEPARTMENTS } from "./user-department.entity";

class CreateLearningRuleDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsOptional() @IsArray() @IsIn(DEPARTMENTS, { each: true }) departments?: string[];

  @IsArray()
  @IsString({ each: true })
  courseIds: string[];

  @IsOptional() @IsInt() deadlineDays?: number;

  @IsOptional() @IsArray() @IsString({ each: true }) reminderDaysBefore?: string[];
  @IsOptional() @IsBoolean() notifyManagerOnOverdue?: boolean;
  @IsOptional() @IsBoolean() isDraft?: boolean;
}

// GET/POST /mandatory-rules — "ตั้งกฎบังคับเรียน" step (trimmed to fields
// that are actually enforced — see mandatory-learning-rule.entity.ts).
@Controller("mandatory-rules")
export class MandatoryLearningRuleController {
  constructor(private readonly service: DepartmentService) {}

  @Get()
  @Roles("admin")
  list() {
    return this.service.listLearningRules();
  }

  @Post()
  @Roles("admin")
  create(@Body() dto: CreateLearningRuleDto) {
    return this.service.createLearningRule(dto);
  }
}
