import { BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, Module, Param, Patch, Post, Query, Req } from "@nestjs/common";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { Equals, IsBoolean, IsIn, IsNotEmpty, IsOptional, IsString } from "class-validator";
import { Roles } from "../auth/roles.guard";
import { KeycloakAdminClient, displayName } from "../common/keycloak/keycloak-admin.client";
import { ConsentRecord } from "./consent-record.entity";
import { DataSubjectRequest } from "./data-subject-request.entity";
import { UserOrgUnit } from "../org-structure/org-structure.entities";
import { CareerGoal } from "../profile/career-goal.entity";
import { FeedbackNote } from "../profile/feedback.entity";
import { DevelopmentPlanItem } from "../profile/development-plan-item.entity";
import { UserGoal } from "../profile/user-goal.entity";
import { ExternalLearningRecord } from "../profile/external-learning-record.entity";
import { Enrollment } from "../enrollments/enrollment.entity";
import { QuizAttempt } from "../quiz/quiz-attempt.entity";
import { PracticalAttempt } from "../practical/practical-attempt.entity";
import { Certificate } from "../certificates/certificate.entity";
import { Notification } from "../notifications/notification.entity";
import { OrgAuditLog } from "../audit/org-audit-log.entity";
import { AuditModule } from "../audit/audit.module";
import { AuditService } from "../audit/audit.service";
import { LogsPiiAccess } from "../audit/pii-access.decorator";

// รายชื่อตารางที่เก็บ PII ผูกกับ userId — ใช้ทั้งตอน export (access request)
// และตอนสร้าง checklist (erasure request) ให้เป็นแหล่งเดียวกัน ไม่ต้องแก้ 2 ที่
// เวลามีตารางใหม่ที่เก็บข้อมูลส่วนบุคคลของพนักงานเพิ่ม
const PII_TABLES = [
  "user_org_units",
  "career_goals",
  "feedback_notes (received)",
  "development_plan_items",
  "user_goal",
  "enrollments",
  "quiz_attempts",
  "practical_attempts",
  "certificates",
  "notifications",
  "org_audit_logs",
  "external_learning_records",
];

export const CURRENT_PRIVACY_NOTICE_VERSION = "2026-10-20";
// Versions still accepted while browsers hold a page built before the bump: the consent is stored
// as-is, and the front-end gate keeps asking until the stored version equals the current one.
export const ACCEPTED_PRIVACY_NOTICE_VERSIONS = [CURRENT_PRIVACY_NOTICE_VERSION, "2026-08-20"];

export class SetConsentDto {
  @IsBoolean() @Equals(true) granted: true;
  @IsIn(["privacy_notice_acknowledgement"]) recordType: "privacy_notice_acknowledgement";
  @IsNotEmpty() @IsString() @IsIn(ACCEPTED_PRIVACY_NOTICE_VERSIONS) noticeVersion: string;
}

class CreateRequestDto {
  @IsIn(["access", "erasure", "rectification"]) requestType: "access" | "erasure" | "rectification";
  @IsOptional() @IsString() details?: string;
}

class UpdateRequestDto {
  @IsOptional() @IsIn(["pending", "in_progress", "completed", "rejected"]) status?: DataSubjectRequest["status"];
  @IsOptional() @IsString() resolutionNote?: string;
  @IsOptional() @IsString() checklistTable?: string; // มี = ทำเครื่องหมายตารางนี้ว่าจัดการแล้ว (erasure)
}

// Actor identity used for every DSR audit-log write below — always sourced
// from the verified JWT at the controller (req.user.sub/email), never from
// the request body, matching the non-spoofable convention audit.controller.ts
// already documents for changedBy/adminUserId.
interface Actor {
  actorUserId: string;
  actorDisplayName?: string;
}

@Injectable()
export class PdpaService {
  constructor(
    @InjectRepository(ConsentRecord) private consentRepo: Repository<ConsentRecord>,
    @InjectRepository(DataSubjectRequest) private requestRepo: Repository<DataSubjectRequest>,
    @InjectRepository(UserOrgUnit) private userOrgUnitRepo: Repository<UserOrgUnit>,
    @InjectRepository(CareerGoal) private careerGoalRepo: Repository<CareerGoal>,
    @InjectRepository(FeedbackNote) private feedbackRepo: Repository<FeedbackNote>,
    @InjectRepository(DevelopmentPlanItem) private planRepo: Repository<DevelopmentPlanItem>,
    @InjectRepository(UserGoal) private goalRepo: Repository<UserGoal>,
    @InjectRepository(Enrollment) private enrollmentRepo: Repository<Enrollment>,
    @InjectRepository(QuizAttempt) private quizAttemptRepo: Repository<QuizAttempt>,
    @InjectRepository(PracticalAttempt) private practicalAttemptRepo: Repository<PracticalAttempt>,
    @InjectRepository(Certificate) private certificateRepo: Repository<Certificate>,
    @InjectRepository(Notification) private notificationRepo: Repository<Notification>,
    @InjectRepository(OrgAuditLog) private auditRepo: Repository<OrgAuditLog>,
    @InjectRepository(ExternalLearningRecord) private externalLearningRepo: Repository<ExternalLearningRecord>,
    private keycloak: KeycloakAdminClient,
    private dsrAudit: AuditService
  ) {}

  async setConsent(userId: string, dto: SetConsentDto): Promise<ConsentRecord> {
    return this.consentRepo.save(
      this.consentRepo.create({
        userId,
        granted: dto.granted,
        source: `privacy-notice:${dto.noticeVersion}`,
        recordType: dto.recordType,
        noticeVersion: dto.noticeVersion,
      })
    );
  }

  async getConsent(userId: string): Promise<ConsentRecord | null> {
    return this.consentRepo.findOne({ where: { userId }, order: { createdAt: "DESC", consentId: "DESC" } });
  }

  async createRequest(userId: string, dto: CreateRequestDto, actor: Actor): Promise<DataSubjectRequest> {
    const erasureChecklist = dto.requestType === "erasure" ? PII_TABLES.map((table) => ({ table, done: false })) : undefined;
    const saved = await this.requestRepo.save(
      this.requestRepo.create({ userId, requestType: dto.requestType, details: dto.details, erasureChecklist })
    );
    await this.dsrAudit.recordDsr({
      requestId: saved.requestId,
      action: "created",
      actorUserId: actor.actorUserId,
      actorDisplayName: actor.actorDisplayName,
      newValue: dto.requestType,
    });
    return saved;
  }

  listRequests(status?: string): Promise<DataSubjectRequest[]> {
    return this.requestRepo.find({ where: status ? { status: status as DataSubjectRequest["status"] } : {}, order: { requestedAt: "DESC" } });
  }

  listMine(userId: string): Promise<DataSubjectRequest[]> {
    return this.requestRepo.find({ where: { userId }, order: { requestedAt: "DESC" } });
  }

  // Single-request detail view (admin) — the endpoint an admin actually
  // opens to review one person's erasure/access/rectification request.
  // Logged as a "viewed" PII-access event (deduped per actor within a short
  // window — see AuditService.recordDsrAccess) because PDPA scrutiny cares
  // who *saw* a request, not only who resolved it.
  async getRequest(requestId: string, actor: Actor): Promise<DataSubjectRequest> {
    const request = await this.requestRepo.findOneBy({ requestId });
    if (!request) throw new BadRequestException("ไม่พบคำขอนี้");
    await this.dsrAudit.recordDsrAccess({
      requestId,
      action: "viewed",
      actorUserId: actor.actorUserId,
      actorDisplayName: actor.actorDisplayName,
    });
    return request;
  }

  async updateRequest(requestId: string, handlerId: string, dto: UpdateRequestDto, actor: Actor): Promise<DataSubjectRequest> {
    const request = await this.requestRepo.findOneBy({ requestId });
    if (!request) throw new BadRequestException("ไม่พบคำขอนี้");

    // Capture "before" state for each field this PATCH might touch, so the
    // audit rows below record real oldValue -> newValue transitions instead
    // of just the final state.
    const oldStatus = request.status;
    const oldResolutionNote = request.resolutionNote ?? "";
    const checklistRow = dto.checklistTable ? request.erasureChecklist?.find((r) => r.table === dto.checklistTable) : undefined;
    const oldChecklistDone = checklistRow?.done ?? false;

    if (dto.checklistTable && request.erasureChecklist) {
      request.erasureChecklist = request.erasureChecklist.map((row) =>
        row.table === dto.checklistTable ? { ...row, done: true } : row
      );
    }
    if (dto.status) request.status = dto.status;
    if (dto.resolutionNote !== undefined) request.resolutionNote = dto.resolutionNote;
    request.handledBy = handlerId;
    request.handledAt = new Date();
    const saved = await this.requestRepo.save(request);

    // One audit row per field actually changed — mirrors OrgAuditLog's
    // convention (record() skips no-ops there too), so a PATCH that only
    // touches the checklist doesn't also emit a spurious status_changed row.
    if (dto.status) {
      await this.dsrAudit.recordDsr({
        requestId,
        action: "status_changed",
        actorUserId: actor.actorUserId,
        actorDisplayName: actor.actorDisplayName,
        oldValue: oldStatus,
        newValue: dto.status,
      });
    }
    if (dto.resolutionNote !== undefined) {
      await this.dsrAudit.recordDsr({
        requestId,
        action: "note_edited",
        actorUserId: actor.actorUserId,
        actorDisplayName: actor.actorDisplayName,
        oldValue: oldResolutionNote,
        newValue: dto.resolutionNote,
      });
    }
    if (dto.checklistTable) {
      await this.dsrAudit.recordDsr({
        requestId,
        action: "checklist_edited",
        actorUserId: actor.actorUserId,
        actorDisplayName: actor.actorDisplayName,
        oldValue: `${dto.checklistTable}:${oldChecklistDone}`,
        newValue: `${dto.checklistTable}:true`,
      });
    }

    return saved;
  }

  /**
   * Access request: รวมข้อมูลส่วนบุคคลทุกตารางที่ผูกกับ userId นี้เป็น JSON
   * เดียวให้ดาวน์โหลด — ชื่อ/email ตัวจริงอยู่ที่ Keycloak (ไม่มี local users
   * table) จึงต้องดึงจากที่นั่นเพิ่มควบคู่กับตาราง local ทั้งหมด
   */
  async exportUserData(userId: string, requestId: string, actor: Actor): Promise<Record<string, unknown>> {
    const request = await this.requestRepo.findOneBy({ requestId });
    if (!request) throw new BadRequestException("Request not found");

    // A full export is a response package for a verified, actively handled
    // access request only. Pending requests have not passed verification and
    // assignment; rejected/completed requests are closed. Erasure and
    // rectification workflows must never expose this export path. Keep this
    // gate in the service as well as the controller's admin role check so all
    // callers fail closed before any PII source is queried.
    if (
      request.userId !== userId ||
      request.requestType !== "access" ||
      request.status !== "in_progress"
    ) {
      throw new ForbiddenException("Data export is allowed only for the in-progress access request");
    }

    const [
      keycloakUser,
      orgUnit,
      careerGoal,
      feedbackReceived,
      developmentPlan,
      goal,
      enrollments,
      quizAttempts,
      practicalAttempts,
      certificates,
      notifications,
      auditLogs,
      consentHistory,
      externalLearning,
    ] = await Promise.all([
      this.keycloak.getUser(userId),
      this.userOrgUnitRepo.findOneBy({ userId }),
      this.careerGoalRepo.findOneBy({ userId }),
      this.feedbackRepo.find({ where: { recipientId: userId } }),
      this.planRepo.find({ where: { userId } }),
      this.goalRepo.findOneBy({ userId }),
      this.enrollmentRepo.find({ where: { userId } }),
      this.quizAttemptRepo.find({ where: { userId } }),
      this.practicalAttemptRepo.find({ where: { userId } }),
      this.certificateRepo.find({ where: { userId } }),
      this.notificationRepo.find({ where: { userId } }),
      this.auditRepo.find({ where: { targetUserId: userId } }),
      this.consentRepo.find({ where: { userId }, order: { createdAt: "DESC" } }),
      this.externalLearningRepo.find({ where: { userId } }),
    ]);

    // Heaviest single PII-exposure event on this table — every field this
    // module tracks about the person, bundled into one downloadable JSON —
    // so this is always logged (no dedup window unlike plain "viewed").
    await this.dsrAudit.recordDsr({
      requestId,
      action: "exported",
      actorUserId: actor.actorUserId,
      actorDisplayName: actor.actorDisplayName,
    });

    return {
      exportedAt: new Date().toISOString(),
      identity: keycloakUser ? { id: keycloakUser.id, username: keycloakUser.username, displayName: displayName(keycloakUser), email: keycloakUser.email } : null,
      orgUnit,
      careerGoal,
      feedbackReceived,
      developmentPlan,
      goal,
      enrollments,
      quizAttempts,
      practicalAttempts,
      certificates,
      notifications,
      auditLogs,
      consentHistory,
      externalLearning,
    };
  }
}

// POST  /pdpa/consent                    — append การรับทราบ Privacy Notice
// GET   /pdpa/consent/mine               — หลักฐานล่าสุดของผู้ใช้ปัจจุบัน
// POST  /pdpa/requests                   — ยื่นคำขอใช้สิทธิ (access/erasure/rectification)
// GET   /pdpa/requests?status=           — คิวคำขอ (admin)
// GET   /pdpa/requests/mine              — คำขอของผู้ใช้ปัจจุบัน
// GET   /pdpa/requests/:id                — ดูรายละเอียดคำขอเดียว (admin) — logs a "viewed" DSR audit row
// GET   /pdpa/requests/:id/export        — ดาวน์โหลดผล access request (admin) — logs an "exported" DSR audit row
// PATCH /pdpa/requests/:id               — จัดการสถานะ / ทำ checklist ทีละตาราง (admin) — logs status_changed/note_edited/checklist_edited
//
// Every admin read/write on a single request above writes a row to
// dsr_audit_logs (see audit/dsr-audit-log.entity.ts, wired via
// PdpaService's dsrAudit) — actor always taken from the verified JWT
// (req.user.sub/email), never from the request body, same non-spoofable
// convention as the rest of the audit module. History is readable back at
// GET /audit/dsr/:requestId (audit.controller.ts, admin-only).
@Controller("pdpa")
export class PdpaController {
  constructor(private readonly service: PdpaService) {}

  @Post("consent")
  setConsent(@Body() dto: SetConsentDto, @Req() req: any) {
    return this.service.setConsent(req.user.sub, dto);
  }

  @Get("consent/mine")
  getConsent(@Req() req: any) {
    return this.service.getConsent(req.user.sub);
  }

  @Post("requests")
  createRequest(@Body() dto: CreateRequestDto, @Req() req: any) {
    return this.service.createRequest(req.user.sub, dto, { actorUserId: req.user.sub, actorDisplayName: req.user.email });
  }

  // DSR routes below are also tagged @LogsPiiAccess() (Phase 2's broader,
  // route-level trail) on top of the request-specific dsr_audit_logs rows
  // PdpaService already writes above — the two are complementary: this one
  // is "who hit this route and when" (queryable by route across every
  // request), the other is "full history of one specific request".
  @Get("requests")
  @Roles("admin")
  @LogsPiiAccess()
  listRequests(@Query("status") status?: string) {
    return this.service.listRequests(status);
  }

  @Get("requests/mine")
  listMine(@Req() req: any) {
    return this.service.listMine(req.user.sub);
  }

  @Get("requests/:id")
  @Roles("admin")
  @LogsPiiAccess()
  getRequest(@Param("id") id: string, @Req() req: any) {
    return this.service.getRequest(id, { actorUserId: req.user.sub, actorDisplayName: req.user.email });
  }

  @Get("requests/:id/export")
  @Roles("admin")
  @LogsPiiAccess()
  async exportData(@Param("id") id: string, @Req() req: any) {
    const requests = await this.service.listRequests();
    const request = requests.find((r) => r.requestId === id);
    if (!request) throw new BadRequestException("ไม่พบคำขอนี้");
    return this.service.exportUserData(request.userId, id, { actorUserId: req.user.sub, actorDisplayName: req.user.email });
  }

  @Patch("requests/:id")
  @Roles("admin")
  @LogsPiiAccess()
  updateRequest(@Param("id") id: string, @Body() dto: UpdateRequestDto, @Req() req: any) {
    return this.service.updateRequest(id, req.user.sub, dto, { actorUserId: req.user.sub, actorDisplayName: req.user.email });
  }
}

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ConsentRecord,
      DataSubjectRequest,
      UserOrgUnit,
      CareerGoal,
      FeedbackNote,
      DevelopmentPlanItem,
      UserGoal,
      Enrollment,
      QuizAttempt,
      PracticalAttempt,
      Certificate,
      Notification,
      OrgAuditLog,
      ExternalLearningRecord,
    ]),
    // Provides AuditService (dsr_audit_logs read/write) — see
    // audit/dsr-audit-log.entity.ts and the audit calls throughout
    // PdpaService above.
    AuditModule,
  ],
  controllers: [PdpaController],
  providers: [PdpaService, KeycloakAdminClient],
})
export class PdpaModule {}
