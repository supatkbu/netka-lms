import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { In, Repository } from "typeorm";
import { randomUUID } from "crypto";
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";
import { Roles } from "../auth/roles.guard";
import { PracticalAssessment } from "./practical-assessment.entity";
import { PracticalAttempt, PracticalAttemptStatus } from "./practical-attempt.entity";
import { PracticalAttemptAttachment } from "./practical-attempt-attachment.entity";
import { TeamMembership } from "../team/team-membership.entity";
import { Quiz } from "../quiz/quiz.entity";
import { QuizAttempt } from "../quiz/quiz-attempt.entity";
import { Certificate } from "../certificates/certificate.entity";
import { CertificatesModule } from "../certificates/certificates.module";
import { CertificatesService } from "../certificates/certificates.service";
import { CoursesModule, CoursesService } from "../courses/courses.module";
import { KeycloakAdminModule } from "../common/keycloak/keycloak-admin.module";
import { KeycloakAdminClient, displayName } from "../common/keycloak/keycloak-admin.client";
import { MinioStorageClient } from "../common/storage/minio.client";
import { NotificationsModule } from "../notifications/notifications.module";
import { NotificationsService } from "../notifications/notifications.service";
// Entity-only import (not ProgressModule) — ProgressModule imports THIS
// module for the Overall Progress calculation, so importing it back would be
// circular (same reasoning as the Quiz/QuizAttempt/Certificate entity-only
// imports already above). Only needs a read for Workflow 29's "ตรวจ Manager
// Approval ถ้ากำหนด" gate.
import { ManagerCourseEvaluation } from "../progress/manager-course-evaluation.entity";
// Entity-only import (not ContentModule) — same reasoning as the entries
// above: only needs a read for hasIncompleteRelocatedWorkshop's one-off
// "certificate depends on a Lesson living in a DIFFERENT course" gate (see
// that method's own comment). ContentModule doesn't import PracticalModule
// back (checked), so this alone wouldn't be circular either way, but staying
// entity-only keeps this consistent with every other cross-module read in
// this file rather than pulling in all of ContentService for one query.
import { LessonProgress } from "../content/lesson-progress.entity";

const MAX_ATTACHMENT_SIZE = 25 * 1024 * 1024; // 25MB — screenshots/logs/PDFs, same ceiling as discussion attachments

// 2026-09 NDPP2000 Workshop relocation regression fix: courseId "72"'s
// original in-chapter Workshop Lesson (order 14, "01-15 Workshop", lessonId
// 34819893-7124-427f-8c48-53bbd24acae4) was moved OUT of course 72 into
// courseId "115" ("NDPP2000 Workshop") and turned into a real seat-booked
// session (Lesson.completionRule "session_attendance" — see
// training-sessions.service.ts, which writes the lesson_progress row via
// ContentService.updateLessonProgress once a booking is checked in).
// Course 72's certificate must still require that Lesson be completed —
// just at its new home instead of inside course 72's own chapter — so this
// maps course 72 to the relocated lesson's real, current lessonId.
// lesson_progress is keyed by (userId, lessonId) alone (no courseId
// involved in the actual lookup below); courseId 115 is documented here
// only for context. This is intentionally a one-off mapping, not a new
// generic "requiredLessonId" column — add another entry here only if a
// future course needs this exact same "certificate depends on a Lesson that
// now lives in a different course" wiring; don't generalize further until
// there's a second real caller.
const RELOCATED_WORKSHOP_LESSON_BY_COURSE: Record<string, string> = {
  "72": "34819893-7124-427f-8c48-53bbd24acae4", // now lives under courseId "115"
};

class RubricItemDto {
  @IsString() @IsNotEmpty() criterion: string;
  @IsNumber() @Min(0) maxPoints: number;
}

class CreateAssessmentDto {
  @IsString() @IsNotEmpty() courseId: string;
  @IsString() @IsNotEmpty() title: string;
  @IsString() @IsNotEmpty() instructions: string;
  @IsString() @IsNotEmpty() deliverables: string;
  @IsOptional() @IsString() passCriteria?: string;
  @IsOptional() @IsString() expectedResult?: string;
  @IsOptional() @IsInt() @Min(1) maxScore?: number;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => RubricItemDto) rubric?: RubricItemDto[];
  @IsOptional() @IsBoolean() isRequired?: boolean;
  @IsOptional() @IsInt() sortOrder?: number;
  @IsOptional() @IsArray() @IsString({ each: true }) skillTags?: string[];
}

class UpdateAssessmentDto {
  @IsOptional() @IsString() title?: string;
  @IsOptional() @IsString() instructions?: string;
  @IsOptional() @IsString() deliverables?: string;
  @IsOptional() @IsString() passCriteria?: string;
  @IsOptional() @IsString() expectedResult?: string;
  @IsOptional() @IsInt() @Min(1) maxScore?: number;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => RubricItemDto) rubric?: RubricItemDto[];
  @IsOptional() @IsBoolean() isRequired?: boolean;
  @IsOptional() @IsInt() sortOrder?: number;
  @IsOptional() @IsArray() @IsString({ each: true }) skillTags?: string[];
}

class SubmitAttemptDto {
  @IsOptional() @IsString() submissionText?: string;
  @IsOptional() @IsString() submissionLink?: string;
}

class RubricScoreDto {
  @IsString() @IsNotEmpty() criterion: string;
  @IsNumber() @Min(0) points: number;
  @IsNumber() @Min(0) maxPoints: number;
}

class ReviewAttemptDto {
  @IsIn(["passed", "failed"])
  status: "passed" | "failed";

  @IsOptional() @IsString() comment?: string;

  // คะแนนรวม — ใช้เมื่อ assessment ไม่มี rubric (ให้คะแนนตรงๆ)
  @IsOptional() @IsNumber() @Min(0) score?: number;

  // คะแนนแยกตาม rubric — เมื่อส่งมา จะคำนวณ score รวมจากผลบวกของ points ให้เอง
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => RubricScoreDto) rubricScores?: RubricScoreDto[];
}

// ขั้น "ปฏิบัติจริง" ของเส้นทางการเรียน: เรียน → สอบ (quiz) → ปฏิบัติ →
// certificate. QuizService.submit() already defers certificate issuance when
// this course has a required assessment the learner hasn't passed yet (see
// hasUnpassedRequiredPractical); the review() path here picks issuance back
// up the moment the last required practical is marked passed.
export interface PracticalCaller {
  userId: string;
  isAdmin: boolean;
  isManager: boolean;
}

export function practicalCaller(req: any): PracticalCaller {
  const roles: string[] = req.user?.roles ?? [];
  return { userId: req.user?.sub, isAdmin: roles.includes("admin"), isManager: roles.includes("manager") };
}

@Injectable()
export class PracticalService {
  constructor(
    @InjectRepository(PracticalAssessment) private assessmentRepo: Repository<PracticalAssessment>,
    @InjectRepository(PracticalAttempt) private attemptRepo: Repository<PracticalAttempt>,
    @InjectRepository(PracticalAttemptAttachment) private attachmentRepo: Repository<PracticalAttemptAttachment>,
    @InjectRepository(Quiz) private quizRepo: Repository<Quiz>,
    @InjectRepository(QuizAttempt) private quizAttemptRepo: Repository<QuizAttempt>,
    @InjectRepository(ManagerCourseEvaluation) private managerEvalRepo: Repository<ManagerCourseEvaluation>,
    @InjectRepository(LessonProgress) private lessonProgressRepo: Repository<LessonProgress>,
    @InjectRepository(TeamMembership) private teamRepo: Repository<TeamMembership>,
    private certificates: CertificatesService,
    private courses: CoursesService,
    private keycloakAdmin: KeycloakAdminClient,
    private storage: MinioStorageClient,
    private notifications: NotificationsService
  ) {}

  // Learners only ever see published assessments; admin/manager (isStaff)
  // sees everything, including drafts still being authored — same "who
  // sees drafts" split as CoursesService.listAll's admin-only status filter.
  listForCourse(courseId: string, isStaff: boolean): Promise<PracticalAssessment[]> {
    return this.assessmentRepo.find({
      where: isStaff ? { courseId } : { courseId, isPublished: true },
      order: { sortOrder: "ASC", createdAt: "ASC" },
    });
  }

  private validateRubric(dto: { maxScore?: number; rubric?: { criterion: string; maxPoints: number }[] }): void {
    if (!dto.rubric?.length) return;
    const rubricTotal = dto.rubric.reduce((sum, r) => sum + r.maxPoints, 0);
    if (dto.maxScore !== undefined && rubricTotal !== dto.maxScore) {
      throw new BadRequestException(`ผลรวมคะแนน rubric (${rubricTotal}) ต้องเท่ากับคะแนนเต็ม (${dto.maxScore})`);
    }
  }

  createAssessment(dto: CreateAssessmentDto, createdBy?: string): Promise<PracticalAssessment> {
    this.validateRubric(dto);
    return this.assessmentRepo.save({ ...dto, createdBy });
  }

  async updateAssessment(assessmentId: string, dto: UpdateAssessmentDto): Promise<PracticalAssessment> {
    const existing = await this.assessmentRepo.findOneBy({ assessmentId });
    if (!existing) throw new NotFoundException("Assessment not found");
    this.validateRubric({ maxScore: dto.maxScore ?? existing.maxScore, rubric: dto.rubric ?? existing.rubric ?? undefined });
    return this.assessmentRepo.save({ ...existing, ...dto });
  }

  async deleteAssessment(assessmentId: string): Promise<void> {
    await this.assessmentRepo.delete({ assessmentId });
  }

  async publishAssessment(assessmentId: string): Promise<PracticalAssessment> {
    const existing = await this.assessmentRepo.findOneBy({ assessmentId });
    if (!existing) throw new NotFoundException("Assessment not found");
    existing.isPublished = true;
    existing.publishedAt = new Date();
    return this.assessmentRepo.save(existing);
  }

  async unpublishAssessment(assessmentId: string): Promise<PracticalAssessment> {
    const existing = await this.assessmentRepo.findOneBy({ assessmentId });
    if (!existing) throw new NotFoundException("Assessment not found");
    existing.isPublished = false;
    return this.assessmentRepo.save(existing);
  }

  async submit(assessmentId: string, userId: string, dto: SubmitAttemptDto): Promise<PracticalAttempt> {
    const assessment = await this.assessmentRepo.findOneBy({ assessmentId });
    if (!assessment) throw new NotFoundException("Assessment not found");
    if (!assessment.isPublished) {
      throw new BadRequestException("กิจกรรมนี้ยังไม่เผยแพร่ ส่งงานไม่ได้");
    }
    if (!dto.submissionText?.trim() && !dto.submissionLink?.trim()) {
      throw new BadRequestException("ต้องแนบคำอธิบายงานหรือลิงก์หลักฐานอย่างน้อยหนึ่งอย่าง");
    }
    return this.attemptRepo.save({
      assessmentId,
      courseId: assessment.courseId,
      userId,
      submissionText: dto.submissionText,
      submissionLink: dto.submissionLink,
      status: "submitted" as PracticalAttemptStatus,
    });
  }

  listAttemptsForUser(userId: string, courseId?: string): Promise<PracticalAttempt[]> {
    return this.attemptRepo.find({
      where: courseId ? { userId, courseId } : { userId },
      order: { submittedAt: "DESC" },
    });
  }

  // Reviewer queue — every submitted-and-waiting attempt, oldest first so
  // nobody's submission rots at the bottom. PracticalAttempt.userId is a
  // Keycloak id only (no local users table — see AGENTS.md); the reviewer
  // UI needs an actual name to show next to "ผู้ส่ง" instead of a raw uuid,
  // so resolve it here the same way maybeIssueCertificate() already does.
  async listPendingAttempts(caller: PracticalCaller): Promise<(PracticalAttempt & { userDisplayName?: string })[]> {
    let attempts: PracticalAttempt[];
    if (caller.isAdmin) {
      attempts = await this.attemptRepo.find({ where: { status: "submitted" }, order: { submittedAt: "ASC" } });
    } else {
      // Manager: only direct reports (team_membership.managerId = caller), never the manager's own work.
      const team = await this.teamRepo.find({ where: { managerId: caller.userId } });
      const memberIds = team.map((m) => m.userId).filter((id) => id !== caller.userId);
      if (memberIds.length === 0) return [];
      attempts = await this.attemptRepo.find({
        where: { status: "submitted", userId: In(memberIds) },
        order: { submittedAt: "ASC" },
      });
    }
    if (attempts.length === 0) return attempts;
    const users = await this.keycloakAdmin.listAllUsers();
    const nameById = new Map(users.map((u) => [u.id, displayName(u)]));
    return attempts.map((a) => ({ ...a, userDisplayName: nameById.get(a.userId) }));
  }

  // Admin: any attempt. Manager: only an attempt submitted by one of their direct reports, and
  // never their own. Everyone else is refused; the learner who owns it passes only when allowOwner.
  private async assertCanReviewOrView(attempt: PracticalAttempt, caller: PracticalCaller, opts: { allowOwner: boolean }): Promise<void> {
    if (caller.isAdmin) return;
    if (attempt.userId === caller.userId) {
      if (opts.allowOwner) return;
      throw new ForbiddenException("ตรวจงานของตัวเองไม่ได้");
    }
    const membership = await this.teamRepo.findOneBy({ userId: attempt.userId });
    if (caller.isManager && membership?.managerId === caller.userId) return;
    throw new ForbiddenException("ดูหรือตรวจงานของผู้อื่นได้เฉพาะสมาชิกในทีมของคุณเท่านั้น");
  }

  async review(attemptId: string, dto: ReviewAttemptDto, caller: PracticalCaller): Promise<PracticalAttempt> {
    const reviewerId = caller.userId;
    const attempt = await this.attemptRepo.findOneBy({ attemptId });
    if (!attempt) throw new NotFoundException("Attempt not found");
    await this.assertCanReviewOrView(attempt, caller, { allowOwner: caller.isAdmin });
    const assessment = await this.assessmentRepo.findOneBy({ assessmentId: attempt.assessmentId });

    attempt.status = dto.status;
    attempt.reviewerComment = dto.comment;
    attempt.reviewedBy = reviewerId;
    attempt.reviewedAt = new Date();

    // "ให้คะแนนตาม Rubric" + "อัปเดต Practical Score" — rubricScores wins
    // when given (score is derived, never trusted from the client alongside
    // it); otherwise fall back to a flat score if the reviewer sent one.
    if (dto.rubricScores?.length) {
      if (assessment?.maxScore !== undefined) {
        const total = dto.rubricScores.reduce((sum, r) => sum + r.points, 0);
        if (total > assessment.maxScore) {
          throw new BadRequestException(`คะแนนรวม (${total}) เกินคะแนนเต็ม (${assessment.maxScore})`);
        }
      }
      attempt.rubricScores = dto.rubricScores;
      attempt.score = dto.rubricScores.reduce((sum, r) => sum + r.points, 0);
    } else if (dto.score !== undefined) {
      if (assessment && dto.score > assessment.maxScore) {
        throw new BadRequestException(`คะแนน (${dto.score}) เกินคะแนนเต็ม (${assessment.maxScore})`);
      }
      attempt.score = dto.score;
    }

    const saved = await this.attemptRepo.save(attempt);
    if (dto.status === "passed") {
      // อาจเป็นด่านสุดท้ายที่ค้างอยู่ — ถ้าครบทุกเงื่อนไขแล้ว ออก certificate ตรงนี้
      await this.maybeIssueCertificate(attempt.userId, attempt.courseId);
    }
    return saved;
  }

  // "อัปเดต Practical Score" ที่ผู้เรียนดูได้เอง — best (highest-scoring)
  // graded attempt per assessment, so a failed retake doesn't overwrite a
  // learner's already-passed score in this summary.
  async getScoreSummary(userId: string, courseId?: string): Promise<{ assessmentId: string; title: string; maxScore: number; bestScore: number | null; status: PracticalAttemptStatus | null }[]> {
    const assessments = await this.assessmentRepo.find({ where: courseId ? { courseId } : {} });
    const attempts = await this.attemptRepo.find({ where: courseId ? { userId, courseId } : { userId } });
    return assessments.map((a) => {
      const mine = attempts.filter((t) => t.assessmentId === a.assessmentId && t.score !== null && t.score !== undefined);
      const best = mine.sort((x, y) => (y.score ?? 0) - (x.score ?? 0))[0];
      return {
        assessmentId: a.assessmentId,
        title: a.title,
        maxScore: a.maxScore,
        bestScore: best?.score ?? null,
        status: best?.status ?? null,
      };
    });
  }

  async uploadAttachment(attemptId: string, file: Express.Multer.File | undefined, caller: PracticalCaller): Promise<PracticalAttemptAttachment> {
    const uploadedBy = caller.userId;
    if (!file) throw new BadRequestException("กรุณาแนบไฟล์");
    const attempt = await this.attemptRepo.findOneBy({ attemptId });
    if (!attempt) throw new NotFoundException("Attempt not found");
    // Only the learner who owns the attempt (or an admin) may attach files to it.
    if (!caller.isAdmin && attempt.userId !== caller.userId) throw new ForbiddenException("แนบไฟล์ให้งานของผู้อื่นไม่ได้");
    if (file.size > MAX_ATTACHMENT_SIZE) throw new BadRequestException("ไฟล์มีขนาดใหญ่เกินไป (สูงสุด 25MB)");

    const storageKey = `${attemptId}/${randomUUID()}-${file.originalname}`;
    await this.storage.upload(storageKey, file.buffer, file.mimetype);
    return this.attachmentRepo.save(
      this.attachmentRepo.create({
        attemptId,
        storageKey,
        fileName: file.originalname,
        mimeType: file.mimetype,
        fileSizeBytes: file.size,
        uploadedBy,
      })
    );
  }

  async listAttachments(attemptId: string, caller: PracticalCaller): Promise<PracticalAttemptAttachment[]> {
    const attempt = await this.attemptRepo.findOneBy({ attemptId });
    if (!attempt) throw new NotFoundException("Attempt not found");
    await this.assertCanReviewOrView(attempt, caller, { allowOwner: true });
    return this.attachmentRepo.find({ where: { attemptId }, order: { createdAt: "ASC" } });
  }

  async getAttachmentDownloadStream(attachmentId: string, caller: PracticalCaller) {
    const file = await this.attachmentRepo.findOneBy({ attachmentId });
    if (!file) throw new NotFoundException("ไม่พบไฟล์แนบนี้");
    const attempt = await this.attemptRepo.findOneBy({ attemptId: file.attemptId });
    if (!attempt) throw new NotFoundException("Attempt not found");
    await this.assertCanReviewOrView(attempt, caller, { allowOwner: true });
    const stream = await this.storage.getStream(file.storageKey);
    return { file, stream };
  }

  async removeAttachment(attachmentId: string, caller: PracticalCaller): Promise<void> {
    const file = await this.attachmentRepo.findOneBy({ attachmentId });
    if (!file) throw new NotFoundException("ไม่พบไฟล์แนบนี้");
    // Only the uploader or an admin may delete an attachment (a reviewing manager may not).
    if (!caller.isAdmin && file.uploadedBy !== caller.userId) throw new ForbiddenException("ลบไฟล์แนบของผู้อื่นไม่ได้");
    await this.storage.remove(file.storageKey);
    await this.attachmentRepo.delete(attachmentId);
  }

  /** วิชานี้ยังมีงานปฏิบัติภาคบังคับที่ user คนนี้ยังไม่ผ่านเหลืออยู่ไหม */
  async hasUnpassedRequiredPractical(userId: string, courseId: string): Promise<boolean> {
    const required = await this.assessmentRepo.find({ where: { courseId, isRequired: true } });
    if (required.length === 0) return false;
    const passed = await this.attemptRepo.find({ where: { userId, courseId, status: "passed" } });
    const passedIds = new Set(passed.map((a) => a.assessmentId));
    return required.some((r) => !passedIds.has(r.assessmentId));
  }

  /**
   * True when courseId has a relocated-workshop certificate prerequisite
   * (see RELOCATED_WORKSHOP_LESSON_BY_COURSE) AND this user hasn't
   * completed it yet. Courses with no entry in that map always return
   * false — this never blocks a course that never had this dependency.
   */
  async hasIncompleteRelocatedWorkshop(userId: string, courseId: string): Promise<boolean> {
    const requiredLessonId = RELOCATED_WORKSHOP_LESSON_BY_COURSE[courseId];
    if (!requiredLessonId) return false;
    const done = await this.lessonProgressRepo.findOneBy({ userId, lessonId: requiredLessonId });
    return !done;
  }

  // Issues the certificate iff (1) the course's quiz is passed (best-ever
  // attempt, same rule as QuizService), (2) no required practical is still
  // unpassed, (2b) no relocated-workshop prerequisite is still incomplete
  // (course 72 only — see hasIncompleteRelocatedWorkshop), (3) manager
  // approval isn't required or already given (Workflow 29 "ตรวจ Manager
  // Approval ถ้ากำหนด" — same gate QuizService.submit() uses), (4) no
  // certificate already exists. Safe to call repeatedly.
  private async maybeIssueCertificate(userId: string, courseId: string): Promise<void> {
    const quiz = await this.quizRepo.findOneBy({ courseId });
    if (!quiz || !(quiz.issuesCertificate ?? true)) return;
    const attempts = await this.quizAttemptRepo.find({ where: { userId, courseId } });
    if (!attempts.some((a) => a.passed)) return;
    if (await this.hasUnpassedRequiredPractical(userId, courseId)) return;
    if (await this.hasIncompleteRelocatedWorkshop(userId, courseId)) return;
    // Manager assessment is evidence for development reporting, not a
    // certificate gate. Once quiz/practical requirements pass, admin owns
    // the final issuance decision through CertificateApproval.
    // 2026-08-26: no longer issues a real certificate directly — records
    // eligibility for admin approval instead (see
    // CertificatesService.recordPendingApproval/.approve()). hasPendingOrIssued
    // covers both "already has a real cert" and "already has a pending
    // approval queued", same dedupe intent the old `existing` check had.
    if (await this.certificates.hasPendingOrIssued(userId, courseId)) return;
    const [course, kcUser] = await Promise.all([
      this.courses.get(courseId),
      this.keycloakAdmin.listAllUsers().then((users) => users.find((u) => u.id === userId)),
    ]);
    // Workflow 29 ขั้นตอน "แจ้งผู้เรียน" — this is the SECOND place a
    // certificate can become eligible for approval (see QuizService.submit()'s
    // own identical call for the first), since the practical/lab may be the
    // last gate to clear after the quiz was already passed earlier. The
    // actual "แจ้งผู้เรียน" notification now fires from
    // CertificatesService.approve() instead, once an admin actually approves
    // — there's nothing real to notify the learner about yet at this point.
    await this.certificates.recordPendingApproval(userId, displayName(kcUser), courseId, course.title);
  }
}

// GET    /practical/courses/:courseId              — โจทย์ปฏิบัติของวิชา (learner เห็นเฉพาะที่ publish แล้ว)
// POST   /practical/assessments                    — สร้างโจทย์ (admin)
// PATCH  /practical/assessments/:id                — แก้โจทย์ (admin)
// DELETE /practical/assessments/:id                — ลบโจทย์ (admin)
// POST   /practical/assessments/:id/publish        — เผยแพร่กิจกรรม (admin)
// POST   /practical/assessments/:id/unpublish      — ถอนการเผยแพร่ (admin)
// POST   /practical/assessments/:id/submit         — พนักงานส่งงาน
// GET    /practical/attempts/mine?courseId=        — ประวัติการส่งของตัวเอง
// GET    /practical/attempts/pending               — คิวรอตรวจ (admin = ทั้งหมด, manager = เฉพาะลูกทีมตัวเอง)
// PATCH  /practical/attempts/:id/review            — ตรวจให้คะแนนตาม rubric + ผ่าน/ไม่ผ่าน (admin ทุกคน, manager เฉพาะลูกทีม)
// GET    /practical/score/mine?courseId=           — Practical Score ของตัวเอง
// POST   /practical/attempts/:id/attachments       — แนบไฟล์กับ submission
// GET    /practical/attempts/:id/attachments        — ไฟล์แนบของ submission
// GET    /practical/attachments/:id/download        — ดาวน์โหลดไฟล์แนบ
// DELETE /practical/attachments/:id                 — ลบไฟล์แนบ
@Controller("practical")
export class PracticalController {
  constructor(private readonly service: PracticalService) {}

  @Get("courses/:courseId")
  listForCourse(@Param("courseId") courseId: string, @Req() req: any) {
    const isStaff = !!req.user?.roles?.some((r: string) => ["admin", "manager"].includes(r));
    return this.service.listForCourse(courseId, isStaff);
  }

  @Post("assessments")
  @Roles("admin")
  create(@Body() dto: CreateAssessmentDto, @Req() req: any) {
    return this.service.createAssessment(dto, req.user?.sub);
  }

  @Patch("assessments/:id")
  @Roles("admin")
  update(@Param("id") id: string, @Body() dto: UpdateAssessmentDto) {
    return this.service.updateAssessment(id, dto);
  }

  @Delete("assessments/:id")
  @Roles("admin")
  remove(@Param("id") id: string) {
    return this.service.deleteAssessment(id);
  }

  @Post("assessments/:id/publish")
  @Roles("admin")
  publish(@Param("id") id: string) {
    return this.service.publishAssessment(id);
  }

  @Post("assessments/:id/unpublish")
  @Roles("admin")
  unpublish(@Param("id") id: string) {
    return this.service.unpublishAssessment(id);
  }

  @Post("assessments/:id/submit")
  submit(@Param("id") id: string, @Body() dto: SubmitAttemptDto, @Req() req: any) {
    return this.service.submit(id, req.user?.sub, dto);
  }

  @Get("attempts/mine")
  mine(@Req() req: any, @Query("courseId") courseId?: string) {
    return this.service.listAttemptsForUser(req.user?.sub, courseId);
  }

  // Admin sees the whole queue; a manager sees (and may review) only their direct reports' work
  // (team_membership.managerId). Decided 2026-10-20 after org-wide manager access was closed.
  @Get("attempts/pending")
  @Roles("admin", "manager")
  pending(@Req() req: any) {
    return this.service.listPendingAttempts(practicalCaller(req));
  }

  @Get("score/mine")
  myScore(@Req() req: any, @Query("courseId") courseId?: string) {
    return this.service.getScoreSummary(req.user?.sub, courseId);
  }

  @Post("attempts/:id/attachments")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_ATTACHMENT_SIZE } }))
  uploadAttachment(@Param("id") attemptId: string, @UploadedFile() file: Express.Multer.File | undefined, @Req() req: any) {
    return this.service.uploadAttachment(attemptId, file, practicalCaller(req));
  }

  @Get("attempts/:id/attachments")
  listAttachments(@Param("id") attemptId: string, @Req() req: any) {
    return this.service.listAttachments(attemptId, practicalCaller(req));
  }

  @Get("attachments/:id/download")
  async downloadAttachment(@Param("id") id: string, @Req() req: any, @Res() res: Response) {
    const { file, stream } = await this.service.getAttachmentDownloadStream(id, practicalCaller(req));
    res.setHeader("Content-Type", file.mimeType || "application/octet-stream");
    res.setHeader("Content-Disposition", `inline; filename="${file.fileName}"`);
    (stream as any).pipe(res);
  }

  @Delete("attachments/:id")
  removeAttachment(@Param("id") id: string, @Req() req: any) {
    return this.service.removeAttachment(id, practicalCaller(req));
  }

  @Patch("attempts/:id/review")
  @Roles("admin", "manager")
  review(@Param("id") id: string, @Body() dto: ReviewAttemptDto, @Req() req: any) {
    return this.service.review(id, dto, practicalCaller(req));
  }
}

@Module({
  imports: [
    // Quiz/QuizAttempt/Certificate repos registered here directly (not via
    // QuizModule) — QuizModule imports THIS module for the certificate gate,
    // so importing it back would be circular.
    TypeOrmModule.forFeature([
      PracticalAssessment,
      PracticalAttempt,
      PracticalAttemptAttachment,
      Quiz,
      QuizAttempt,
      Certificate,
      ManagerCourseEvaluation,
      LessonProgress,
      TeamMembership,
    ]),
    CertificatesModule,
    CoursesModule,
    KeycloakAdminModule,
    NotificationsModule,
  ],
  controllers: [PracticalController],
  providers: [PracticalService, MinioStorageClient],
  exports: [PracticalService],
})
export class PracticalModule {}
