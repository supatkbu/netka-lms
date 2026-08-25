import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  InternalServerErrorException,
  NotFoundException,
  Param,
  Post,
  Req,
} from "@nestjs/common";
import { Roles } from "../auth/roles.guard";
import { RELEASE_CONTROL_CONFIG, ReleaseControlConfiguration } from "./release-control.config";
import { RecordFinalDecisionDto, RecordGateEvidenceDto, RegisterReleaseCandidateDto } from "./release-control.dto";
import { ReleaseControlService } from "./release-control.service";
import { ReleaseControlError } from "./release-control.types";
import { Inject } from "@nestjs/common";

@Controller("release-control")
@Roles("admin")
export class ReleaseControlController {
  constructor(
    private readonly service: ReleaseControlService,
    @Inject(RELEASE_CONTROL_CONFIG) private readonly config: ReleaseControlConfiguration,
  ) {}

  @Post("candidates")
  register(@Body() dto: RegisterReleaseCandidateDto, @Req() req: any) {
    return this.execute(() => this.service.registerCandidate({
      ...dto,
      creator: this.actor(req.user?.sub),
    }));
  }

  @Post("candidates/:id/versions/:version/gates")
  recordGate(
    @Param("id") releaseCandidateId: string,
    @Param("version") candidateVersion: string,
    @Body() dto: RecordGateEvidenceDto,
    @Req() req: any,
  ) {
    return this.execute(() => this.service.recordGateEvidence({
      ...dto,
      releaseCandidateId,
      candidateVersion,
      reviewer: this.actor(req.user?.sub),
    }));
  }

  @Post("candidates/:id/versions/:version/decision")
  recordDecision(
    @Param("id") releaseCandidateId: string,
    @Param("version") candidateVersion: string,
    @Body() dto: RecordFinalDecisionDto,
    @Req() req: any,
  ) {
    const actor = this.actor(req.user?.sub);
    const grant = this.config.actorsBySubject[actor.identity];
    return this.execute(() => this.service.recordFinalDecision({
      ...dto,
      releaseCandidateId,
      candidateVersion,
      actor: { ...actor, permissions: grant.permissions },
    }));
  }

  @Get("candidates/:id/versions/:version")
  getCurrent(@Param("id") id: string, @Param("version") version: string) {
    return this.execute(() => this.service.getCurrent(id, version));
  }

  @Get("candidates/:id/versions/:version/history")
  getHistory(@Param("id") id: string, @Param("version") version: string) {
    return this.execute(() => this.service.getHistory(id, version));
  }

  private actor(subject: unknown) {
    if (typeof subject !== "string" || !subject.trim()) {
      throw new ForbiddenException("Verified JWT subject is required");
    }
    const grant = this.config.actorsBySubject[subject];
    if (!grant) throw new ForbiddenException("Release-control actor mapping is required");
    return { identity: subject, agentId: grant.agentId };
  }

  private async execute<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (!(error instanceof ReleaseControlError)) throw error;
      if (error.code === "NOT_FOUND") throw new NotFoundException(error.code);
      if (error.code === "FORBIDDEN" || error.code === "CREATOR_REVIEWER_CONFLICT") {
        throw new ForbiddenException(error.code);
      }
      if (error.code === "INTEGRITY_FAILURE") throw new InternalServerErrorException(error.code);
      throw new BadRequestException(error.code);
    }
  }
}
