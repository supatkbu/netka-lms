import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { UserPresence } from "./user-presence.entity";
import { PresenceService } from "./presence.service";
import { PresenceController } from "./presence.controller";

@Module({
  imports: [TypeOrmModule.forFeature([UserPresence])],
  controllers: [PresenceController],
  providers: [PresenceService],
  exports: [PresenceService],
})
export class PresenceModule {}
