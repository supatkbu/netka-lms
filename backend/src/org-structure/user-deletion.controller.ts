import { Body, Controller, Get, Param, Post, Req } from "@nestjs/common";
import { IsOptional, IsString } from "class-validator";
import { Roles } from "../auth/roles.guard";
import { LogsPiiAccess } from "../audit/pii-access.decorator";
import { UserDeletionService } from "./user-deletion.service";

class UserDeletionActionDto {
  @IsOptional()
  @IsString()
  changedByDisplayName?: string;

  @IsOptional()
  @IsString()
  targetUserDisplayName?: string;
}

@Controller("org-units/employees")
@Roles("admin")
export class UserDeletionController {
  constructor(private readonly service: UserDeletionService) {}

  @Get("deletions/pending")
  @LogsPiiAccess()
  listPending() {
    return this.service.listPending();
  }

  @Post(":userId/schedule-deletion")
  @LogsPiiAccess()
  schedule(@Param("userId") userId: string, @Body() dto: UserDeletionActionDto, @Req() req: any) {
    return this.service.schedule(
      userId,
      req.user?.sub,
      dto.changedByDisplayName,
      dto.targetUserDisplayName
    );
  }

  @Post(":userId/cancel-deletion")
  @LogsPiiAccess()
  cancel(@Param("userId") userId: string, @Body() dto: UserDeletionActionDto, @Req() req: any) {
    return this.service.cancel(
      userId,
      req.user?.sub,
      dto.changedByDisplayName,
      dto.targetUserDisplayName
    );
  }
}
