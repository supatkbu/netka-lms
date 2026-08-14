import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { KnowledgeCheck } from "./knowledge-check.entity";
import { KnowledgeCheckService } from "./knowledge-check.service";
import { KnowledgeCheckController } from "./knowledge-check.controller";

@Module({
  imports: [TypeOrmModule.forFeature([KnowledgeCheck])],
  controllers: [KnowledgeCheckController],
  providers: [KnowledgeCheckService],
})
export class KnowledgeCheckModule {}
