import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UploadedFiles,
  UseInterceptors,
} from "@nestjs/common";
import { FileFieldsInterceptor, FileInterceptor } from "@nestjs/platform-express";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { IsBoolean, IsIn, IsNotEmpty, IsNumber, IsOptional, IsString } from "class-validator";
import { Response } from "express";
import { ContentService } from "./content.service";
import { Roles } from "../auth/roles.guard";
import { ContentType, ContentVisibility, DocumentType } from "./content-file.entity";
import { COMPLETION_RULES, CompletionRule, LESSON_TYPES, LessonType } from "./lesson.entity";
// Repository injected directly rather than importing TeamModule/TeamService
// — TeamModule already imports ContentModule (for the reset-log history on
// the Manager Dashboard), so importing TeamModule back here would be a
// circular module dependency. This just needs one lookup, not the whole
// service.
import { TeamMembership } from "../team/team-membership.entity";
import { EnrollmentsService } from "../enrollments/enrollments.service";

const CONTENT_TYPES: ContentType[] = ["Video", "Document", "Slide", "Lab", "H5P"];
const DOCUMENT_TYPES: DocumentType[] = [
  "Manual",
  "Guide",
  "Worksheet",
  "Reference",
  "Policy",
  "Installation Guide",
  "Lab Document",
  "Course Slide",
];

class CreateChapterDto {
  @IsString()
  @IsNotEmpty()
  courseId: string;

  @IsString()
  @IsNotEmpty()
  title: string;

  @IsOptional()
  @IsString()
  objective?: string;
}

class UpdateChapterDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  objective?: string;
}

class MoveDto {
  @IsIn(["up", "down"])
  direction: "up" | "down";
}

class CreateLessonDto {
  @IsString()
  @IsNotEmpty()
  chapterId: string;

  @IsString()
  @IsNotEmpty()
  title: string;

  @IsOptional()
  @IsIn(LESSON_TYPES)
  type?: LessonType;

  @IsOptional()
  durationMinutes?: number;

  @IsOptional()
  @IsIn(COMPLETION_RULES)
  completionRule?: CompletionRule;

  @IsOptional()
  completionThreshold?: number;
}

class UpdateLessonDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsIn(LESSON_TYPES)
  type?: LessonType;

  @IsOptional()
  durationMinutes?: number;

  @IsOptional()
  @IsIn(COMPLETION_RULES)
  completionRule?: CompletionRule;

  @IsOptional()
  completionThreshold?: number;
}

class MarkChapterCompleteDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsString()
  @IsNotEmpty()
  courseId: string;
}

class LessonProgressDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsString()
  @IsNotEmpty()
  courseId: string;

  @IsOptional()
  watchPercent?: number;
}

// Workflow 25 (การติดตามวิดีโอ)
class WatchProgressDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsString()
  @IsNotEmpty()
  courseId: string;

  // ต้องมี decorator อย่างน้อยหนึ่งตัว ไม่งั้น global ValidationPipe
  // (whitelist: true ใน main.ts) จะตัดฟิลด์นี้ทิ้งก่อนถึง controller เงียบๆ
  // (เจอบั๊กจริงตอนทดสอบ: ส่ง positionSeconds มาแต่ dto กลับเป็น undefined)
  @IsNumber()
  positionSeconds: number;

  @IsNumber()
  deltaWatchedSeconds: number;

  @IsOptional()
  @IsNumber()
  durationSeconds?: number;
}

// Workflow 26 (การอ่านเอกสาร)
class DocumentOpenDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsString()
  @IsNotEmpty()
  lessonId: string;

  @IsString()
  @IsNotEmpty()
  courseId: string;
}

class DocumentReadProgressDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsString()
  @IsNotEmpty()
  lessonId: string;

  @IsString()
  @IsNotEmpty()
  courseId: string;

  // ต้องมี decorator เสมอ (whitelist: true ตัดฟิลด์ที่ไม่มี decorator ทิ้ง) —
  // เจอบั๊กแบบเดียวกับ WatchProgressDto มาก่อนแล้ว
  @IsNumber()
  deltaSeconds: number;
}

class ResetChapterProgressDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsString()
  @IsNotEmpty()
  courseId: string;

  @IsOptional()
  @IsBoolean()
  adminOverride?: boolean;
}

class UpdateStatusDto {
  @IsIn(["ready", "need_review", "error"])
  status: "ready" | "need_review" | "error";
}

// Multipart form fields (see UploadContentFileDto's comment on why these
// are plain strings, not JSON-body DTOs).
class CreateVersionDto {
  @IsString()
  @IsNotEmpty()
  versionNumber: string;

  @IsOptional()
  @IsString()
  changeSummary?: string;
}

class ReviewVersionDto {
  @IsIn(["pending", "passed", "needs_minor_fix", "needs_fix", "rejected"])
  reviewStatus: "pending" | "passed" | "needs_minor_fix" | "needs_fix" | "rejected";

  @IsOptional()
  @IsString()
  reviewComment?: string;
}

// Multipart form fields arrive as plain strings (no @Type() coercion the
// way a JSON body gets from class-transformer) — parsed by hand in the
// controller below rather than leaning on ValidationPipe for this DTO.
class UploadContentFileDto {
  @IsString()
  @IsNotEmpty()
  lessonId: string;

  @IsIn(CONTENT_TYPES)
  contentType: ContentType;

  @IsOptional()
  @IsIn(DOCUMENT_TYPES)
  documentType?: DocumentType;

  @IsOptional()
  @IsIn(["TH", "EN", "TH+EN"])
  language?: "TH" | "EN" | "TH+EN";

  @IsString()
  @IsNotEmpty()
  title: string;

  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() characterCount?: string;
  @IsOptional() @IsString() product?: string;
  @IsOptional() @IsString() category?: string;
  @IsOptional() @IsIn(["101", "201", "301", "401", "501"]) level?: "101" | "201" | "301" | "401" | "501";
  @IsOptional() @IsString() targetAudience?: string; // comma-separated
  @IsOptional() @IsString() tags?: string; // comma-separated
  @IsOptional() @IsString() version?: string;
  @IsOptional() @IsString() ownerUserId?: string;
  @IsOptional() @IsString() reviewerUserId?: string;
  @IsOptional() @IsString() contentExpiresAt?: string;
  @IsOptional() @IsString() externalLink?: string;

  // Workflow 12 (การอัปโหลดวิดีโอ) — only meaningful when contentType is
  // "Video"; read off the browser's <video> element client-side (see
  // UploadContentStep.tsx), so these arrive as plain numeric strings same as
  // every other multipart field here.
  @IsOptional() @IsString() videoDurationSeconds?: string;
  @IsOptional() @IsString() videoResolution?: string;

  @IsOptional() @IsString() requireSequential?: string;
  @IsOptional() @IsString() isFreePreview?: string;
  @IsOptional() @IsString() requireReadAcknowledgment?: string;
  @IsOptional() @IsString() published?: string;

  // Workflow "Facilitator Guide" gate (2026-09-25) — see ContentFile.
  // visibility's comment for the full reasoning. Optional so every existing
  // upload-form submission (which never sends this field) keeps defaulting
  // to "learner" exactly as before.
  @IsOptional() @IsIn(["learner", "facilitator_only"]) visibility?: ContentVisibility;
}

class SetPublishedDto {
  @IsBoolean()
  published: boolean;
}

class SetVisibilityDto {
  @IsIn(["learner", "facilitator_only"])
  visibility: ContentVisibility;
}

function splitCsv(v?: string): string[] | undefined {
  if (!v) return undefined;
  return v.split(",").map((s) => s.trim()).filter(Boolean);
}
function toBool(v?: string): boolean | undefined {
  if (v === undefined) return undefined;
  return v === "true" || v === "1";
}
function toNum(v?: string): number | undefined {
  if (v === undefined || v === "") return undefined;
  const n = Number(v);
  return Number.isNaN(n) ? undefined : n;
}

// GET/POST /chapters, /lessons — course structure (Section 1 of the plan)
// GET/POST/PATCH/DELETE /content-files — the actual upload/manage flow
@Controller()
export class ContentController {
  constructor(
    private readonly service: ContentService,
    @InjectRepository(TeamMembership) private teamRepo: Repository<TeamMembership>,
    private readonly enrollments: EnrollmentsService
  ) {}

  // Workflow 24 ข้อ "ระบบตรวจ Enrollment" — for the two WRITE routes below
  // (mark chapter/lesson complete): only the learner themselves (or an
  // admin) can ever be the one actually progressing through a course — a
  // manager "previewing" an employee never writes on their behalf, so this
  // stays a strict self-or-admin check. Previously neither of these routes
  // checked ownership OR enrollment at all, so any logged-in user could
  // pass ANY userId and write chapter/lesson progress for a course they
  // were never enrolled in.
  private async assertLearnerAccess(req: any, userId: string, courseId: string): Promise<void> {
    const isAdmin = req.user?.roles?.includes("admin");
    if (userId !== req.user?.sub && !isAdmin) {
      throw new ForbiddenException("บันทึกความคืบหน้าแทนผู้อื่นไม่ได้");
    }
    if (!isAdmin && !(await this.enrollments.isEnrolled(userId, courseId))) {
      throw new ForbiddenException("ต้องลงทะเบียนเรียนรายวิชานี้ก่อน");
    }
  }

  // Same ownership rule as ProfileService.canActOnBehalfOf/
  // SkillGapService.canViewSkillGap — self, admin, or the target's real
  // manager — for the two READ routes below (chapter/lesson progress).
  // Unlike assertLearnerAccess above, this one has to allow "manager of
  // target" too: the Manager Dashboard/Catalog's "employee preview" feature
  // (useEffectiveUserId) fetches a team member's real progress through
  // these exact routes with that member's userId, not the manager's own.
  private async assertProgressReadAccess(req: any, userId: string, courseId: string): Promise<void> {
    const callerId = req.user?.sub;
    const isAdmin = req.user?.roles?.includes("admin");
    if (userId === callerId || isAdmin) return;
    const membership = await this.teamRepo.findOneBy({ userId });
    if (membership?.managerId === callerId) return;
    throw new ForbiddenException("ดูความคืบหน้าของผู้อื่นได้เฉพาะสมาชิกในทีมของคุณเท่านั้น");
  }

  // Gate for actually reading/streaming a content item's bytes
  // (download/thumbnail/subtitle) — courseId isn't in the URL for these, so
  // it's resolved from the contentFileId itself (file -> lesson -> chapter
  // -> course). Admins bypass (they manage content across every course
  // regardless of enrollment); a file marked isFreePreview ("แสดงตัวอย่าง
  // วิดีโอ", Workflow 12) is deliberately viewable before enrolling, so it
  // bypasses the check too rather than the feature being silently broken by
  // this gate.
  private async assertContentAccess(req: any, contentFileId: string): Promise<void> {
    if (req.user?.roles?.includes("admin")) return;
    const file = await this.service.findOne(contentFileId);
    // Facilitator-only gate (ContentFile.visibility, added 2026-09-25) —
    // checked before the isFreePreview bypass on purpose: a Facilitator
    // Guide (debrief notes/model answers) must never be viewable by a plain
    // learner, including pre-enrollment via isFreePreview. This project has
    // no separate "facilitator"/"trainer" Keycloak role today, so admin is
    // deliberately the only bypass — see content-file.entity.ts's
    // ContentVisibility comment for the full reasoning on that call.
    if (file.visibility === "facilitator_only") {
      throw new ForbiddenException("เนื้อหานี้สำหรับวิทยากร/แอดมินเท่านั้น ไม่เปิดให้ผู้เรียนเข้าถึง");
    }
    if (file.isFreePreview) return;
    const courseId = await this.service.getCourseIdForLesson(file.lessonId);
    if (!courseId || !(await this.enrollments.isEnrolled(req.user?.sub, courseId))) {
      throw new ForbiddenException("ต้องลงทะเบียนเรียนรายวิชานี้ก่อนจึงจะเข้าถึงเนื้อหานี้ได้");
    }
  }

  @Get("chapters")
  listChapters(@Query("courseId") courseId: string) {
    return this.service.listChapters(courseId);
  }

  @Post("chapters")
  @Roles("admin")
  createChapter(@Body() dto: CreateChapterDto) {
    return this.service.createChapter(dto.courseId, dto.title, dto.objective);
  }

  @Patch("chapters/:id")
  @Roles("admin")
  updateChapter(@Param("id") chapterId: string, @Body() dto: UpdateChapterDto) {
    return this.service.updateChapter(chapterId, dto.title, dto.objective);
  }

  @Post("chapters/:id/move")
  @Roles("admin")
  moveChapter(@Param("id") chapterId: string, @Body() dto: MoveDto) {
    return this.service.moveChapter(chapterId, dto.direction);
  }

  @Get("lessons")
  listLessons(@Query("chapterId") chapterId?: string, @Query("courseId") courseId?: string) {
    return this.service.listLessons(chapterId, courseId);
  }

  // Real per-user chapter completion, powering the sequential Lesson
  // Player's lock/gray-out state.
  @Get("chapters/progress")
  async getChapterProgress(@Query("userId") userId: string, @Query("courseId") courseId: string, @Req() req: any) {
    await this.assertProgressReadAccess(req, userId, courseId);
    return this.service.getChapterProgress(userId, courseId);
  }

  @Post("chapters/:id/complete")
  async markChapterComplete(@Param("id") chapterId: string, @Body() dto: MarkChapterCompleteDto, @Req() req: any) {
    await this.assertLearnerAccess(req, dto.userId, dto.courseId);
    return this.service.markChapterComplete(dto.userId, chapterId, dto.courseId);
  }

  // Real per-Lesson completion (Workflow 11's Completion Rule), one level
  // below chapters/progress above — this is what markChapterComplete now
  // checks before letting the Chapter itself be marked complete.
  @Get("lessons/progress")
  async getLessonProgress(@Query("userId") userId: string, @Query("courseId") courseId: string, @Req() req: any) {
    await this.assertProgressReadAccess(req, userId, courseId);
    return this.service.getLessonProgress(userId, courseId);
  }

  @Post("lessons/:id/progress")
  async updateLessonProgress(@Param("id") lessonId: string, @Body() dto: LessonProgressDto, @Req() req: any) {
    await this.assertLearnerAccess(req, dto.userId, dto.courseId);
    return this.service.updateLessonProgress(dto.userId, lessonId, dto.courseId, dto.watchPercent);
  }

  // Round-2 learners only: may this user mark lessons as "already learned"
  // without re-watching? (see ContentService.hasPriorCompletion)
  @Get("lessons/skip-eligibility")
  async getSkipEligibility(@Query("userId") userId: string, @Query("courseId") courseId: string, @Req() req: any) {
    await this.assertLearnerAccess(req, userId, courseId);
    return { eligible: await this.service.hasPriorCompletion(userId, courseId) };
  }

  @Post("lessons/:id/mark-previously-completed")
  async markLessonPreviouslyCompleted(@Param("id") lessonId: string, @Body() dto: LessonProgressDto, @Req() req: any) {
    await this.assertLearnerAccess(req, dto.userId, dto.courseId);
    return this.service.markLessonPreviouslyCompleted(dto.userId, lessonId, dto.courseId);
  }

  // Workflow 25 ข้อ 4-7 — เรียกเป็นช่วงๆ ระหว่างเล่น + ตอนหยุด/ปิดวิดีโอ
  @Post("lessons/:id/watch-progress")
  async recordWatchProgress(@Param("id") lessonId: string, @Body() dto: WatchProgressDto, @Req() req: any) {
    await this.assertLearnerAccess(req, dto.userId, dto.courseId);
    return this.service.recordWatchProgress({
      userId: dto.userId,
      lessonId,
      courseId: dto.courseId,
      positionSeconds: dto.positionSeconds,
      deltaWatchedSeconds: dto.deltaWatchedSeconds,
      durationSeconds: dto.durationSeconds,
    });
  }

  // ข้อ 7 "ระบบบันทึกตำแหน่งล่าสุด" — โหลดตอนเปิดวิดีโอเพื่อ resume
  @Get("lessons/:id/watch-progress")
  async getWatchProgress(@Param("id") lessonId: string, @Query("userId") userId: string, @Query("courseId") courseId: string, @Req() req: any) {
    await this.assertProgressReadAccess(req, userId, courseId);
    return this.service.getWatchProgress(userId, lessonId);
  }

  // Real per-course "can this employee reset it themselves right now" gate
  // (see getSelfServiceResetGate) — used both by the employee's own reset
  // button (enable/disable + remaining-count message) and by the manager's
  // per-member reset button color (gray while the employee still has self-
  // resets left, red once it's genuinely the manager's turn).
  // Previously no ownership check — any logged-in user could pass ANY
  // userId and read their self-reset quota/gate state. Same
  // assertProgressReadAccess as the sibling GET progress routes above (self,
  // admin, or the target's real manager) — the Manager Dashboard's per-
  // member reset button (manager/members/page.tsx) genuinely needs a real
  // manager to read a real team member's gate here, not just self/admin.
  @Get("chapters/reset-status")
  async getResetStatus(@Query("userId") userId: string, @Query("courseId") courseId: string, @Req() req: any) {
    await this.assertProgressReadAccess(req, userId, courseId);
    return this.service.getSelfServiceResetGate(userId, courseId);
  }

  // Two real actors can land here, each with different rules:
  // - the employee resetting THEIR OWN progress: reason is ALWAYS
  //   "self_service" — checked before the admin branch below, because an
  //   account that also happens to carry the "admin" role (e.g. the shared
  //   test account used to preview every menu) is still doing a genuine
  //   self-reset when isSelf is true, not an admin-on-someone-else action.
  //   Getting this order backwards silently mislabels every self-reset from
  //   such an account as "manual_admin", which getSelfServiceResetGate
  //   treats as "someone else's turn" and breaks its count on — so the
  //   "(เหลือ X จาก 3 ครั้ง)" display would stay stuck forever no matter how
  //   many times that account clicked its own reset button. Only the QUOTA
  //   CHECK is skipped for an admin acting on themselves (never blocked);
  //   the loop limit still applies to every other self-reset.
  // - admin resetting someone ELSE's progress: always allowed.
  //   A manager could previously reset a real member of their own team too
  //   (verified via TeamMembership) — removed at the user's explicit
  //   request: resetting someone else's progress is now admin-only, same
  //   authority change as enrollment-request approval (see
  //   EnrollmentRequestController). Admin already has a dedicated page for
  //   this (frontend/app/(app)/admin/reset-progress/page.tsx), so removing
  //   the manager path leaves no functional gap.
  @Post("chapters/reset")
  @Roles("employee", "admin")
  async resetChapterProgress(@Body() dto: ResetChapterProgressDto, @Req() req: any) {
    const isAdmin = req.user?.roles?.includes("admin");
    const isSelf = req.user?.sub === dto.userId;
    let reason: "manual_admin" | "self_service";

    if (dto.adminOverride) {
      if (!isAdmin) {
        throw new ForbiddenException("เฉพาะ admin เท่านั้นที่คืนโควตารีเซ็ตด้วยตัวเองได้");
      }
      // Must win over isSelf so an admin can restore their own/test-admin quota.
      reason = "manual_admin";
    } else if (isSelf) {
      // วิชาแบบทดสอบ PDPA สอบได้ครั้งเดียว: ผู้เรียนรีเซ็ตเองไม่ได้ (admin ยังรีเซ็ตได้เผื่อกรณีฉุกเฉิน)
      if (!isAdmin && (await this.service.isPdpaExamCourse(dto.courseId))) {
        throw new ForbiddenException("แบบทดสอบนี้สอบได้ครั้งเดียวเท่านั้น ไม่สามารถรีเซ็ตด้วยตัวเองได้ กรุณาติดต่อผู้ดูแลระบบ");
      }
      if (!isAdmin) {
        const gate = await this.service.getSelfServiceResetGate(dto.userId, dto.courseId);
        if (!gate.canSelfReset) {
          throw new ForbiddenException(
            `คุณใช้สิทธิ์รีเซ็ตด้วยตัวเองครบ ${gate.limit} ครั้งแล้วสำหรับรอบนี้ กรุณาติดต่อ Admin เพื่อรีเซ็ตให้ในครั้งถัดไป`
          );
        }
      }
      reason = "self_service";
    } else if (isAdmin) {
      reason = "manual_admin";
    } else {
      throw new ForbiddenException("รีเซ็ตบทเรียนให้ผู้อื่นได้เฉพาะ admin เท่านั้น");
    }

    await this.service.resetChapterProgressAndLog(dto.userId, dto.courseId, reason);
    // Without this, a learner who'd already passed the course would keep
    // seeing it as "passed"/100% on their own dashboard/catalog even though
    // they're now locked back to chapter 1 — the reset needs to actually
    // show up on the employee's page, not just internally.
    //
    // extendDueDate only true for a real admin-on-someone-else reset — a
    // learner sent back to chapter 1 by an admin shouldn't be left with
    // their stale (possibly already-past) original deadline; see
    // EnrollmentsService.resetToInProgress's own comment on why this is
    // deliberately NOT extended for a self_service reset.
    await this.enrollments.resetToInProgress(dto.userId, dto.courseId, reason === "manual_admin");
    return { userId: dto.userId, courseId: dto.courseId, reset: true, reason };
  }

  @Post("lessons")
  @Roles("admin")
  createLesson(@Body() dto: CreateLessonDto) {
    return this.service.createLesson(
      dto.chapterId,
      dto.title,
      dto.type,
      dto.durationMinutes,
      dto.completionRule,
      dto.completionThreshold
    );
  }

  @Patch("lessons/:id")
  @Roles("admin")
  updateLesson(@Param("id") lessonId: string, @Body() dto: UpdateLessonDto) {
    return this.service.updateLesson(
      lessonId,
      dto.title,
      dto.type,
      dto.durationMinutes,
      dto.completionRule,
      dto.completionThreshold
    );
  }

  @Post("lessons/:id/move")
  @Roles("admin")
  moveLesson(@Param("id") lessonId: string, @Body() dto: MoveDto) {
    return this.service.moveLesson(lessonId, dto.direction);
  }

  @Get("content-files")
  listContentFiles(@Query("lessonId") lessonId: string, @Req() req: any) {
    // Same "role decides, client never does" rule as listContentFilesForCourse
    // below — a facilitator_only row (Facilitator Guide debrief/model-answer
    // material) must not appear in this list for a non-admin caller.
    const includeFacilitatorOnly = !!req.user?.roles?.includes("admin");
    return this.service.listContentFiles(lessonId, includeFacilitatorOnly);
  }

  // All content files across every chapter/lesson of a course — used by
  // the learner-facing course/lesson pages, which don't otherwise know a
  // course's chapter/lesson ids up front. userId is optional so internal
  // callers with no learner context keep working — but the real Lesson
  // Player always sends it, so the actual learner-facing path is
  // genuinely enrollment-gated now.
  //
  // includeUnpublished is derived from the caller's own role (never from
  // query input) — the Content Review step (Workflow 30) is the one
  // legitimate admin caller that needs to see not-yet-published/
  // need_review rows; every learner-facing caller (course page, Lesson
  // Player) must only ever get published:true content. Bug: this used to
  // return every content_files row unconditionally, so a "need_review"
  // draft video showed up on the learner-facing course page before it had
  // been approved.
  @Get("content-files/by-course")
  async listContentFilesForCourse(@Query("courseId") courseId: string, @Query("userId") userId: string | undefined, @Req() req: any) {
    if (userId) await this.assertProgressReadAccess(req, userId, courseId);
    const isAdmin = !!req.user?.roles?.includes("admin");
    // Facilitator-only rows (ContentFile.visibility) follow the exact same
    // admin-only bypass as includeUnpublished — see this method's own
    // comment in content.service.ts for the full reasoning.
    return this.service.listContentFilesForCourse(courseId, isAdmin, isAdmin);
  }

  @Post("content-files")
  @Roles("admin")
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: "file", maxCount: 1 },
        // Workflow 12 — optional side files alongside a Video upload.
        { name: "thumbnail", maxCount: 1 },
        { name: "subtitle", maxCount: 1 },
      ],
      { limits: { fileSize: 2 * 1024 * 1024 * 1024 } }
    )
  )
  upload(
    @UploadedFiles() files: { file?: Express.Multer.File[]; thumbnail?: Express.Multer.File[]; subtitle?: Express.Multer.File[] },
    @Body() dto: UploadContentFileDto,
    @Req() req: any
  ) {
    const file = files.file?.[0];
    return this.service.upload(
      {
        lessonId: dto.lessonId,
        fileName: file?.originalname ?? "external-link",
        contentType: dto.contentType,
        documentType: dto.documentType,
        language: dto.language ?? "TH",
        title: dto.title,
        description: dto.description,
        characterCount: toNum(dto.characterCount),
        product: dto.product,
        category: dto.category,
        level: dto.level,
        targetAudience: splitCsv(dto.targetAudience),
        tags: splitCsv(dto.tags),
        version: dto.version,
        ownerUserId: dto.ownerUserId,
        reviewerUserId: dto.reviewerUserId,
        contentExpiresAt: dto.contentExpiresAt,
        externalLink: dto.externalLink,
        videoDurationSeconds: toNum(dto.videoDurationSeconds),
        videoResolution: dto.videoResolution,
        requireSequential: toBool(dto.requireSequential),
        isFreePreview: toBool(dto.isFreePreview),
        requireReadAcknowledgment: toBool(dto.requireReadAcknowledgment),
        published: toBool(dto.published),
        visibility: dto.visibility,
        uploadedBy: req.user?.sub,
      },
      file,
      files.thumbnail?.[0],
      files.subtitle?.[0]
    );
  }

  // Workflow 14 (การแก้ไข Version ของไฟล์): upload a new version alongside
  // the current one, pending review — see ContentService.createVersion.
  @Post("content-files/:id/versions")
  @Roles("admin")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 2 * 1024 * 1024 * 1024 } }))
  createVersion(
    @Param("id") id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: CreateVersionDto,
    @Req() req: any
  ) {
    if (!file) throw new BadRequestException("ต้องแนบไฟล์สำหรับเวอร์ชันใหม่");
    return this.service.createVersion(id, file, dto.versionNumber, dto.changeSummary, req.user?.sub);
  }

  @Get("content-files/:id/versions")
  listVersions(@Param("id") id: string) {
    return this.service.listVersions(id);
  }

  @Patch("content-files/versions/:versionId/review")
  @Roles("admin")
  reviewVersion(@Param("versionId") versionId: string, @Body() dto: ReviewVersionDto, @Req() req: any) {
    return this.service.reviewVersion(versionId, dto.reviewStatus, dto.reviewComment, req.user?.sub);
  }

  @Post("content-files/versions/:versionId/promote")
  @Roles("admin")
  promoteVersion(@Param("versionId") versionId: string) {
    return this.service.promoteVersion(versionId);
  }

  @Patch("content-files/:id/status")
  @Roles("admin")
  updateStatus(@Param("id") id: string, @Body() dto: UpdateStatusDto) {
    return this.service.updateStatus(id, dto.status);
  }

  // Workflow 13 ข้อ 11 "Publish เอกสาร"
  @Patch("content-files/:id/publish")
  @Roles("admin")
  setPublished(@Param("id") id: string, @Body() dto: SetPublishedDto) {
    return this.service.setPublished(id, dto.published);
  }

  // Facilitator-only gate (2026-09-25) — lets an admin flip an already-
  // uploaded row's visibility (e.g. correcting a Facilitator Guide that was
  // uploaded before this field existed) without needing raw SQL.
  @Patch("content-files/:id/visibility")
  @Roles("admin")
  setVisibility(@Param("id") id: string, @Body() dto: SetVisibilityDto) {
    return this.service.setVisibility(id, dto.visibility);
  }

  // Workflow 13 ข้อ 8 — ผู้เรียนกดยืนยันว่าอ่านเอกสารนี้แล้ว
  @Post("content-files/:id/acknowledge")
  acknowledge(@Param("id") id: string, @Req() req: any) {
    return this.service.acknowledge(id, req.user.sub);
  }

  @Get("content-files/:id/acknowledge")
  getAcknowledgment(@Param("id") id: string, @Req() req: any) {
    return this.service.getAcknowledgment(id, req.user.sub);
  }

  // Workflow 26 ข้อ "ระบบบันทึกเวลาเปิด" — called once when DocumentViewer
  // mounts.
  @Post("content-files/:id/open")
  async recordDocumentOpen(@Param("id") id: string, @Body() dto: DocumentOpenDto, @Req() req: any) {
    await this.assertLearnerAccess(req, dto.userId, dto.courseId);
    return this.service.recordDocumentOpen(dto.userId, id, dto.lessonId, dto.courseId);
  }

  // Workflow 26 ข้อ "บันทึก Progress การอ่าน" — periodic heartbeat.
  @Post("content-files/:id/read-progress")
  async recordReadProgress(@Param("id") id: string, @Body() dto: DocumentReadProgressDto, @Req() req: any) {
    await this.assertLearnerAccess(req, dto.userId, dto.courseId);
    return this.service.recordReadProgress({
      userId: dto.userId,
      contentFileId: id,
      lessonId: dto.lessonId,
      courseId: dto.courseId,
      deltaSeconds: dto.deltaSeconds,
    });
  }

  @Get("content-files/:id/read-progress")
  async getReadProgress(@Param("id") id: string, @Query("userId") userId: string, @Query("courseId") courseId: string, @Req() req: any) {
    await this.assertProgressReadAccess(req, userId, courseId);
    return this.service.getReadProgress(userId, id);
  }

  @Delete("content-files/:id")
  @Roles("admin")
  async remove(@Param("id") id: string) {
    await this.service.remove(id);
    return { contentFileId: id, deleted: true };
  }

  // Architecture fix (2026-08) — presigned MinIO URL, used by the video
  // player instead of the Node-streamed /download route below. Solves two
  // problems at once: (1) large video files no longer get piped through
  // this single Node process for every concurrent viewer — the browser
  // fetches straight from MinIO once it has this URL; (2) MinIO's own
  // S3-compatible HTTP server handles Range requests (seeking/scrubbing)
  // correctly natively, so a real <video src="..."> here gets proper
  // partial-content behavior for free, unlike the frontend's old
  // fetch-the-whole-thing-into-a-Blob-first approach. Access control still
  // happens here, exactly once, at generation time — the URL that comes
  // back is short-lived and signed (see getPresignedDownloadUrl's comment),
  // not a standing open door to the object.
  //
  // Left DELIBERATELY narrow to video for now — documents/slides/etc. stay
  // on the Node-streamed /download route below (small enough files that
  // the scaling concern doesn't really apply, and it already has working
  // Range support of its own). Not a "this is the only way to fetch a
  // file" replacement.
  @Get("content-files/:id/presigned-url")
  async presignedUrl(@Param("id") id: string, @Req() req: any) {
    // A presigned URL is a bearer credential until it expires. Keep this
    // route narrower than the ordinary authenticated download route: only a
    // ready, published Video may be handed to a learner. Admins retain access
    // to draft/non-video files for content-management verification.
    if (!req.user?.roles?.includes("admin")) {
      const file = await this.service.findOne(id);
      if (file.contentType !== "Video" || !file.published || file.status !== "ready") {
        // Do not reveal whether a guessed id belongs to unpublished content.
        throw new NotFoundException("Published video content not found");
      }
    }
    await this.assertContentAccess(req, id);
    return this.service.getPresignedDownloadUrl(id);
  }

  // HTTP Range support (video seeking/scrubbing) — previously this route
  // ignored the `Range` header entirely and always piped the whole object,
  // so every seek had to wait for the full file to finish streaming first.
  // Always advertises `Accept-Ranges: bytes` (even on a full, non-Range
  // request) so the browser knows up front that seeking is supported. Still
  // used for non-video content types and as the fallback path — see
  // presignedUrl above for the route the video player actually uses now.
  @Get("content-files/:id/download")
  async download(@Param("id") id: string, @Res() res: Response, @Req() req: any) {
    await this.assertContentAccess(req, id);
    const rangeHeader = req.headers["range"] as string | undefined;
    const { file, totalSize, range, unsatisfiable, stream } = await this.service.getDownloadStream(id, rangeHeader);

    res.setHeader("Accept-Ranges", "bytes");

    if (unsatisfiable) {
      // RFC 7233 §4.4 — malformed/out-of-bounds Range (e.g. start beyond
      // EOF): tell the client the real size so it can retry sanely, and
      // send no body.
      res.status(416);
      res.setHeader("Content-Range", `bytes */${totalSize}`);
      res.end();
      return;
    }

    res.setHeader("Content-Type", file.mimeType || "application/octet-stream");
    res.setHeader("Content-Disposition", `inline; filename="${file.fileName}"`);

    if (range) {
      res.status(206);
      res.setHeader("Content-Range", `bytes ${range.start}-${range.end}/${totalSize}`);
      res.setHeader("Content-Length", String(range.end - range.start + 1));
    } else {
      res.status(200);
      res.setHeader("Content-Length", String(totalSize));
    }

    (stream as any).pipe(res);
  }

  // Workflow 12 — thumbnail image / subtitle track for a Video content item.
  @Get("content-files/:id/thumbnail")
  async thumbnail(@Param("id") id: string, @Res() res: Response, @Req() req: any) {
    await this.assertContentAccess(req, id);
    const { file, stream } = await this.service.getThumbnailStream(id);
    res.setHeader("Content-Type", file.thumbnailMimeType || "image/jpeg");
    (stream as any).pipe(res);
  }

  @Get("content-files/:id/subtitle")
  async subtitle(@Param("id") id: string, @Res() res: Response, @Req() req: any) {
    await this.assertContentAccess(req, id);
    const { file, stream } = await this.service.getSubtitleStream(id);
    res.setHeader("Content-Type", "text/vtt");
    res.setHeader("Content-Disposition", `inline; filename="${file.subtitleFileName || "subtitle.vtt"}"`);
    (stream as any).pipe(res);
  }
}
