import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { ManagerSkillEvaluation } from "./manager-skill-evaluation.entity";
import { SkillEvaluationService } from "./skill-evaluation.service";
import { SkillEvaluationController } from "./skill-evaluation.controller";
import { TeamModule } from "../team/team.module";

@Module({
  imports: [TypeOrmModule.forFeature([ManagerSkillEvaluation]), TeamModule],
  controllers: [SkillEvaluationController],
  providers: [SkillEvaluationService],
  exports: [SkillEvaluationService],
})
export class SkillEvaluationModule {}
