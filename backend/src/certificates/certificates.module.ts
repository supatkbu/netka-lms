import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Certificate } from "./certificate.entity";
import { CertificateApproval } from "./certificate-approval.entity";
import { CertificatesService } from "./certificates.service";
import { CertificatesController } from "./certificates.controller";
import { CoursesModule } from "../courses/courses.module";

// NOTE (2026-08-26): CertificatesService deliberately does NOT depend on
// NotificationsModule, even though CertificatesService.approve() would be
// the natural place to fire a "your certificate is ready" notification now
// that issue() only ever runs from there. Tried it — NotificationsModule
// imports TeamModule, and TeamModule -> ContentModule -> CertificatesModule
// already existed (see content.module.ts's own circularity-check comment),
// so adding NotificationsModule here closed a real 4-module load cycle
// (confirmed by an actual boot crash: UndefinedModuleException, then
// UndefinedDependencyException even after forwardRef on both direct edges —
// the cycle runs through two OTHER modules outside this feature's scope,
// content/team, and fully unwinding it needs forwardRef changes in files
// this change isn't scoped to touch). Certificate approval/visibility/
// download-gating all work with zero notification dependency, so this was
// dropped rather than risking those unrelated modules. Follow-up: wiring a
// "certificate approved" notification needs either an event-emitter (fully
// decouples the module graph) or a scoped fix across content.module.ts/
// team.module.ts's own import edges — flagged in NETKA_IMPROVEMENTS.md.
@Module({
  imports: [TypeOrmModule.forFeature([Certificate, CertificateApproval]), CoursesModule],
  controllers: [CertificatesController],
  providers: [CertificatesService],
  exports: [CertificatesService],
})
export class CertificatesModule {}
