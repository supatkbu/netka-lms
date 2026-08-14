import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Certificate } from "./certificate.entity";
import { CertificatesService } from "./certificates.service";
import { CertificatesController } from "./certificates.controller";
import { CoursesModule } from "../courses/courses.module";

@Module({
  imports: [TypeOrmModule.forFeature([Certificate]), CoursesModule],
  controllers: [CertificatesController],
  providers: [CertificatesService],
  exports: [CertificatesService],
})
export class CertificatesModule {}
