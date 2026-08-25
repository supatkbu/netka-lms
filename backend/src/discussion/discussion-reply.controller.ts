import { Body, Controller, Get, Param, Post, Req } from "@nestjs/common";
import { IsArray, IsBoolean, IsIn, IsNotEmpty, IsOptional, IsString } from "class-validator";
import { DiscussionReplyService } from "./discussion-reply.service";
import { DiscussionModerationService } from "./discussion-moderation.service";

const ANSWER_TYPES = ["verification_approach", "solution", "concept_explanation", "project_experience", "reference_doc", "need_more_info"];
const CONFIDENCE_LABELS = ["confirmed", "hypothesis", "experimental", "needs_verification", "version_specific"];

class CreateReplyDto {
  @IsString() @IsNotEmpty() body: string;
  @IsIn(ANSWER_TYPES) answerType: string;
  @IsIn(CONFIDENCE_LABELS) confidenceLabel: string;
  @IsOptional() @IsString() parentReplyId?: string;
  @IsOptional() @IsString() authorDisplayName?: string;
  @IsOptional() @IsString() authorPosition?: string;
  @IsOptional() @IsString() authorDepartment?: string;
  @IsOptional() @IsBoolean() aiAssisted?: boolean;
  @IsOptional() @IsString() aiAssistedExplanation?: string;
  @IsOptional() @IsArray() mentionedUserIds?: string[];
}

@Controller()
export class DiscussionReplyController {
  constructor(private readonly service: DiscussionReplyService, private readonly moderation: DiscussionModerationService) {}

  @Get("discussion/topics/:topicId/replies")
  list(@Param("topicId") topicId: string, @Req() req: any) {
    return this.service.listForTopic(topicId, req.user?.sub, req.user?.roles);
  }

  @Post("discussion/topics/:topicId/replies")
  async create(@Param("topicId") topicId: string, @Body() dto: CreateReplyDto, @Req() req: any) {
    await this.moderation.assertNotSuspended(req.user?.sub);
    return this.service.create(topicId, dto, req.user?.sub, dto.authorDisplayName, dto.authorPosition, dto.authorDepartment, req.user?.roles);
  }

  @Post("discussion/replies/:id/vote-helpful")
  vote(@Param("id") id: string, @Req() req: any) {
    return this.service.voteHelpful(id, req.user?.sub);
  }

  @Post("discussion/replies/:id/verify")
  verify(@Param("id") id: string, @Body() dto: { userDisplayName?: string }, @Req() req: any) {
    return this.service.verify(id, req.user?.sub, dto?.userDisplayName, req.user?.roles);
  }

  @Post("discussion/replies/:id/unverify")
  unverify(@Param("id") id: string, @Req() req: any) {
    return this.service.unverify(id, req.user?.sub, req.user?.roles);
  }

  @Post("discussion/replies/:id/accept")
  accept(@Param("id") id: string, @Req() req: any) {
    return this.service.acceptAsSolution(id, req.user?.sub, req.user?.name ?? req.user?.email);
  }
}
