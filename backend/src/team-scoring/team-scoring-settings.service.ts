import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { TeamScoringSettings } from "./team-scoring-settings.entity";

export interface UpdateTeamScoringSettingsInput {
  groupScoreModel?: "pass-rate" | "deduction" | "hybrid";
  penaltyAtRisk?: number;
  penaltyUrgent?: number;
  penaltyPerWeek?: number;
  penaltyPerWeekCap?: number;
}

// Same get-or-seed singleton pattern as DashboardService.getAlertSettings —
// there's only ever one "global" row.
@Injectable()
export class TeamScoringSettingsService {
  constructor(@InjectRepository(TeamScoringSettings) private repo: Repository<TeamScoringSettings>) {}

  async get(): Promise<TeamScoringSettings> {
    const existing = await this.repo.findOneBy({ id: "global" });
    if (existing) return existing;
    return this.repo.save(this.repo.create({ id: "global" }));
  }

  async update(dto: UpdateTeamScoringSettingsInput): Promise<TeamScoringSettings> {
    const current = await this.get();
    await this.repo.save({ ...current, ...dto });
    return this.get();
  }
}
