import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from "@nestjs/common";
import { IsBoolean, IsIn, IsNotEmpty, IsOptional, IsString } from "class-validator";
import { DiscussionTopicService } from "./discussion-topic.service";
import { DiscussionModerationService } from "./discussion-moderation.service";
import { Permission } from "../permissions/permission.guard";
import { Roles } from "../auth/roles.guard";

const URGENCIES = ["low", "normal", "high"];
const VISIBILITIES = ["public_company", "department", "team", "course", "product_group", "private_support", "management", "admin_only"];
const TOPIC_TYPES = ["question", "sharing", "announcement"];
const STATUSES = ["unanswered", "under_review", "answered", "verified", "needs_expert", "resolved", "closed"];

class CreateTopicDto {
  @IsString() @IsNotEmpty() title: string;
  @IsString() @IsNotEmpty() categoryId: string;
  @IsOptional() @IsIn(TOPIC_TYPES) topicType?: "question" | "sharing" | "announcement";
  @IsOptional() @IsString() body?: string;
  @IsOptional() @IsString() authorDisplayName?: string;
  @IsOptional() @IsString() courseId?: string;
  @IsOptional() @IsString() chapterId?: string;
  @IsOptional() @IsString() productTag?: string;
  @IsOptional() @IsString() relatedSkill?: string;
  @IsOptional() @IsIn(URGENCIES) urgency?: "low" | "normal" | "high";
  @IsOptional() @IsIn(VISIBILITIES) visibility?: string;
  @IsOptional() @IsString() problem?: string;
  @IsOptional() @IsString() desiredOutcome?: string;
  @IsOptional() @IsString() alreadyTried?: string;
  @IsOptional() @IsString() envProduct?: string;
  @IsOptional() @IsString() envVersion?: string;
  @IsOptional() @IsString() envOS?: string;
  @IsOptional() @IsString() envDatabase?: string;
  @IsOptional() @IsString() envNetwork?: string;
  @IsOptional() @IsString() envBrowserClient?: string;
  @IsOptional() @IsString() envDeploymentType?: string;
  @IsOptional() @IsString() ownHypothesis?: string;
  @IsOptional() @IsBoolean() aiAssisted?: boolean;
  @IsOptional() @IsString() aiAssistedExplanation?: string;
  @IsOptional() @IsBoolean() confirmedRedacted?: boolean;
  @IsOptional() @IsBoolean() confirmedSearchedDuplicates?: boolean;
  @IsOptional() @IsBoolean() confirmedNoCustomerData?: boolean;
  @IsOptional() @IsBoolean() confirmedAiChecked?: boolean;
  @IsOptional() @IsBoolean() confirmedSensitiveReview?: boolean;
  @IsOptional() @IsBoolean() asDraft?: boolean;
}

class ResolveTopicDto {
  @IsString() @IsNotEmpty() rootCauseSummary: string;
  @IsString() @IsNotEmpty() acceptedReplyId: string;
}

class CloseTopicDto {
  @IsString() @IsNotEmpty() closeReason: string;
  @IsOptional() @IsString() userDisplayName?: string;
}

class SetStatusDto {
  @IsIn(STATUSES) status: string;
}

class PinDto {
  @IsBoolean() isPinned: boolean;
}

class HideTopicDto {
  @IsString() @IsNotEmpty() reason: string;
  @IsOptional() @IsString() actedByDisplayName?: string;
}

@Controller("discussion/topics")
export class DiscussionTopicController {
  constructor(private readonly service: DiscussionTopicService, private readonly moderation: DiscussionModerationService) {}

  @Get("similar")
  similar(@Query("title") title: string) {
    return this.service.similarTitles(title ?? "");
  }

  @Get()
  @Permission("เข้าถึงกระดานสนทนา")
  list(
    @Query("categoryId") categoryId: string | undefined,
    @Query("courseId") courseId: string | undefined,
    @Query("productTag") productTag: string | undefined,
    @Query("mine") mine: string | undefined,
    @Query("q") q: string | undefined,
    @Req() req: any
  ) {
    return this.service.listVisible(req.user?.sub, req.user?.roles, { categoryId, courseId, productTag, mine: mine === "true", q });
  }

  @Get(":id")
  @Permission("เข้าถึงกระดานสนทนา")
  get(@Param("id") id: string, @Req() req: any) {
    return this.service.getById(id, req.user?.sub, req.user?.roles);
  }

  @Post()
  @Permission("เข้าถึงกระดานสนทนา")
  async create(@Body() dto: CreateTopicDto, @Req() req: any) {
    await this.moderation.assertNotSuspended(req.user?.sub);
    return this.service.create(dto as any, req.user?.sub, dto.authorDisplayName, dto.asDraft, req.user?.roles);
  }

  @Post(":id/publish")
  publish(@Param("id") id: string, @Req() req: any) {
    return this.service.publish(id, req.user?.sub, req.user?.roles);
  }

  @Post(":id/hide")
  hide(@Param("id") id: string, @Body() dto: HideTopicDto, @Req() req: any) {
    return this.moderation.hideTopic(id, dto.reason, req.user?.sub, dto.actedByDisplayName, req.user?.roles);
  }

  @Delete(":id")
  @Roles("admin")
  remove(@Param("id") id: string, @Body() dto: HideTopicDto, @Req() req: any) {
    return this.moderation.deleteTopic(id, dto.reason, req.user?.sub, dto.actedByDisplayName, req.user?.roles);
  }

  @Post(":id/restore")
  restore(@Param("id") id: string, @Body() dto: HideTopicDto, @Req() req: any) {
    return this.moderation.restoreTopic(id, dto.reason, req.user?.sub, dto.actedByDisplayName, req.user?.roles);
  }

  @Patch(":id/status")
  setStatus(@Param("id") id: string, @Body() dto: SetStatusDto, @Req() req: any) {
    return this.service.setStatus(id, dto.status as any, req.user?.sub, req.user?.roles);
  }

  @Post(":id/resolve")
  resolve(@Param("id") id: string, @Body() dto: ResolveTopicDto, @Req() req: any) {
    return this.service.resolve(id, dto.rootCauseSummary, dto.acceptedReplyId, req.user?.sub, req.user?.roles);
  }

  @Post(":id/close")
  close(@Param("id") id: string, @Body() dto: CloseTopicDto, @Req() req: any) {
    return this.service.close(id, dto.closeReason, req.user?.sub, req.user?.roles, dto.userDisplayName);
  }

  @Post(":id/reopen")
  reopen(@Param("id") id: string, @Req() req: any) {
    return this.service.reopen(id, req.user?.sub, req.user?.roles);
  }

  @Post(":id/pin")
  pin(@Param("id") id: string, @Body() dto: PinDto, @Req() req: any) {
    return this.service.pin(id, dto.isPinned, req.user?.sub, req.user?.roles);
  }

  @Post(":id/promote-to-kb")
  promote(@Param("id") id: string, @Body() dto: { userDisplayName?: string }, @Req() req: any) {
    return this.service.promoteToKnowledgeBase(id, req.user?.sub, dto?.userDisplayName, req.user?.roles);
  }
}
