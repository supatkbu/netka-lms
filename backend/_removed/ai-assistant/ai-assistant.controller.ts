import { Body, Controller, Post } from "@nestjs/common";
import { IsNotEmpty, IsString } from "class-validator";
import { AiAssistantService, QueryResult } from "./ai-assistant.service";

class QueryDto {
  @IsString()
  @IsNotEmpty()
  courseId: string;

  @IsString()
  @IsNotEmpty()
  question: string;
}

// POST /ai/query — matches API Spec: /api/ai/query
@Controller("ai")
export class AiAssistantController {
  constructor(private readonly service: AiAssistantService) {}

  @Post("query")
  query(@Body() dto: QueryDto): Promise<QueryResult> {
    return this.service.query(dto.courseId, dto.question);
  }
}
