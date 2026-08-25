import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import {
  RELEASE_CONTROL_CONFIG,
  resolveOptionalReleaseControlConfiguration,
} from "./release-control.config";
import { ReleaseRegistryRevisionEntity } from "./release-registry-revision.entity";
import { ReleaseControlController } from "./release-control.controller";
import { ReleaseControlService } from "./release-control.service";

@Module({
  imports: [TypeOrmModule.forFeature([ReleaseRegistryRevisionEntity])],
  providers: [
    {
      provide: RELEASE_CONTROL_CONFIG,
      useFactory: resolveOptionalReleaseControlConfiguration,
    },
    ReleaseControlService,
  ],
  controllers: [ReleaseControlController],
  exports: [ReleaseControlService],
})
export class ReleaseControlModule {}

export * from "./release-control.types";
