import { BadRequestException, Injectable, Controller, Get, Post, Patch, Delete, Param, Body, Module, UseGuards, Req, Query, ForbiddenException, NotFoundException, Logger } from "@nestjs/common";
import { sumLessonMinutesByCourse } from "./lesson-minutes";
import { effectivePassScore } from "./effective-pass-score";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { In, Repository } from "typeorm";
import { IsArray, IsDateString, IsIn, IsInt, IsNotEmpty, IsObject, IsOptional, IsString, Max, Min } from "class-validator";
import { MoodleClient } from "../common/moodle/moodle.client";
import { Roles } from "../auth/roles.guard";
import { Permission } from "../permissions/permission.guard";
import { DepartmentModule } from "../department/department.module";
import { DepartmentService } from "../department/department.service";
import { DEPARTMENTS as DEPARTMENT_VALUES } from "../department/departments";
import { KeycloakAdminModule } from "../common/keycloak/keycloak-admin.module";
import { KeycloakAdminClient } from "../common/keycloak/keycloak-admin.client";
import { EnrollmentsModule } from "../enrollments/enrollments.module";
import { EnrollmentsService } from "../enrollments/enrollments.service";
import { CourseMeta, CourseCategory, CourseStatus, CourseVisibility, LearningFormat } from "./course-meta.entity";
import { ASSIGNMENT_TYPES, AssignmentType, LearningAssignment, TARGET_TYPES, TargetType } from "./learning-assignment.entity";
import { PublicationHistory } from "./publication-history.entity";
// Entity-only imports (not ContentModule/QuizModule/SkillMappingModule) —
// Workflow 31 ("Publish หลักสูตร") ขั้นตอน "ตรวจความครบถ้วน" needs read
// access across Chapter/Lesson/ContentFile/Quiz/CourseSkillWeight, but this
// module is already imported by half the app (Practical/Quiz/Team/...) —
// importing any of THEIR modules back here risks exactly the circular
// dependency that broke ProgressModule earlier this session. Same "just
// need the tables, not the whole service" convention used everywhere else.
import { Chapter } from "../content/chapter.entity";
import { Lesson } from "../content/lesson.entity";
import { ContentFile } from "../content/content-file.entity";
import { Quiz } from "../quiz/quiz.entity";
import { PracticalAssessment } from "../practical/practical-assessment.entity";
import { CourseSkillWeight } from "../skill-mapping/course-skill-weight.entity";
import { CompetencySkill } from "../competency/competency-skill.entity";
import { Competency } from "../competency/competency.entity";
import { CourseSourceLink } from "../library/course-source-link.entity";
import { SourceDocument } from "../library/source-document.entity";
import { ContentReview } from "../content-review/content-review.entity";
import { assertSkillSemantic, isKpiSemanticSkill } from "../competency/skill-semantics";
import { hasAdminSelfReviewEvidence, isReviewChecklistComplete } from "../content-review/content-review.policy";
import { ReleaseControlModule } from "../release-control/release-control.module";
import { ReleaseControlService } from "../release-control/release-control.service";
import { FINAL_RELEASE_OWNER_AGENT, ReleaseControlError } from "../release-control/release-control.types";
// Workflow 8 ("การสร้างหลักสูตร") — เดียวกัน entity-only convention: ใช้แค่
// เช็คว่า dto.program/dto.learningTrack มีอยู่จริงในตารางไหม (ดู create()
// ด้านล่าง), ไม่ใช่ import ทั้ง ProgramsModule/LearningTracksModule
import { Program } from "../programs/program.entity";
import { LearningTrack } from "../programs/learning-track.entity";

// ข้อความนำหน้าที่ใช้จำว่ารายวิชาถูกถอน/หยุดเผยแพร่ (ใช้ร่วมกับ isPaused)
const UNPUBLISH_NOTE_PREFIX = "ถอนการเผยแพร่โดย";
const STATUSES: CourseStatus[] = ["draft", "review", "ready", "published", "needs_revision"];
const CATEGORIES: CourseCategory[] = ["Product", "Technical", "Sales", "Support", "Management"];
const FORMATS: LearningFormat[] = ["Video", "Document", "Workshop", "Quiz", "Project"];
const REVIEW_STATUSES = ["pending", "passed", "needs_minor_fix", "needs_fix", "rejected"] as const;
type ReviewStatus = (typeof REVIEW_STATUSES)[number];
const VISIBILITIES: CourseVisibility[] = ["public", "department"];
const ORIGINS = ["internal", "external"] as const;
// Matches this app's 4 real Keycloak realm roles (same taxonomy as
// role-tier.module.ts's TIERS) — "Role" targeting dimension of Workflow 22.
const REALM_ROLES = ["employee", "manager", "executive", "admin"] as const;

export interface PublishReadinessCheck {
  key: string;
  label: string;
  ok: boolean;
  code?: string;
}

class AssignCourseDto {
  // "เลือกกลุ่มเป้าหมาย (User / Department / Position / Role)" (Workflow 22)
  // — was department-only before.
  @IsIn(TARGET_TYPES)
  targetType: TargetType;

  // Meaning depends on targetType: a Department enum value, a
  // UserDepartment.position free-text string, a realm role name, or a
  // single userId — validated against the right source in
  // CoursesService.assignCourse (see resolveTargetUserIds), not here,
  // since the valid-values set is different per targetType.
  @IsString()
  @IsNotEmpty()
  targetValue: string;

  // "เลือกบังคับหรือแนะนำ" (Workflow 22) — this app had no such distinction
  // before; every assignment was implicitly mandatory.
  @IsIn(ASSIGNMENT_TYPES)
  assignmentType: AssignmentType;

  @IsString()
  @IsNotEmpty()
  dueDate: string;

  // "ระบุเหตุผลการมอบหมาย" (Workflow 22) — required, not optional: the whole
  // point of this step is that a manager/admin has to justify why this
  // course is being pushed onto a whole group.
  @IsString()
  @IsNotEmpty()
  reason: string;

  @IsOptional()
  @IsString()
  assignedBy?: string;

  @IsOptional()
  @IsString()
  assignedByDisplayName?: string;
}

// Admin course wizard payload. Moodle stores its native title/summary fields;
// every Netka-specific field below is persisted in CourseMeta by create().
class CreateCourseDto {
  @IsString()
  @IsNotEmpty()
  shortname: string;

  @IsString()
  @IsNotEmpty()
  fullname: string;

  @IsString()
  @IsIn(["101", "201", "301", "401", "501"])
  level: string;

  @IsOptional()
  @IsString()
  summary?: string;

  @IsOptional()
  skillTags?: string[];

  @IsOptional()
  passScore?: number;

  @IsOptional()
  hours?: number;

  @IsOptional()
  @IsString()
  prerequisiteCourseId?: string;

  @IsOptional()
  @IsString()
  titleTh?: string;

  @IsOptional()
  @IsIn(STATUSES)
  status?: CourseStatus;

  @IsOptional()
  @IsIn(CATEGORIES)
  category?: CourseCategory;

  @IsOptional()
  @IsArray()
  targetAudience?: string[];

  @IsOptional()
  @IsIn(["hours", "days"])
  durationUnit?: "hours" | "days";

  @IsOptional()
  @IsArray()
  formats?: LearningFormat[];

  @IsOptional()
  @IsString()
  reviewerUserId?: string;

  @IsOptional()
  @IsString()
  version?: string;

  @IsOptional()
  @IsIn(ORIGINS)
  origin?: "internal" | "external";

  @IsOptional()
  @IsString()
  provider?: string;

  @IsOptional()
  @IsString()
  externalUrl?: string;

  @IsOptional()
  @IsArray()
  topics?: string[];

  // "เลือก Program" (Workflow 10) — ค่านี้เมื่อระบุจะถูกใช้เป็น tag (product
  // code) แทนการ derive จากคำนำหน้า Course Code อัตโนมัติ (ดู productCode ใน
  // create() ด้านล่าง) ให้แอดมินเลือกเองได้ตรงๆ แทนที่จะอนุมานจากรหัสวิชา
  @IsOptional()
  @IsString()
  program?: string;

  @IsOptional()
  @IsString()
  learningTrack?: string;

  @IsOptional()
  @IsString()
  objectives?: string;

  @IsOptional()
  @IsString()
  learningOutcome?: string;
}

class UpdateCourseDetailsDto {
  @IsOptional() @IsString() @IsNotEmpty() fullname?: string;
  @IsOptional() @IsString() summary?: string;
  @IsOptional() @IsString() titleTh?: string;
  @IsOptional() @IsInt() @Min(0) hours?: number;
  @IsOptional() @IsIn(["hours", "days"]) durationUnit?: "hours" | "days";
  @IsOptional() @IsInt() @Min(0) @Max(100) passScore?: number;
  @IsOptional() @IsIn(CATEGORIES) category?: CourseCategory;
  @IsOptional() @IsArray() @IsString({ each: true }) targetAudience?: string[];
  @IsOptional() @IsArray() @IsIn(FORMATS, { each: true }) formats?: LearningFormat[];
  @IsOptional() @IsString() objectives?: string;
  @IsOptional() @IsString() learningOutcome?: string;
  @IsOptional() @IsDateString() startDate?: string;
  @IsOptional() @IsDateString() endDate?: string;
}

class UpdateSkillTagsDto {
  @IsArray()
  @IsString({ each: true })
  skillTags: string[];
}

class UnpublishCourseDto {
  @IsOptional()
  @IsString()
  reason?: string;
}

class UpdateStatusDto {
  @IsIn(STATUSES)
  status: CourseStatus;
}

// Workflow 9 ("Program, Level และ Track") ขั้นตอน "นำรายวิชาเข้าแต่ละ Level" +
// "กำหนดลำดับการเรียน" — เดิม level/learningTrack/prerequisiteCourseId ตั้ง
// ได้แค่ตอนสร้างรายวิชาครั้งเดียวเท่านั้น ไม่มีทางแก้ทีหลังเลย ทำให้หน้า
// Program curriculum เป็นได้แค่ read-only จริงๆ — DTO นี้เปิดให้แก้ไขทั้ง 3
// ค่าได้ (ทุกช่อง optional, ส่งเฉพาะที่จะเปลี่ยน; ส่ง "" ล้างค่า learningTrack/
// prerequisiteCourseId ได้)
class UpdateCurriculumPlacementDto {
  @IsOptional()
  @IsIn(["101", "201", "301", "401", "501"])
  level?: "101" | "201" | "301" | "401" | "501";

  @IsOptional()
  @IsString()
  learningTrack?: string;

  @IsOptional()
  @IsString()
  prerequisiteCourseId?: string;
}

// Publish Course step ("เผยแพร่รายวิชา") — catalog visibility targeting.
class UpdateVisibilityDto {
  @IsIn(VISIBILITIES)
  visibility: CourseVisibility;

  @IsOptional()
  @IsArray()
  visibleDepartments?: string[];
}

// Workflow 27 ("Course Progress") ขั้นตอน "คำนวณตาม Weight ของ Course" —
// สัดส่วนน้ำหนัก 4 องค์ประกอบของ Overall Progress ถ่วงน้ำหนัก ผลรวมต้อง
// เท่ากับ 100 เสมอ (validate ใน CoursesService.updateProgressWeights).
class UpdateProgressWeightsDto {
  @IsInt() @Min(0) progressWeightLesson: number;
  @IsInt() @Min(0) progressWeightAssessment: number;
  @IsInt() @Min(0) progressWeightLab: number;
  @IsInt() @Min(0) progressWeightManager: number;
}

// Content Review step ("ตรวจสอบเนื้อหา") — admin self-review, saved
// incrementally (checklist ticks, comment, and final status can each be
// submitted independently as the admin works through the page).
class SaveReviewDto {
  @IsOptional()
  @IsObject()
  checklist?: Record<string, boolean>;

  @IsOptional()
  @IsString()
  comment?: string;

  @IsOptional()
  @IsIn(REVIEW_STATUSES)
  status?: ReviewStatus;
}

// Maps Moodle's raw course object onto the Course shape the frontend
// expects (frontend/lib/api.ts), merging in the Netka Academy taxonomy
// (level/hours/tag/passScore/prerequisite) from CourseMeta — Moodle has no
// native concept of these. Falls back to sensible defaults for courses
// created before CourseMeta existed, or created directly in Moodle outside
// this API. `allCourses` (already fetched by the caller) resolves the
// prerequisite's own code/title without an extra Moodle round trip.
//
// Moodle's Web Service always returns course fullname/summary HTML-escaped
// (e.g. "PDPA &amp; Data Privacy") even for plain-text fields — every
// consumer of Course.title (catalog, course detail, certificate PDF) would
// otherwise print the literal "&amp;" instead of "&". Decoded once here so
// nothing downstream has to know Moodle does this.
function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'");
}

function formatBangkokDate(unixSeconds: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(unixSeconds * 1000));
}

function bangkokDateToUnix(value: string, endOfDay = false): number {
  const time = endOfDay ? "23:59:59" : "00:00:00";
  const parsed = Date.parse(`${value.slice(0, 10)}T${time}+07:00`);
  if (!Number.isFinite(parsed)) throw new BadRequestException("รูปแบบวันที่ไม่ถูกต้อง");
  return Math.floor(parsed / 1000);
}

function mapMoodleCourse(raw: any, meta: CourseMeta | undefined, allCourses: any[]) {
  const prerequisite = meta?.prerequisiteCourseId
    ? allCourses.find((c) => String(c.id) === meta.prerequisiteCourseId)
    : undefined;
  return {
    courseId: String(raw.id),
    code: raw.shortname,
    title: decodeHtmlEntities(raw.fullname),
    // คำอธิบายรายวิชา — Moodle's own summary field (set at creation via
    // CreateCourseDto.summary), decoded the same way fullname is since
    // Moodle HTML-escapes this too.
    description: raw.summary ? decodeHtmlEntities(raw.summary) : undefined,
    startDate: raw.startdate ? formatBangkokDate(raw.startdate) : undefined,
    endDate: raw.enddate ? formatBangkokDate(raw.enddate) : undefined,
    titleTh: meta?.titleTh,
    level: meta?.level ?? ("101" as const),
    hours: meta?.hours ?? 0,
    tag: meta?.tag || raw.shortname.replace(/[0-9-]+$/, "") || raw.shortname,
    passScore: meta?.passScore ?? 70,
    prerequisiteCourseId: meta?.prerequisiteCourseId,
    prerequisiteCourseCode: prerequisite?.shortname,
    prerequisiteCourseTitle: prerequisite ? decodeHtmlEntities(prerequisite.fullname) : undefined,
    status: meta?.status ?? ("draft" as const),
    category: meta?.category,
    targetAudience: meta?.targetAudience,
    durationUnit: meta?.durationUnit ?? ("hours" as const),
    formats: meta?.formats,
    ownerUserId: meta?.ownerUserId,
    reviewerUserId: meta?.reviewerUserId,
    version: meta?.version ?? "v1.0",
    skillTags: meta?.skillTags,
    createdAt: meta?.createdAt,
    updatedAt: meta?.updatedAt,
    reviewChecklist: meta?.reviewChecklist,
    reviewComment: meta?.reviewComment,
    reviewStatus: meta?.reviewStatus ?? ("pending" as const),
    reviewedBy: meta?.reviewedBy,
    reviewedAt: meta?.reviewedAt,
    progressWeightLesson: meta?.progressWeightLesson ?? 30,
    progressWeightAssessment: meta?.progressWeightAssessment ?? 30,
    progressWeightLab: meta?.progressWeightLab ?? 30,
    progressWeightManager: meta?.progressWeightManager ?? 10,
    visibility: meta?.visibility ?? ("public" as const),
    visibleDepartments: meta?.visibleDepartments,
    origin: meta?.origin ?? ("internal" as const),
    provider: meta?.provider,
    externalUrl: meta?.externalUrl,
    topics: meta?.topics,
    learningTrack: meta?.learningTrack,
    objectives: meta?.objectives,
    learningOutcome: meta?.learningOutcome,
  };
}

@Injectable()
export class CoursesService {
  constructor(
    private moodle: MoodleClient,
    @InjectRepository(CourseMeta) private courseMetaRepo: Repository<CourseMeta>,
    @InjectRepository(LearningAssignment) private assignmentRepo: Repository<LearningAssignment>,
    @InjectRepository(PublicationHistory) private publicationRepo: Repository<PublicationHistory>,
    @InjectRepository(Chapter) private chapterRepo: Repository<Chapter>,
    @InjectRepository(Lesson) private lessonRepo: Repository<Lesson>,
    @InjectRepository(ContentFile) private contentFileRepo: Repository<ContentFile>,
    @InjectRepository(Quiz) private quizRepo: Repository<Quiz>,
    @InjectRepository(PracticalAssessment) private practicalAssessmentRepo: Repository<PracticalAssessment>,
    @InjectRepository(CourseSkillWeight) private skillWeightRepo: Repository<CourseSkillWeight>,
    @InjectRepository(CompetencySkill) private competencySkillRepo: Repository<CompetencySkill>,
    @InjectRepository(Competency) private competencyRepo: Repository<Competency>,
    @InjectRepository(CourseSourceLink) private courseSourceLinkRepo: Repository<CourseSourceLink>,
    @InjectRepository(SourceDocument) private sourceDocumentRepo: Repository<SourceDocument>,
    @InjectRepository(ContentReview) private contentReviewRepo: Repository<ContentReview>,
    @InjectRepository(Program) private programRepo: Repository<Program>,
    @InjectRepository(LearningTrack) private learningTrackRepo: Repository<LearningTrack>,
    private departments: DepartmentService,
    private enrollments: EnrollmentsService,
    private keycloakAdmin: KeycloakAdminClient,
    private releaseControl: ReleaseControlService
  ) {}

  // Resolves Workflow 22's 4 target-audience dimensions to real userIds —
  // each dimension validated against its own real source (Department enum,
  // UserDepartment.position free-text, Keycloak realm roles, or a single
  // real Keycloak user), throwing a real error instead of silently matching
  // zero people the way the old free-text departmentId field used to.
  private async resolveTargetUserIds(targetType: TargetType, targetValue: string): Promise<string[]> {
    switch (targetType) {
      case "department":
        if (!(DEPARTMENT_VALUES as readonly string[]).includes(targetValue)) {
          throw new BadRequestException(`ไม่พบแผนก "${targetValue}" — ต้องเป็นหนึ่งใน: ${DEPARTMENT_VALUES.join(", ")}`);
        }
        return this.departments.listUsersInDepartment(targetValue as any);
      case "position":
        return this.departments.listUsersByPosition(targetValue);
      case "role":
        if (!(REALM_ROLES as readonly string[]).includes(targetValue)) {
          throw new BadRequestException(`ไม่พบ role "${targetValue}" — ต้องเป็นหนึ่งใน: ${REALM_ROLES.join(", ")}`);
        }
        const users = await this.keycloakAdmin.listUsersWithRole(targetValue);
        return users.map((u) => u.id);
      case "user": {
        const user = await this.keycloakAdmin.getUser(targetValue);
        if (!user) throw new BadRequestException(`ไม่พบผู้ใช้นี้ใน Keycloak (userId: ${targetValue})`);
        return [targetValue];
      }
    }
  }

  // Course catalog is Moodle's own course list — Section 0 (Admin) publishes
  // courses directly into Moodle, so we read it straight from there. Only
  // "published" courses are learner-facing — draft/review/ready/
  // needs_revision stay invisible here even though the Moodle course
  // itself already exists (see listAll for the admin-facing equivalent
  // that returns every status). Courses restricted to specific departments
  // (Publish Course step's "การมองเห็น" setting) are further filtered out
  // for anyone not in one of those departments — no department on file means
  // no access to a department-restricted course, same "no fabricated
  // enforcement without real data" rule as mandatory-course auto-enrollment.
  async list(userId?: string, isAdmin = false) {
    const all = await this.mapAll();
    const published = all.filter((c) => c.status === "published");
    if (isAdmin) {
      // Admin bypass for both lock mechanisms, own-access only —
      // CoursesController.list() only passes isAdmin=true here when there's
      // no ?userId= impersonation target (isAdmin && !requestedUserId), so
      // this never fires while an admin is previewing "as" an employee.
      // Skips the department-visibility filter entirely and reports every
      // published course as unlocked, same response shape as the non-admin
      // branches below so the frontend needs no admin-specific case.
      return published.map((course) => ({
        ...course,
        prerequisites: course.prerequisiteCourseId
          ? [{ courseId: course.prerequisiteCourseId, code: course.prerequisiteCourseCode, title: course.prerequisiteCourseTitle, satisfied: true }]
          : [],
        locked: false,
        lockReason: undefined,
      }));
    }
    const userDept = userId ? await this.departments.getUserDepartment(userId) : null;
    // Same admin-assignment bypass as getVisibleCourse above — a real
    // enrollment record outranks the department-visibility catalog filter,
    // otherwise an admin-assigned employee never even sees the course to
    // click into.
    const visibleFlags = await Promise.all(
      published.map((c) => {
        if (c.visibility !== "department") return Promise.resolve(true);
        if (userDept && c.visibleDepartments?.includes(userDept.department)) return Promise.resolve(true);
        return userId ? this.enrollments.isEnrolled(userId, c.courseId) : Promise.resolve(false);
      })
    );
    const visible = published.filter((_, i) => visibleFlags[i]);
    if (!userId) {
      return visible.map((course) => ({ ...course, prerequisites: course.prerequisiteCourseId ? [{ courseId: course.prerequisiteCourseId, code: course.prerequisiteCourseCode, title: course.prerequisiteCourseTitle, satisfied: false }] : [], locked: !!course.prerequisiteCourseId, lockReason: course.prerequisiteCourseId ? "ต้องเข้าสู่ระบบเพื่อยืนยัน prerequisite" : undefined }));
    }
    // One query for every prerequisite this learner has passed, instead of a
    // checkPrerequisite() round trip per course.
    const passed = await this.enrollments.passedCourseIds(userId);
    return Promise.all(visible.map(async (course) => {
      const gate = !course.prerequisiteCourseId || passed.has(String(course.prerequisiteCourseId))
        ? { satisfied: true as const, message: undefined }
        : await this.enrollments.checkPrerequisite(userId, course.courseId);
      return {
        ...course,
        prerequisites: course.prerequisiteCourseId ? [{ courseId: course.prerequisiteCourseId, code: course.prerequisiteCourseCode, title: course.prerequisiteCourseTitle, satisfied: gate.satisfied }] : [],
        locked: !gate.satisfied,
        lockReason: gate.satisfied ? undefined : gate.message,
      };
    }));
  }

  // Admin dashboard/course list (Section 1 of the plan) — every status,
  // so drafts and courses needing revision are visible to manage even
  // though they're hidden from the real catalog above.
  async listAll() {
    return this.mapAll();
  }

  // Concurrent callers share one in-flight build (no TTL, so nothing is ever
  // served stale): 90 learners opening the catalog together cost one Moodle
  // call + one set of table reads instead of 90.
  private mapAllInFlight: ReturnType<CoursesService["buildAll"]> | null = null;

  private mapAll() {
    if (!this.mapAllInFlight) {
      this.mapAllInFlight = this.buildAll().finally(() => {
        this.mapAllInFlight = null;
      });
    }
    return this.mapAllInFlight;
  }

  async buildAll() {
    const courses = await this.moodle.getCourses();
    // Site front page (id=1, Moodle's own "course" for the homepage) isn't
    // a real course — filter it out of the catalog.
    const real = courses.filter((c: any) => c.id !== 1);
    const metas = await this.courseMetaRepo.find();
    const metaById = new Map(metas.map((m: CourseMeta) => [m.courseId, m]));
    const minutes = await this.lessonMinutesByCourse();
    const quizzesByCourse = await this.quizzesByCourse();
    // latest publication event per course -> "หยุดเผยแพร่" flag for the admin list
    const latestEvent = new Map<string, PublicationHistory>();
    for (const row of await this.publicationRepo.find({ order: { publishedAt: "DESC" } })) {
      if (!latestEvent.has(row.courseId)) latestEvent.set(row.courseId, row);
    }
    return real.map((c: any) => {
      const mapped = mapMoodleCourse(c, metaById.get(String(c.id)), real);
      return {
        ...mapped,
        paused: CoursesService.isPaused(metaById.get(String(c.id)), latestEvent.get(String(c.id))),
        passScore: effectivePassScore(metaById.get(String(c.id))?.passScore, quizzesByCourse.get(String(c.id)) ?? []),
        lessonMinutes: minutes.get(String(c.id)) ?? 0,
      };
    });
  }

  // Exams per course (pass mark + publish state), see effective-pass-score.ts.
  private async quizzesByCourse() {
    const quizzes = await this.quizRepo.find({ select: { courseId: true, passScore: true, status: true } });
    const byCourse = new Map<string, { passScore: number; status?: string }[]>();
    for (const q of quizzes) (byCourse.get(q.courseId) ?? byCourse.set(q.courseId, []).get(q.courseId)!).push(q);
    return byCourse;
  }

  // Sum of every lesson's durationMinutes, per course (see lesson-minutes.ts).
  private async lessonMinutesByCourse() {
    const [chapters, lessons] = await Promise.all([this.chapterRepo.find(), this.lessonRepo.find()]);
    return sumLessonMinutesByCourse(chapters, lessons);
  }

  async assertCourseMutable(courseId: string): Promise<CourseMeta> {
    const meta = await this.courseMetaRepo.findOneBy({ courseId });
    if (!meta) throw new BadRequestException(`Course metadata not found for course ${courseId}`);
    if (meta.status === "published") {
      throw new BadRequestException("Published course versions are immutable; create an isolated draft version before editing");
    }
    return meta;
  }

  // Workflow 9 ("Program, Level และ Track") ขั้นตอน "นำรายวิชาเข้าแต่ละ
  // Level" + "กำหนดลำดับการเรียน" — ปิดช่องว่างที่ level/learningTrack/
  // prerequisiteCourseId ตั้งได้แค่ตอนสร้างรายวิชาครั้งเดียวเท่านั้น ทำให้
  // แก้ไขผังหลักสูตรทีหลังไม่ได้เลย เช็คแบบเดียวกับ CoursesService.create():
  // learningTrack ต้องตรงกับ LearningTrack.name จริง, prerequisiteCourseId
  // ต้องเป็นรายวิชาที่มีอยู่จริง (กันพิมพ์ผิดเงียบๆ เหมือนที่อื่นในระบบนี้).
  // ส่ง "" ล้างค่า learningTrack/prerequisiteCourseId ได้ (undefined = ไม่แตะ)
  async updateCurriculumPlacement(courseId: string, dto: UpdateCurriculumPlacementDto) {
    await this.assertCourseMutable(courseId);
    const patch: Partial<CourseMeta> = {};
    if (dto.level !== undefined) patch.level = dto.level;
    if (dto.learningTrack !== undefined) {
      if (dto.learningTrack.trim()) {
        const track = await this.learningTrackRepo.findOneBy({ name: dto.learningTrack.trim() });
        if (!track) throw new BadRequestException(`ไม่พบ Learning Track "${dto.learningTrack}" — กรุณาเลือกจากรายการ Learning Track ที่มีอยู่จริง`);
        patch.learningTrack = dto.learningTrack.trim();
      } else {
        patch.learningTrack = null as any;
      }
    }
    if (dto.prerequisiteCourseId !== undefined) {
      if (dto.prerequisiteCourseId.trim()) {
        try {
          await this.get(dto.prerequisiteCourseId.trim());
        } catch {
          throw new BadRequestException(`ไม่พบรายวิชา prerequisite "${dto.prerequisiteCourseId}"`);
        }
        patch.prerequisiteCourseId = dto.prerequisiteCourseId.trim();
      } else {
        patch.prerequisiteCourseId = null as any;
      }
    }
    await this.courseMetaRepo.update({ courseId }, patch);
    return this.get(courseId);
  }

  async updateDetails(courseId: string, dto: UpdateCourseDetailsDto) {
    const meta = await this.courseMetaRepo.findOneBy({ courseId });
    if (!meta) throw new BadRequestException(`Course metadata not found for course ${courseId}`);

    const detailsRequested = [
      dto.fullname, dto.summary, dto.titleTh, dto.hours, dto.durationUnit,
      dto.passScore, dto.category, dto.targetAudience, dto.formats,
      dto.objectives, dto.learningOutcome,
    ].some((value) => value !== undefined);
    if (meta.status === "published" && detailsRequested) {
      throw new BadRequestException("Published course details are immutable; create an isolated draft version before editing");
    }

    const startdate = dto.startDate ? bangkokDateToUnix(dto.startDate) : undefined;
    const enddate = dto.endDate ? bangkokDateToUnix(dto.endDate, true) : undefined;
    if (startdate !== undefined && enddate !== undefined && enddate < startdate) {
      throw new BadRequestException("วันสิ้นสุดรายวิชาต้องไม่ก่อนวันเริ่มรายวิชา");
    }

    if (dto.fullname !== undefined || dto.summary !== undefined || startdate !== undefined || enddate !== undefined) {
      await this.moodle.updateCourse(courseId, {
        fullname: dto.fullname?.trim(), summary: dto.summary, startdate, enddate,
      });
    }

    if (dto.titleTh !== undefined) meta.titleTh = dto.titleTh.trim() || undefined;
    if (dto.hours !== undefined) meta.hours = dto.hours;
    if (dto.durationUnit !== undefined) meta.durationUnit = dto.durationUnit;
    if (dto.passScore !== undefined) meta.passScore = dto.passScore;
    if (dto.category !== undefined) meta.category = dto.category;
    if (dto.targetAudience !== undefined) meta.targetAudience = dto.targetAudience;
    if (dto.formats !== undefined) meta.formats = dto.formats;
    if (dto.objectives !== undefined) meta.objectives = dto.objectives;
    if (dto.learningOutcome !== undefined) meta.learningOutcome = dto.learningOutcome;
    await this.courseMetaRepo.save(meta);
    return this.get(courseId);
  }

  async updateSkillTags(courseId: string, skillTags: string[]) {
    await this.assertCourseMutable(courseId);
    const normalizedTags = [...new Set(skillTags.map((tag) => tag.trim()).filter(Boolean))];
    normalizedTags.forEach(assertSkillSemantic);
    const meta = await this.courseMetaRepo.findOneBy({ courseId });
    if (!meta) throw new BadRequestException(`Course metadata not found for course ${courseId}`);
    meta.skillTags = normalizedTags;
    await this.courseMetaRepo.save(meta);
    return { courseId, skillTags: meta.skillTags };
  }

  async updateStatus(courseId: string, status: CourseStatus) {
    // Workflow 31 ("Publish หลักสูตร") — เผยแพร่ต้องผ่านเช็คลิสต์ความครบถ้วน
    // จริง (checkPublishReadiness) และบันทึก Publication History เสมอ ก่อน
    // หน้านี้ทุกที่ที่ set status="published" (ปุ่ม publish ใน wizard, dropdown
    // ในหน้า admin/courses) ทำได้ตรงๆ ผ่าน endpoint นี้ ข้ามเช็คลิสต์ไปเลย —
    // ปิดช่องโหว่นั้นด้วยการบังคับให้ไปทาง POST /courses/:id/publish แทน
    if (status === "ready") {
      throw new BadRequestException("Ready status may only be set by an approved assigned content review");
    }
    if (status === "published") {
      throw new BadRequestException('เผยแพร่รายวิชาต้องผ่าน POST /courses/:id/publish (ผ่านเช็คลิสต์ความครบถ้วนก่อน) ไม่ใช่ตั้งสถานะตรงๆ');
    }
    await this.assertCourseMutable(courseId);
    await this.courseMetaRepo.update({ courseId }, { status });
    return { courseId, status };
  }

  // หยุดเผยแพร่ / เผยแพร่คืน (pause / resume) — วิชาที่ published แก้ตรงๆ ไม่ได้
  // (assertCourseMutable) จึงมีสองปุ่มนี้เท่านั้นที่เปลี่ยนสถานะได้:
  //  - unpublish(): published -> ready (ซ่อนจากแคตตาล็อก) และบันทึกเหตุการณ์ลง
  //    publication_history ด้วย previousStatus="published"
  //  - resume(): กดเผยแพร่คืนทีเดียว ไม่ต้องตรวจเนื้อหาใหม่ (ตั้งใจ — ผู้ใช้สั่ง)
  // "หยุดอยู่" = ไม่ได้ published และแถวประวัติล่าสุดคือเหตุการณ์หยุด (หรือเป็น
  // needs_revision จากการถอนรุ่นก่อนที่มีข้อความ UNPUBLISH_NOTE_PREFIX) ไม่เพิ่ม
  // enum/ตารางใหม่ จึงไม่ต้องมี migration. ไม่แตะ enrollment/ใบประกาศที่ออกไปแล้ว
  static isPaused(meta: Pick<CourseMeta, "status" | "reviewComment"> | undefined, latest?: { previousStatus?: string }): boolean {
    if (!meta || meta.status === "published" || meta.status === "draft" || meta.status === "review") return false;
    if (latest?.previousStatus === "published") return true;
    return meta.status === "needs_revision" && !!meta.reviewComment?.startsWith(UNPUBLISH_NOTE_PREFIX);
  }

  async unpublish(courseId: string, reason?: string, by?: string, byDisplayName?: string) {
    const cleanReason = (reason ?? "").trim();
    return this.courseMetaRepo.manager.transaction(async (manager) => {
      const metaRepo = manager.getRepository(CourseMeta);
      const historyRepo = manager.getRepository(PublicationHistory);
      const meta = await metaRepo.findOne({ where: { courseId }, lock: { mode: "pessimistic_write" } });
      if (!meta || meta.status !== "published") {
        throw new BadRequestException("รายวิชานี้ไม่ได้อยู่ในสถานะเผยแพร่แล้ว จึงหยุดเผยแพร่ไม่ได้");
      }
      await metaRepo.update(
        { courseId, status: "published" },
        {
          status: "ready",
          reviewComment: cleanReason ? `${UNPUBLISH_NOTE_PREFIX} ${byDisplayName || by || "admin"}: ${cleanReason}` : (null as any),
        },
      );
      await historyRepo.save(historyRepo.create({
        courseId, version: meta.version, publishedBy: by, publishedByDisplayName: byDisplayName, previousStatus: "published",
      }));
      new Logger(CoursesService.name).warn(`course ${courseId} paused by ${by ?? "unknown"}${cleanReason ? `: ${cleanReason}` : ""}`);
      return { courseId, status: "ready" as CourseStatus, paused: true };
    });
  }

  async resume(courseId: string, by?: string, byDisplayName?: string) {
    return this.courseMetaRepo.manager.transaction(async (manager) => {
      const metaRepo = manager.getRepository(CourseMeta);
      const historyRepo = manager.getRepository(PublicationHistory);
      const meta = await metaRepo.findOne({ where: { courseId }, lock: { mode: "pessimistic_write" } });
      if (!meta) throw new BadRequestException("Course metadata not found");
      const [latest] = await historyRepo.find({ where: { courseId }, order: { publishedAt: "DESC" }, take: 1 });
      if (!CoursesService.isPaused(meta, latest)) {
        throw new BadRequestException("รายวิชานี้ไม่ได้อยู่ในสถานะหยุดเผยแพร่ จึงเผยแพร่คืนด้วยปุ่มนี้ไม่ได้ (ใช้ขั้นตอนตรวจและเผยแพร่ตามปกติ)");
      }
      const note = meta.reviewComment?.startsWith(UNPUBLISH_NOTE_PREFIX);
      await metaRepo.update({ courseId }, { status: "published", ...(note ? { reviewComment: null as any } : {}) });
      await historyRepo.save(historyRepo.create({
        courseId, version: meta.version, publishedBy: by, publishedByDisplayName: byDisplayName, previousStatus: "paused",
      }));
      return { courseId, status: "published" as CourseStatus, paused: false };
    });
  }

  async applyContentReviewOutcome(courseId: string, approved: boolean) {
    const result = await this.courseMetaRepo.update(
      { courseId, status: "review" },
      { status: approved ? "ready" : "needs_revision" },
    );
    if (!result.affected) {
      throw new BadRequestException("Course is not in review state; review outcome cannot change readiness");
    }
    return { courseId, status: approved ? ("ready" as const) : ("needs_revision" as const) };
  }

  // Workflow 31 ขั้นตอน "ตรวจความครบถ้วน" — ตรวจ Module/Lesson, ไฟล์วิดีโอ/
  // เอกสาร, Assessment, Skill Mapping จริงจากตารางจริง (ไม่ใช่ self-tick แบบ
  // เดิมที่กด Publish ได้แม้เช็คลิสต์ยังไม่ครบ)
  async checkPublishReadiness(courseId: string): Promise<{ ready: boolean; checks: PublishReadinessCheck[] }> {
    const [meta, chapters, quiz, practicals, skillWeights, taxonomySkills, competencies, sourceLinks, latestReviews, priorPublicationCount] = await Promise.all([
      this.courseMetaRepo.findOneBy({ courseId }),
      this.chapterRepo.find({ where: { courseId } }),
      this.quizRepo.findOneBy({ courseId }),
      this.practicalAssessmentRepo.find({ where: { courseId } }),
      this.skillWeightRepo.find({ where: { courseId } }),
      this.competencySkillRepo.find(),
      this.competencyRepo.find(),
      this.courseSourceLinkRepo.find({ where: { courseId } }),
      this.contentReviewRepo.find({ where: { courseId }, order: { roundNumber: "DESC" }, take: 1 }),
      this.publicationRepo.count({ where: { courseId } }),
    ]);
    const lessons = chapters.length
      ? await this.lessonRepo.find({ where: { chapterId: In(chapters.map((chapter) => chapter.chapterId)) } })
      : [];
    const contentFiles = lessons.length
      ? await this.contentFileRepo.find({ where: { lessonId: In(lessons.map((lesson) => lesson.lessonId)) } })
      : [];
    const sourceDocuments = sourceLinks.length
      ? await this.sourceDocumentRepo.find({ where: { sourceDocumentId: In(sourceLinks.map((link) => link.sourceDocumentId)) } })
      : [];

    const today = new Date().toISOString().slice(0, 10);
    const validFilesByLesson = new Map<string, number>();
    for (const file of contentFiles) {
      if (file.published && file.status === "ready" && (!file.contentExpiresAt || file.contentExpiresAt >= today)) {
        validFilesByLesson.set(file.lessonId, (validFilesByLesson.get(file.lessonId) ?? 0) + 1);
      }
    }
    const everyChapterHasLesson = chapters.length > 0 && chapters.every((chapter) =>
      lessons.some((lesson) => lesson.chapterId === chapter.chapterId),
    );
    const everyLessonHasValidContent = lessons.length > 0 && lessons.every((lesson) =>
      (validFilesByLesson.get(lesson.lessonId) ?? 0) > 0,
    );

    const activeCompetencyIds = new Set(competencies.filter((competency) => competency.status === "active").map((competency) => competency.competencyId));
    const taxonomyNames = new Set(taxonomySkills
      .filter((skill) => activeCompetencyIds.has(skill.competencyId) && !isKpiSemanticSkill(skill.name)).map((skill) => skill.name));
    const validSkillMapping = skillWeights.length > 0 && skillWeights.every((weight) =>
      taxonomyNames.has(weight.skillName) && Number.isInteger(weight.weight) && weight.weight > 0 && weight.weight <= 100,
    );
    const validQuestion = (question: Quiz["questions"][number]) =>
      !!question.questionText?.trim() &&
      Array.isArray(question.choices) &&
      question.choices.length >= 2 &&
      question.choices.every((choice) => !!choice?.trim()) &&
      Number.isInteger(question.correctIndex) &&
      question.correctIndex >= 0 &&
      question.correctIndex < question.choices.length &&
      (question.status === undefined || question.status === "ready") &&
      (question.points === undefined || question.points > 0) &&
      (question.weight === undefined || question.weight > 0) &&
      (!question.skill || taxonomyNames.has(question.skill));
    const validQuiz = !!quiz &&
      quiz.status === "published" &&
      quiz.passScore > 0 && quiz.passScore <= 100 &&
      Array.isArray(quiz.questions) && quiz.questions.length > 0 &&
      quiz.questions.every(validQuestion);
    const requiredPracticals = practicals.filter((item) => item.isRequired);
    const validPractical = (item: PracticalAssessment) => {
      const rubricValid = !item.rubric?.length || (
        item.rubric.every((row) => !!row.criterion?.trim() && row.maxPoints > 0) &&
        item.rubric.reduce((sum, row) => sum + row.maxPoints, 0) === item.maxScore
      );
      return !!item.title?.trim() && !!item.instructions?.trim() && !!item.deliverables?.trim() &&
        !!item.passCriteria?.trim() && !!item.expectedResult?.trim() && item.maxScore > 0 && rubricValid &&
        (!item.skillTags?.length || item.skillTags.every((skill) => taxonomyNames.has(skill)));
    };
    const validPublishedPracticals = requiredPracticals.length > 0 && requiredPracticals.every((item) => item.isPublished && validPractical(item));
    const validAssessment = (!!quiz || requiredPracticals.length > 0) && (!quiz || validQuiz) &&
      (requiredPracticals.length === 0 || validPublishedPracticals);
    const assessmentApplicable = !!quiz || practicals.length > 0;

    const documentById = new Map(sourceDocuments.map((document) => [document.sourceDocumentId, document]));
    const validSourceLinks = sourceLinks.length > 0 && sourceLinks.every((link) => {
      const document = documentById.get(link.sourceDocumentId);
      if (!document || document.status === "archived" || !document.isLatestVersion || document.containsSensitiveData) return false;
      return document.status === "uploaded" ? !!document.storageKey?.trim() : !!document.sourcePath?.trim();
    });

    const latestReview = latestReviews[0];
    const validReview = !!latestReview && latestReview.status === "passed" &&
      !!latestReview.reviewerId && latestReview.reviewedBy === latestReview.reviewerId &&
      ((latestReview.submittedBy !== latestReview.reviewerId && latestReview.reviewerId !== meta?.ownerUserId) ||
        hasAdminSelfReviewEvidence(latestReview)) &&
      isReviewChecklistComplete(latestReview.checklist);
    const releaseVersion = meta && priorPublicationCount > 0 ? this.bumpMinorVersion(meta.version) : meta?.version;
    const releaseCheck = meta && releaseVersion
      ? await this.checkReleaseDependencies(courseId, releaseVersion, assessmentApplicable)
      : { key: "release_dependencies", label: "Required course release evidence is unavailable", ok: false, code: "MISSING_DEPENDENCY" };

    const checks: PublishReadinessCheck[] = [
      { key: "objectives", label: "Course objectives and learning outcomes are complete", ok: !!meta?.objectives?.trim() && !!meta?.learningOutcome?.trim() },
      { key: "reviewed", label: "Assigned Admin reviewer approved a complete checklist", ok: meta?.status === "ready" && validReview },
      { key: "modules_lessons", label: "Every module contains at least one lesson", ok: everyChapterHasLesson },
      { key: "content_files", label: "Every lesson has published, ready, unexpired content", ok: everyLessonHasValidContent },
      { key: "source_links", label: "Course source links resolve to current, safe source records", ok: validSourceLinks },
      { key: "assessment", label: "Published assessment and every required practical are structurally valid", ok: validAssessment },
      { key: "skill_mapping", label: "Skill mappings resolve to the active taxonomy and have valid weights", ok: validSkillMapping },
      releaseCheck,
    ];
    return { ready: checks.every((check) => check.ok), checks };
  }

  private async checkReleaseDependencies(courseId: string, version: string, assessmentApplicable: boolean): Promise<PublishReadinessCheck> {
    const failed = (code: string): PublishReadinessCheck => ({
      key: "release_dependencies",
      label: "Required course release evidence is unavailable or incomplete",
      ok: false,
      code,
    });
    try {
      const record = await this.releaseControl.getCurrent(courseId, version);
      if (record.candidateType !== "COURSE" || record.candidateVersion !== version) return failed("VERSION_MISMATCH");
      if (record.assessmentApplicable !== assessmentApplicable) return failed("MISSING_DEPENDENCY");
      if (!record.artifactReferences.length || record.artifactReferences.some((artifact) =>
        !artifact.artifactId?.trim() || !artifact.artifactType?.trim() || !artifact.version?.trim() || !artifact.checksum?.trim(),
      )) return failed("MISSING_DEPENDENCY");

      const expectedGates = assessmentApplicable ? ["AG07", "AG17", "AG18", "AG26"] : ["AG07", "AG18", "AG26"];
      if (!expectedGates.every((gate) => record.requiredGates.includes(gate as any))) return failed("MISSING_DEPENDENCY");
      const latestByGate = new Map<string, (typeof record.gateEvidence)[number]>();
      record.gateEvidence.forEach((evidence) => latestByGate.set(evidence.gateAgent, evidence));
      if (expectedGates.some((gate) => {
        const evidence = latestByGate.get(gate);
        return evidence?.status !== "PASSED" || evidence.candidateVersion !== version ||
          !evidence.artifact.version?.trim() || !evidence.artifact.checksum?.trim();
      })) return failed("MISSING_DEPENDENCY");

      const currentEvidence = [...latestByGate.values()];
      const p0 = record.p0Blockers + currentEvidence.reduce((sum, evidence) => sum + evidence.p0Blockers, 0);
      const p1 = record.p1Blockers + currentEvidence.reduce((sum, evidence) => sum + evidence.p1Blockers, 0);
      if (p0 > 0 || p1 > 0) return failed("GATE_BYPASS");
      if (record.decisionStatus !== "RELEASED" || record.finalDecision?.status !== "RELEASED" ||
          record.finalDecision.candidateVersion !== version || record.finalDecision.decidedBy.agentId !== FINAL_RELEASE_OWNER_AGENT) {
        return failed("MISSING_DEPENDENCY");
      }
      return { key: "release_dependencies", label: "Exact-version course release evidence is complete", ok: true };
    } catch (error) {
      if (error instanceof ReleaseControlError) {
        return failed(error.code === "NOT_FOUND" ? "MISSING_DEPENDENCY" : error.code);
      }
      return failed("MISSING_DEPENDENCY");
    }
  }

  // ("v1.0" -> "v1.1"). รูปแบบอื่นที่ไม่ตรง vX.Y ปล่อยผ่านไม่ bump (กันพัง
  // กรณี admin เคยตั้งเวอร์ชันแบบ free text อื่นไว้ตั้งแต่ก่อนมี workflow นี้)
  private bumpMinorVersion(version: string): string {
    const match = version.match(/^v(\d+)\.(\d+)$/);
    if (!match) return version;
    return `v${match[1]}.${Number(match[2]) + 1}`;
  }

  // Workflow 31 ขั้นตอน "Admin กด Publish" -> "สร้าง Course Version" ->
  // "บันทึก Publication History" ในคำขอเดียว — คนละอันกับ updateStatus ซึ่ง
  // ตอนนี้ปฏิเสธ status="published" ไปหา endpoint นี้แทนเสมอ
  async publish(courseId: string, publishedBy?: string, publishedByDisplayName?: string) {
    return this.courseMetaRepo.manager.transaction(async (manager) => {
      const metaRepo = manager.getRepository(CourseMeta);
      const publicationRepo = manager.getRepository(PublicationHistory);
      const meta = await metaRepo.findOne({ where: { courseId }, lock: { mode: "pessimistic_write" } });
      if (!meta) throw new BadRequestException("Course metadata not found");
      if (meta.status !== "ready") throw new BadRequestException("Course must be ready before publication");

      const priorPublicationCount = await publicationRepo.count({ where: { courseId } });
      const version = priorPublicationCount > 0 ? this.bumpMinorVersion(meta.version) : meta.version;
      const readiness = await this.checkPublishReadiness(courseId);
      if (!readiness.ready) {
        const missing = readiness.checks
          .filter((check) => !check.ok)
          .map((check) => `${check.key}${check.code ? `:${check.code}` : ""}`);
        throw new BadRequestException(`Course publication blocked: ${missing.join(", ")}`);
      }

      const transition = await metaRepo.update({ courseId, status: "ready" }, { status: "published", version });
      if (!transition.affected) throw new BadRequestException("Concurrent course publication conflict");
      const publication = await publicationRepo.save(publicationRepo.create({
        courseId,
        version,
        publishedBy,
        publishedByDisplayName,
        previousStatus: meta.status,
      }));
      return { courseId, status: "published" as CourseStatus, version, publication };
    });
  }

  listPublicationHistory(courseId: string): Promise<PublicationHistory[]> {
    return this.publicationRepo.find({ where: { courseId }, order: { publishedAt: "DESC" } });
  }

  async updateVisibility(courseId: string, visibility: CourseVisibility, visibleDepartments?: string[]) {
    await this.assertCourseMutable(courseId);
    await this.courseMetaRepo.update(
      { courseId },
      { visibility, visibleDepartments: visibility === "department" ? visibleDepartments ?? [] : (null as any) }
    );
    return { courseId, visibility, visibleDepartments: visibility === "department" ? visibleDepartments : undefined };
  }

  // Workflow 27 ("Course Progress") ขั้นตอน "คำนวณตาม Weight ของ Course" —
  // เหมือน validateRubric ของ PracticalService: เช็คผลรวมใน service ไม่ใช่
  // DB constraint เพราะเป็น business rule ข้าม 4 คอลัมน์.
  async updateProgressWeights(courseId: string, dto: UpdateProgressWeightsDto) {
    await this.assertCourseMutable(courseId);
    const sum = dto.progressWeightLesson + dto.progressWeightAssessment + dto.progressWeightLab + dto.progressWeightManager;
    if (sum !== 100) {
      throw new BadRequestException(`ผลรวมสัดส่วนน้ำหนักต้องเท่ากับ 100 (ตอนนี้รวมได้ ${sum})`);
    }
    await this.courseMetaRepo.update({ courseId }, dto);
    return { courseId, ...dto };
  }

  // Content Review step. The frontend always holds the full checklist object
  // in state and sends it whole on every save (same convention as quiz
  // settings — see QuizService.upsertForCourse), so this overwrites rather
  // than merges; comment/status are independent fields that can be saved on
  // their own without touching the checklist.
  async saveReview(courseId: string, dto: SaveReviewDto, reviewedBy?: string) {
    await this.assertCourseMutable(courseId);
    const patch: Partial<CourseMeta> = {};
    if (dto.checklist) patch.reviewChecklist = dto.checklist;
    if (dto.comment !== undefined) patch.reviewComment = dto.comment;
    if (dto.status) {
      patch.reviewStatus = dto.status;
      patch.reviewedBy = reviewedBy;
      patch.reviewedAt = new Date();
    }
    await this.courseMetaRepo.update({ courseId }, patch);
    const meta = await this.courseMetaRepo.findOneBy({ courseId });
    return {
      reviewChecklist: meta?.reviewChecklist,
      reviewComment: meta?.reviewComment,
      reviewStatus: meta?.reviewStatus,
      reviewedBy: meta?.reviewedBy,
      reviewedAt: meta?.reviewedAt,
    };
  }

  async get(courseId: string) {
    const [{ courses }, allCourses] = await Promise.all([
      this.moodle.getCourseById(courseId),
      this.moodle.getCourses(),
    ]);
    const meta = await this.courseMetaRepo.findOneBy({ courseId });
    const minutes = await this.lessonMinutesByCourse();
    const quizzes = (await this.quizzesByCourse()).get(String(courses[0].id)) ?? [];
    return {
      ...mapMoodleCourse(courses[0], meta ?? undefined, allCourses),
      passScore: effectivePassScore(meta?.passScore, quizzes),
      lessonMinutes: minutes.get(String(courses[0].id)) ?? 0,
    };
  }

  async getVisibleCourse(courseId: string, userId?: string, isAdmin = false) {
    const course = await this.get(courseId);
    if (isAdmin) {
      // Same own-access-only bypass as list() (see comment there) — still
      // skips the published-status/department-visibility gates below, plus
      // now explicitly reports an unlocked state for a consistent response
      // shape with the non-admin path.
      return { ...course, locked: false, lockReason: undefined };
    }
    if (course.status !== "published") throw new NotFoundException("Course not found");
    if (course.visibility === "department") {
      const userDepartment = userId ? await this.departments.getUserDepartment(userId) : null;
      const hasDeptAccess = !!(userDepartment && course.visibleDepartments?.includes(userDepartment.department));
      // Department-visibility is a catalog *discovery* gate, not the only
      // valid access grant — an admin-assigned enrollment (Section 4 /
      // Workflow 22, CoursesController's assign endpoint) is real data
      // proving access was already granted, so it must bypass this gate the
      // same way it bypasses list()'s equivalent filter below. Without this,
      // an employee assigned outside their own department's visibility list
      // gets a 404 on the very course they were just assigned to.
      if (!hasDeptAccess && !(userId && (await this.enrollments.isEnrolled(userId, courseId)))) {
        throw new NotFoundException("Course not found");
      }
    }
    // Authoritative locked/lockReason field — GET /courses (list(), above)
    // already computes this via the same checkPrerequisite call; GET
    // /courses/:id previously returned no such field at all, forcing the
    // frontend course-detail page to independently recompute it client-side.
    if (!course.prerequisiteCourseId) {
      return { ...course, locked: false, lockReason: undefined };
    }
    if (!userId) {
      return { ...course, locked: true, lockReason: "ต้องเข้าสู่ระบบเพื่อยืนยัน prerequisite" };
    }
    const gate = await this.enrollments.checkPrerequisite(userId, course.courseId);
    return { ...course, locked: !gate.satisfied, lockReason: gate.satisfied ? undefined : gate.message };
  }

  /**
   * Section 4 — Assign Courses / Workflow 22 ("การมอบหมายหลักสูตร").
   * Admin-only (moved off manager at the user's explicit request —
   * "การมอบหมายรายวิชาให้เป็น admin"; see CoursesController's
   * POST /courses/:id/assign, frontend/app/(app)/admin/assign-course).
   * Bulk-creates "assigned" enrollments for everyone matched by the target
   * group (department / position / role / a single user — see
   * resolveTargetUserIds), using the same EnrollmentsService.create()
   * self-enroll goes through — so a bulk assignment respects the exact same
   * prerequisite/visibility gates as any other enrollment. Users who already
   * have an enrollment for this course, or who fail a gate (prerequisite not
   * met, course not visible to their department), are silently skipped
   * rather than erroring the whole batch — `affectedUsers` reports only
   * genuinely-created rows.
   *
   * Persists a real LearningAssignment row for the batch itself (previously
   * `assignmentId` was a randomUUID() thrown away on return — no record
   * existed of who assigned what to whom, or why), and stamps every
   * resulting Enrollment with this assignment's id + reason + mandatory/
   * recommended type so they can be traced back to the same event, shown
   * on the learner's Dashboard, and picked up by NotificationsService's
   * course_assigned notification.
   */
  async assignCourse(courseId: string, dto: AssignCourseDto) {
    const userIds = await this.resolveTargetUserIds(dto.targetType, dto.targetValue);
    const assignment = await this.assignmentRepo.save(
      this.assignmentRepo.create({
        courseId,
        targetType: dto.targetType,
        targetValue: dto.targetValue,
        assignmentType: dto.assignmentType,
        dueDate: dto.dueDate,
        reason: dto.reason,
        assignedBy: dto.assignedBy,
        assignedByDisplayName: dto.assignedByDisplayName,
      })
    );

    let affectedUsers = 0;
    const skipped: { userId: string; reason: string }[] = [];
    for (const userId of userIds) {
      const existing = await this.enrollments.findAllForUser(userId);
      if (existing.some((e) => e.courseId === courseId)) {
        skipped.push({ userId, reason: "ลงทะเบียนรายวิชานี้ไว้แล้ว" });
        continue;
      }
      try {
        await this.enrollments.create(
          {
            userId,
            courseId,
            type: "assigned",
            assignedBy: dto.assignedBy,
            assignedByDisplayName: dto.assignedByDisplayName,
            assignmentType: dto.assignmentType,
            dueDate: dto.dueDate,
            reason: dto.reason,
            assignmentId: assignment.assignmentId,
          },
          // Admin-directed assignment is a deliberate override — unlike
          // self-enroll, it should not be blocked by the prerequisite/
          // visibility gates (checkPrerequisite/isVisibleToUser) a learner
          // enrolling themselves still respects. Any remaining failure here
          // (e.g. Moodle enrolment error) is still surfaced via `skipped`.
          true
        );
        affectedUsers++;
      } catch (err: any) {
        skipped.push({ userId, reason: err?.message ?? "ไม่ทราบสาเหตุ" });
      }
    }

    assignment.affectedUsers = affectedUsers;
    await this.assignmentRepo.save(assignment);
    return { assignmentId: assignment.assignmentId, affectedUsers, skipped };
  }

  // History of past assignment batches for a course — makes the
  // LearningAssignment record actually queryable, not just written once and
  // never read.
  listAssignments(courseId: string): Promise<LearningAssignment[]> {
    return this.assignmentRepo.find({ where: { courseId }, order: { createdAt: "DESC" } });
  }

  // Admin "ลบ" on a past assignment batch (frontend/app/(app)/admin/
  // assign-course) — deletes every still-pending Enrollment this batch
  // created (see EnrollmentsService.adminWithdrawByAssignmentId's own
  // comment on why "passed" rows are left alone), then removes the
  // LearningAssignment row itself. A real delete on both, not a soft-cancel,
  // per the admin's explicit request — the point is that a cancelled
  // assignment disappears from both this roster and the employee's own
  // view, not that it lingers as a "withdrawn" row either place.
  async deleteAssignment(assignmentId: string): Promise<{ revokedEnrollments: number }> {
    const revokedEnrollments = await this.enrollments.adminWithdrawByAssignmentId(assignmentId);
    // The Enrollment rows are the actual thing the admin sees and cares
    // about cancelling — some already existed with an assignmentId before
    // this LearningAssignment batch record existed at all (a data gap from
    // before Workflow 22 started persisting it, or a batch row that
    // otherwise never got written), so the batch row is genuinely optional:
    // delete it if present, but a missing one must not block revoking the
    // enrollments themselves.
    const assignment = await this.assignmentRepo.findOneBy({ assignmentId });
    if (!assignment && revokedEnrollments === 0) {
      throw new BadRequestException("ไม่พบรายการมอบหมายนี้ หรือไม่มีพนักงานที่ยังสามารถยกเลิกได้แล้ว");
    }
    if (assignment) await this.assignmentRepo.delete({ assignmentId });
    return { revokedEnrollments };
  }

  /**
   * Admin course wizard's "เผยแพร่รายวิชา" step. Creates the course in Moodle
   * (source of truth for the catalog, per CoursesService.list above), plus
   * the Netka Academy taxonomy CourseMeta row (level/hours/tag/passScore).
   * skillTags now persist for real (see CourseMeta.skillTags) — matched
   * against competency/competency-skill.entity.ts's taxonomy in the "แท็ก
   * ทักษะ" step, feeding the Skill Gap Engine's course recommendations.
   * The old free-text "mandatoryPositions" course field is gone — superseded
   * entirely by department/department/mandatory-learning-rule.entity.ts's
   * real, richer target-group rules from the "ตั้งกฎบังคับเรียน" step.
   */
  async create(dto: CreateCourseDto, creatorUserId?: string) {
    if (!creatorUserId?.trim()) {
      throw new BadRequestException("MISSING_DEPENDENCY: authenticated course creator identity is required");
    }
    for (const skillName of dto.skillTags ?? []) {
      assertSkillSemantic(skillName);
    }
    if (dto.status === "ready" || dto.status === "published") {
      throw new BadRequestException("New courses must start as draft and pass review/release gates");
    }
    // Workflow 8 ("การสร้างหลักสูตร") ขั้นตอน "สร้าง Program"/"สร้าง Learning
    // Track" — ทั้งสองตารางนี้มีอยู่จริงแล้ว (programs.module.ts,
    // learning-tracks.module.ts) แต่ course_meta.tag/learningTrack เดิม
    // เก็บเป็น string ล้วนๆ ไม่เคยเช็คว่าตรงกับแถวจริงในตารางไหมเลย —
    // พิมพ์ผิดตัวเดียวก็เงียบๆ กลายเป็นวิชาที่ "หลุด" ออกจาก Program/Track
    // นั้นทันที เจอทีหลังตอนหน้า Program แสดงรายวิชาไม่ครบ เดียวกับที่
    // TeamService.assertRealUsers/DepartmentService.assertRealUser ป้องกันไว้
    // สำหรับ userId/managerId ที่อื่นในระบบนี้แล้ว — ก่อนหน้านี้จุดนี้เป็นช่องโหว่
    // เดียวที่ยังไม่มี validate แบบเดียวกัน
    if (dto.program?.trim()) {
      const program = await this.programRepo.findOneBy({ programId: dto.program.trim() });
      if (!program) throw new BadRequestException(`ไม่พบ Program "${dto.program}" — กรุณาเลือกจากรายการ Program ที่มีอยู่จริง`);
    }
    if (dto.learningTrack?.trim()) {
      const track = await this.learningTrackRepo.findOneBy({ name: dto.learningTrack.trim() });
      if (!track) throw new BadRequestException(`ไม่พบ Learning Track "${dto.learningTrack}" — กรุณาเลือกจากรายการ Learning Track ที่มีอยู่จริง`);
    }

    const [created] = await this.moodle.createCourse({
      shortname: dto.shortname,
      fullname: dto.fullname,
      summary: dto.summary,
    });
    // The product code (e.g. "NDPP" for "NDPP101") — used for the real
    // category/product filters on the Catalog, Manager, and Executive
    // pages. Previously defaulted to the course's own summary text, which
    // meant every one of those filters showed a full sentence instead of a
    // real grouping key the moment a course was created without an
    // explicit tag (see courses.module.ts's own mapMoodleCourse fallback,
    // `tag: meta?.tag ?? raw.summary ?? ""` — same bug, same root cause).
    const productCode = dto.program?.trim() || dto.shortname.replace(/[0-9-]+$/, "") || dto.shortname;
    await this.courseMetaRepo.save({
      courseId: String(created.id),
      level: dto.level as "101" | "201" | "301" | "401" | "501",
      hours: dto.hours ?? 0,
      tag: productCode,
      learningTrack: dto.learningTrack,
      objectives: dto.objectives,
      learningOutcome: dto.learningOutcome,
      passScore: dto.passScore ?? 70,
      prerequisiteCourseId: dto.prerequisiteCourseId,
      titleTh: dto.titleTh,
      status: dto.status ?? "draft",
      category: dto.category,
      targetAudience: dto.targetAudience,
      durationUnit: dto.durationUnit ?? "hours",
      formats: dto.formats,
      ownerUserId: creatorUserId,
      reviewerUserId: dto.reviewerUserId,
      version: dto.version ?? "v1.0",
      skillTags: dto.skillTags,
      origin: dto.origin ?? "internal",
      provider: dto.provider,
      externalUrl: dto.externalUrl,
      topics: dto.topics,
    });
    return created;
  }
}

// GET   /courses            — matches API Spec conceptually (course catalog list, published only)
// GET   /courses/admin      — admin dashboard/list, every status (must be declared before :id below)
// GET   /courses/:id        — course detail
// PATCH /courses/:id/status              — admin course-status workflow (Section 1/8 of the plan) — rejects "published" (see /publish)
// GET   /courses/:id/publish-readiness   — Workflow 31 checklist (Module/Lesson, files, assessment, skill mapping, review)
// POST  /courses/:id/publish             — Workflow 31 gated publish — creates a Course Version + Publication History row
// GET   /courses/:id/publication-history — Workflow 31 publish history
// PATCH /courses/:id/progress-weights    — Workflow 27 weight config (Lesson/Assessment/Lab/Manager, must sum to 100)
// POST  /courses/:id/assign — matches API Spec: /api/courses/{id}/assign
@Controller("courses")
export class CoursesController {
  constructor(private readonly service: CoursesService) {}

  @Get()
  list(@Query("userId") requestedUserId: string | undefined, @Req() req: any) {
    const callerId = req.user?.sub;
    const isAdmin = !!req.user?.roles?.includes("admin");
    if (requestedUserId && requestedUserId !== callerId && !isAdmin) {
      throw new ForbiddenException("ดู Course Catalog ของผู้ใช้อื่นไม่ได้");
    }
    return this.service.list(requestedUserId ?? callerId, isAdmin && (!requestedUserId || requestedUserId === callerId));
  }

  @Get("admin")
  @Roles("admin")
  listAll() {
    return this.service.listAll();
  }

  @Get(":id")
  get(@Param("id") id: string, @Query("userId") requestedUserId: string | undefined, @Req() req: any) {
    const callerId = req.user?.sub;
    const isAdmin = !!req.user?.roles?.includes("admin");
    if (requestedUserId && requestedUserId !== callerId && !isAdmin) {
      throw new ForbiddenException("ดูรายวิชาในบริบทของผู้ใช้อื่นไม่ได้");
    }
    const effectiveUserId = requestedUserId ?? callerId;
    return this.service.getVisibleCourse(
      id,
      effectiveUserId,
      isAdmin && (!requestedUserId || requestedUserId === callerId)
    );
  }

  @Patch(":id/details")
  @Roles("admin")
  updateDetails(@Param("id") id: string, @Body() dto: UpdateCourseDetailsDto) {
    return this.service.updateDetails(id, dto);
  }

  @Patch(":id/skill-tags")
  @Roles("admin")
  updateSkillTags(@Param("id") id: string, @Body() dto: UpdateSkillTagsDto) {
    return this.service.updateSkillTags(id, dto.skillTags);
  }

  @Patch(":id/status")
  @Roles("admin")
  updateStatus(@Param("id") id: string, @Body() dto: UpdateStatusDto) {
    return this.service.updateStatus(id, dto.status);
  }

  @Patch(":id/curriculum-placement")
  @Roles("admin")
  updateCurriculumPlacement(@Param("id") id: string, @Body() dto: UpdateCurriculumPlacementDto) {
    return this.service.updateCurriculumPlacement(id, dto);
  }

  @Patch(":id/review")
  @Roles("admin")
  saveReview(@Param("id") id: string, @Body() dto: SaveReviewDto, @Req() req: any) {
    return this.service.saveReview(id, dto, req.user?.sub);
  }

  @Patch(":id/visibility")
  @Roles("admin")
  updateVisibility(@Param("id") id: string, @Body() dto: UpdateVisibilityDto) {
    return this.service.updateVisibility(id, dto.visibility, dto.visibleDepartments);
  }

  @Get(":id/publish-readiness")
  @Roles("admin")
  checkPublishReadiness(@Param("id") id: string) {
    return this.service.checkPublishReadiness(id);
  }

  @Post(":id/publish")
  @Roles("admin")
  publish(@Param("id") id: string, @Req() req: any) {
    return this.service.publish(id, req.user?.sub, req.user?.name);
  }

  @Post(":id/unpublish")
  @Roles("admin")
  unpublish(@Param("id") id: string, @Body() dto: UnpublishCourseDto, @Req() req: any) {
    return this.service.unpublish(id, dto.reason, req.user?.sub, req.user?.name);
  }

  @Post(":id/resume")
  @Roles("admin")
  resume(@Param("id") id: string, @Req() req: any) {
    return this.service.resume(id, req.user?.sub, req.user?.name);
  }

  @Get(":id/publication-history")
  @Roles("admin")
  publicationHistory(@Param("id") id: string) {
    return this.service.listPublicationHistory(id);
  }

  @Patch(":id/progress-weights")
  @Roles("admin")
  updateProgressWeights(@Param("id") id: string, @Body() dto: UpdateProgressWeightsDto) {
    return this.service.updateProgressWeights(id, dto);
  }

  @Post(":id/assign")
  @Roles("admin") // moved from manager+admin to admin-only at the user's explicit request
  @Permission("มอบหมายรายวิชา") // real per-user override layer — see permissions module (AND'd with @Roles, doesn't bypass it)
  assign(@Param("id") id: string, @Body() dto: AssignCourseDto) {
    return this.service.assignCourse(id, dto);
  }

  @Get(":id/assignments")
  @Roles("manager", "admin")
  listAssignments(@Param("id") id: string) {
    return this.service.listAssignments(id);
  }

  // Note the path: not nested under :id (an assignmentId is already globally
  // unique, no courseId needed to disambiguate it) — same convention as
  // training-sessions' bookingId routes.
  @Delete("assignments/:assignmentId")
  @Roles("admin")
  @Permission("มอบหมายรายวิชา")
  deleteAssignment(@Param("assignmentId") assignmentId: string) {
    return this.service.deleteAssignment(assignmentId);
  }

  @Post()
  @Roles("admin") // Permission Matrix: only Admin can publish new courses
  create(@Body() dto: CreateCourseDto, @Req() req: any) {
    return this.service.create(dto, req.user?.sub);
  }
}

@Module({
  imports: [
    TypeOrmModule.forFeature([
      CourseMeta,
      LearningAssignment,
      PublicationHistory,
      Chapter,
      Lesson,
      ContentFile,
      Quiz,
      PracticalAssessment,
      CourseSkillWeight,
      CompetencySkill,
      Competency,
      CourseSourceLink,
      SourceDocument,
      ContentReview,
      Program,
      LearningTrack,
    ]),
    DepartmentModule,
    EnrollmentsModule,
    KeycloakAdminModule,
    ReleaseControlModule,
  ],
  controllers: [CoursesController],
  providers: [CoursesService, MoodleClient],
  exports: [CoursesService],
})
export class CoursesModule {}
