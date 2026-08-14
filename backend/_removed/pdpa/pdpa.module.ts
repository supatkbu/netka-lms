import { BadRequestException, Body, Controller, Get, Injectable, Module, Param, Patch, Post, Query, Req } from "@nestjs/common";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { IsBoolean, IsIn, IsNotEmpty, IsOptional, IsString } from "class-validator";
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

class SetConsentDto {
  @IsBoolean() granted: boolean;
  @IsOptional() @IsString() source?: string;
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
    private keycloak: KeycloakAdminClient
  ) {}

  async setConsent(userId: string, dto: SetConsentDto): Promise<ConsentRecord> {
    return this.consentRepo.save(this.consentRepo.create({ userId, granted: dto.granted, source: dto.source }));
  }

  async getConsent(userId: string): Promise<ConsentRecord | null> {
    return this.consentRepo.findOne({ where: { userId }, order: { createdAt: "DESC" } });
  }

  async createRequest(userId: string, dto: CreateRequestDto): Promise<DataSubjectRequest> {
    const erasureChecklist = dto.requestType === "erasure" ? PII_TABLES.map((table) => ({ table, done: false })) : undefined;
    return this.requestRepo.save(this.requestRepo.create({ userId, requestType: dto.requestType, details: dto.details, erasureChecklist }));
  }

  listRequests(status?: string): Promise<DataSubjectRequest[]> {
    return this.requestRepo.find({ where: status ? { status: status as DataSubjectRequest["status"] } : {}, order: { requestedAt: "DESC" } });
  }

  listMine(userId: string): Promise<DataSubjectRequest[]> {
    return this.requestRepo.find({ where: { userId }, order: { requestedAt: "DESC" } });
  }

  async updateRequest(requestId: string, handlerId: string, dto: UpdateRequestDto): Promise<DataSubjectRequest> {
    const request = await this.requestRepo.findOneBy({ requestId });
    if (!request) throw new BadRequestException("ไม่พบคำขอนี้");

    if (dto.checklistTable && request.erasureChecklist) {
      request.erasureChecklist = request.erasureChecklist.map((row) =>
        row.table === dto.checklistTable ? { ...row, done: true } : row
      );
    }
    if (dto.status) request.status = dto.status;
    if (dto.resolutionNote !== undefined) request.resolutionNote = dto.resolutionNote;
    request.handledBy = handlerId;
    request.handledAt = new Date();
    return this.requestRepo.save(request);
  }

  /**
   * Access request: รวมข้อมูลส่วนบุคคลทุกตารางที่ผูกกับ userId นี้เป็น JSON
   * เดียวให้ดาวน์โหลด — ชื่อ/email ตัวจริงอยู่ที่ Keycloak (ไม่มี local users
   * table) จึงต้องดึงจากที่นั่นเพิ่มควบคู่กับตาราง local ทั้งหมด
   */
  async exportUserData(userId: string): Promise<Record<string, unknown>> {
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

// POST  /pdpa/consent                    — บันทึกการยินยอม/ถอนความยินยอม
// GET   /pdpa/consent/mine               — สถานะล่าสุดของผู้ใช้ปัจจุบัน
// POST  /pdpa/requests                   — ยื่นคำขอใช้สิทธิ (access/erasure/rectification)
// GET   /pdpa/requests?status=           — คิวคำขอ (admin)
// GET   /pdpa/requests/mine              — คำขอของผู้ใช้ปัจจุบัน
// GET   /pdpa/requests/:id/export        — ดาวน์โหลดผล access request (admin)
// PATCH /pdpa/requests/:id               — จัดการสถานะ / ทำ checklist ทีละตาราง (admin)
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
    return this.service.createRequest(req.user.sub, dto);
  }

  @Get("requests")
  @Roles("admin")
  listRequests(@Query("status") status?: string) {
    return this.service.listRequests(status);
  }

  @Get("requests/mine")
  listMine(@Req() req: any) {
    return this.service.listMine(req.user.sub);
  }

  @Get("requests/:id/export")
  @Roles("admin")
  async exportData(@Param("id") id: string) {
    const requests = await this.service.listRequests();
    const request = requests.find((r) => r.requestId === id);
    if (!request) throw new BadRequestException("ไม่พบคำขอนี้");
    return this.service.exportUserData(request.userId);
  }

  @Patch("requests/:id")
  @Roles("admin")
  updateRequest(@Param("id") id: string, @Body() dto: UpdateRequestDto, @Req() req: any) {
    return this.service.updateRequest(id, req.user.sub, dto);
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
  ],
  controllers: [PdpaController],
  providers: [PdpaService, KeycloakAdminClient],
})
export class PdpaModule {}
