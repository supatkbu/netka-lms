import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { SkillEvidence } from "./skill-evidence.entity";
import { SkillHistory } from "./skill-history.entity";
import { DepartmentSkillRule } from "./department-skill-rule.entity";
import { SkillWorkspaceService } from "./skill-workspace.service";
import { SkillWorkspaceController } from "./skill-workspace.controller";
import { TeamModule } from "../team/team.module";
import { SkillEvaluationModule } from "../skill-evaluation/skill-evaluation.module";

@Module({
  imports: [TypeOrmModule.forFeature([SkillEvidence, SkillHistory, DepartmentSkillRule]), TeamModule, SkillEvaluationModule],
  controllers: [SkillWorkspaceController],
  providers: [SkillWorkspaceService],
})
export class SkillWorkspaceModule {}
