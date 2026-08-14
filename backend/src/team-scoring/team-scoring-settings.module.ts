import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { TeamScoringSettings } from "./team-scoring-settings.entity";
import { TeamScoringSettingsService } from "./team-scoring-settings.service";

// Standalone module (not folded into DashboardModule) so both DashboardModule
// (executive/department Group Score + the admin settings endpoint) and
// TeamModule (a manager's own team Group Score) can import it without one of
// those two modules having to depend on the other.
@Module({
  imports: [TypeOrmModule.forFeature([TeamScoringSettings])],
  providers: [TeamScoringSettingsService],
  exports: [TeamScoringSettingsService],
})
export class TeamScoringSettingsModule {}
