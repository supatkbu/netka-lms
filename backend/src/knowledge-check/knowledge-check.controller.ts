import { Body, Controller, Delete, Get, Param, Patch, Post } from "@nestjs/common";
import { IsArray, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, ValidateNested } from "class-validator";
import { Type } from "class-transformer";
import { KnowledgeCheckService } from "./knowledge-check.service";
import { Roles } from "../auth/roles.guard";

const QUESTION_TYPES = ["Multiple Choice", "True/False", "Scenario"];
const DIFFICULTIES = ["easy", "medium", "hard"];

class KnowledgeCheckQuestionDto {
  @IsString()
  @IsNotEmpty()
  questionText: string;

  @IsArray()
  @IsString({ each: true })
  choices: string[];

  @IsInt()
  correctIndex: number;

  @IsOptional() @IsIn(QUESTION_TYPES) questionType?: string;
  @IsOptional() @IsIn(DIFFICULTIES) difficulty?: string;
  @IsOptional() @IsString() explanation?: string;
}

// `title` here is where lms-lesson-importer maps knowledge-check.json's
// top-level `topic` field (see this module's README-style comment in
// knowledge-check.entity.ts) — the JSON's `questions[]` array maps directly
// onto KnowledgeCheckQuestionDto[] below with no reshaping needed.
class UpsertKnowledgeCheckDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => KnowledgeCheckQuestionDto)
  questions: KnowledgeCheckQuestionDto[];

  @IsOptional() @IsString() courseId?: string;
  @IsOptional() @IsString() title?: string;
}

// GET    /lessons/:lessonId/knowledge-check         — learner fetch (published only, answers included — see service comment on why)
// GET    /lessons/:lessonId/knowledge-check/admin    — admin fetch (any status)
// POST   /lessons/:lessonId/knowledge-check          — admin author/replace
// PATCH  /lessons/:lessonId/knowledge-check/publish   — admin publish
// PATCH  /lessons/:lessonId/knowledge-check/unpublish — admin revert to draft
// DELETE /lessons/:lessonId/knowledge-check          — admin remove entirely
@Controller("lessons/:lessonId/knowledge-check")
export class KnowledgeCheckController {
  constructor(private readonly service: KnowledgeCheckService) {}

  @Get()
  getForLearner(@Param("lessonId") lessonId: string) {
    return this.service.getForLearner(lessonId);
  }

  @Get("admin")
  @Roles("admin")
  getForAdmin(@Param("lessonId") lessonId: string) {
    return this.service.getForAdmin(lessonId);
  }

  @Post()
  @Roles("admin")
  upsert(@Param("lessonId") lessonId: string, @Body() dto: UpsertKnowledgeCheckDto) {
    return this.service.upsertForLesson(lessonId, dto.questions as any, {
      courseId: dto.courseId,
      title: dto.title,
    });
  }

  @Patch("publish")
  @Roles("admin")
  publish(@Param("lessonId") lessonId: string) {
    return this.service.setPublishStatus(lessonId, "published");
  }

  @Patch("unpublish")
  @Roles("admin")
  unpublish(@Param("lessonId") lessonId: string) {
    return this.service.setPublishStatus(lessonId, "draft");
  }

  @Delete()
  @Roles("admin")
  remove(@Param("lessonId") lessonId: string) {
    return this.service.remove(lessonId);
  }
}
