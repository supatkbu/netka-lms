import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { SkillTargetLevel } from "./skill-target-level.entity";
import { assertSkillSemantic, isKpiSemanticSkill } from "../competency/skill-semantics";

// No fallback target exists. A missing position/skill target is an explicit
// unverified state and SkillGapService omits that skill from gap decisions.

@Injectable()
export class SkillTargetLevelService {
  constructor(@InjectRepository(SkillTargetLevel) private repo: Repository<SkillTargetLevel>) {}

  async upsert(position: string, skillName: string, targetLevel: number, setBy?: string): Promise<SkillTargetLevel> {
    assertSkillSemantic(skillName);
    const existing = await this.repo.findOneBy({ position, skillName });
    return this.repo.save({ ...existing, position, skillName, targetLevel, setBy });
  }

  async list(position?: string): Promise<SkillTargetLevel[]> {
    const rows = await this.repo.find({ where: position ? { position } : {}, order: { position: "ASC", skillName: "ASC" } });
    return rows.filter((row) => !isKpiSemanticSkill(row.skillName));
  }

  async remove(targetId: string): Promise<void> {
    await this.repo.delete({ targetId });
  }

  // Only explicit position/skill targets are returned; legacy KPI rows are
  // quarantined in place pending controlled review/backfill.
  async targetsForPosition(position: string | undefined): Promise<Map<string, number>> {
    if (!position) return new Map();
    const rows = await this.repo.find({ where: { position } });
    return new Map(rows.filter((row) => !isKpiSemanticSkill(row.skillName)).map((r) => [r.skillName, r.targetLevel]));
  }
}
