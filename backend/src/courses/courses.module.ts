import { BadRequestException, Injectable, Controller, Get, Post, Patch, Param, Body, Module, UseGuards, Req } from "@nestjs/common";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { In, Repository } from "typeorm";
import { IsArray, IsIn, IsInt, IsNotEmpty, IsObject, IsOptional, IsString, Min } from "class-validator";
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
// Workflow 8 ("การสร้างหลักสูตร") — เดียวกัน entity-only convention: ใช้แค่
// เช็คว่า dto.program/dto.learningTrack มีอยู่จริงในตารางไหม (ดู create()
// ด้านล่าง), ไม่ใช่ import ทั้ง ProgramsModule/LearningTracksModule
import { Program } from "../programs/program.entity";
import { LearningTrack } from "../programs/learning-track.entity";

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

// Admin course wizard payload (Section 0). Only shortname/fullname/summary
// map onto Moodle's own course object — the rest are captured for the UI's
// sake but not yet persisted anywhere (see CoursesService.create TODO).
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
  ownerUserId?: string;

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
    titleTh: meta?.titleTh,
    level: meta?.level ?? ("101" as const),
    hours: meta?.hours ?? 0,
    tag: meta?.tag || raw.shortname.replace(/[0-9-]+$/, "") || raw.shortname,
    passScore: meta?.passScore ?? 70,
    prerequisiteCourseId: meta?.prerequisiteCourseId,
    prerequisiteCourseCode: prerequisite?.shortname,
    prerequisiteCourseTitle: prerequisite ? decodeHtmlEntities(prerequisite.fullname) : undefined,
    status: meta?.status ?? ("published" as const),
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
    @InjectRepository(Program) private programRepo: Repository<Program>,
    @InjectRepository(LearningTrack) private learningTrackRepo: Repository<LearningTrack>,
    private departments: DepartmentService,
    private enrollments: EnrollmentsService,
    private keycloakAdmin: KeycloakAdminClient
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
  async list(userId?: string) {
    const all = await this.mapAll();
    const published = all.filter((c) => c.status === "published");
    const userDept = userId ? await this.departments.getUserDepartment(userId) : null;
    return published.filter(
      (c) => c.visibility !== "department" || (userDept && c.visibleDepartments?.includes(userDept.department))
    );
  }

  // Admin dashboard/course list (Section 1 of the plan) — every status,
  // so drafts and courses needing revision are visible to manage even
  // though they're hidden from the real catalog above.
  async listAll() {
    return this.mapAll();
  }

  private async mapAll() {
    const courses = await this.moodle.getCourses();
    // Site front page (id=1, Moodle's own "course" for the homepage) isn't
    // a real course — filter it out of the catalog.
    const real = courses.filter((c: any) => c.id !== 1);
    const metas = await this.courseMetaRepo.find();
    const metaById = new Map(metas.map((m: CourseMeta) => [m.courseId, m]));
    return real.map((c: any) => mapMoodleCourse(c, metaById.get(String(c.id)), real));
  }

  // Workflow 9 ("Program, Level และ Track") ขั้นตอน "นำรายวิชาเข้าแต่ละ
  // Level" + "กำหนดลำดับการเรียน" — ปิดช่องว่างที่ level/learningTrack/
  // prerequisiteCourseId ตั้งได้แค่ตอนสร้างรายวิชาครั้งเดียวเท่านั้น ทำให้
  // แก้ไขผังหลักสูตรทีหลังไม่ได้เลย เช็คแบบเดียวกับ CoursesService.create():
  // learningTrack ต้องตรงกับ LearningTrack.name จริง, prerequisiteCourseId
  // ต้องเป็นรายวิชาที่มีอยู่จริง (กันพิมพ์ผิดเงียบๆ เหมือนที่อื่นในระบบนี้).
  // ส่ง "" ล้างค่า learningTrack/prerequisiteCourseId ได้ (undefined = ไม่แตะ)
  async updateCurriculumPlacement(courseId: string, dto: UpdateCurriculumPlacementDto) {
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

  async updateStatus(courseId: string, status: CourseStatus) {
    // Workflow 31 ("Publish หลักสูตร") — เผยแพร่ต้องผ่านเช็คลิสต์ความครบถ้วน
    // จริง (checkPublishReadiness) และบันทึก Publication History เสมอ ก่อน
    // หน้านี้ทุกที่ที่ set status="published" (ปุ่ม publish ใน wizard, dropdown
    // ในหน้า admin/courses) ทำได้ตรงๆ ผ่าน endpoint นี้ ข้ามเช็คลิสต์ไปเลย —
    // ปิดช่องโหว่นั้นด้วยการบังคับให้ไปทาง POST /courses/:id/publish แทน
    if (status === "published") {
      throw new BadRequestException('เผยแพร่รายวิชาต้องผ่าน POST /courses/:id/publish (ผ่านเช็คลิสต์ความครบถ้วนก่อน) ไม่ใช่ตั้งสถานะตรงๆ');
    }
    await this.courseMetaRepo.update({ courseId }, { status });
    return { courseId, status };
  }

  // Workflow 31 ขั้นตอน "ตรวจความครบถ้วน" — ตรวจ Module/Lesson, ไฟล์วิดีโอ/
  // เอกสาร, Assessment, Skill Mapping จริงจากตารางจริง (ไม่ใช่ self-tick แบบ
  // เดิมที่กด Publish ได้แม้เช็คลิสต์ยังไม่ครบ)
  async checkPublishReadiness(courseId: string): Promise<{ ready: boolean; checks: { key: string; label: string; ok: boolean }[] }> {
    const [meta, chapters, quiz, publishedRequiredPracticals, skillWeights] = await Promise.all([
      this.courseMetaRepo.findOneBy({ courseId }),
      this.chapterRepo.find({ where: { courseId } }),
      this.quizRepo.findOneBy({ courseId }),
      this.practicalAssessmentRepo.find({ where: { courseId, isPublished: true, isRequired: true } }),
      this.skillWeightRepo.find({ where: { courseId } }),
    ]);
    const lessons = chapters.length
      ? await this.lessonRepo.find({ where: { chapterId: In(chapters.map((c) => c.chapterId)) } })
      : [];
    const lessonsByChapter = new Map<string, number>();
    for (const l of lessons) lessonsByChapter.set(l.chapterId, (lessonsByChapter.get(l.chapterId) ?? 0) + 1);
    const everyChapterHasLesson = chapters.length > 0 && chapters.every((c) => (lessonsByChapter.get(c.chapterId) ?? 0) > 0);

    const contentFiles = lessons.length
      ? await this.contentFileRepo.find({ where: { lessonId: In(lessons.map((l) => l.lessonId)) } })
      : [];

    const hasQuizAssessment = !!quiz && quiz.status === "published";
    const hasPracticalAssessment = publishedRequiredPracticals.length > 0;

    const checks = [
      { key: "reviewed", label: "Course ผ่าน Review แล้ว (สถานะ พร้อมเผยแพร่)", ok: meta?.status === "ready" },
      { key: "modules_lessons", label: "มี Module และทุก Module มีอย่างน้อย 1 Lesson", ok: everyChapterHasLesson },
      { key: "content_files", label: "มีไฟล์วิดีโอ/เอกสารอัปโหลดแล้ว", ok: contentFiles.length > 0 },
      { key: "assessment", label: "มีแบบทดสอบที่ Publish แล้ว หรืองานปฏิบัติภาคบังคับ", ok: hasQuizAssessment || hasPracticalAssessment },
      { key: "skill_mapping", label: "ผูก Skill Mapping แล้วอย่างน้อย 1 ทักษะ", ok: skillWeights.length > 0 },
    ];
    return { ready: checks.every((c) => c.ok), checks };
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
    const readiness = await this.checkPublishReadiness(courseId);
    if (!readiness.ready) {
      const missing = readiness.checks.filter((c) => !c.ok).map((c) => c.label);
      throw new BadRequestException(`ยังไม่พร้อมเผยแพร่ — ขาด: ${missing.join(", ")}`);
    }
    const meta = await this.courseMetaRepo.findOneByOrFail({ courseId });
    const alreadyPublishedBefore = (await this.publicationRepo.count({ where: { courseId } })) > 0;
    const version = alreadyPublishedBefore ? this.bumpMinorVersion(meta.version) : meta.version;

    await this.courseMetaRepo.update({ courseId }, { status: "published", version });
    const record = await this.publicationRepo.save(
      this.publicationRepo.create({
        courseId,
        version,
        publishedBy,
        publishedByDisplayName,
        previousStatus: meta.status,
      })
    );
    return { courseId, status: "published" as CourseStatus, version, publication: record };
  }

  listPublicationHistory(courseId: string): Promise<PublicationHistory[]> {
    return this.publicationRepo.find({ where: { courseId }, order: { publishedAt: "DESC" } });
  }

  async updateVisibility(courseId: string, visibility: CourseVisibility, visibleDepartments?: string[]) {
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
    return mapMoodleCourse(courses[0], meta ?? undefined, allCourses);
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
    for (const userId of userIds) {
      const existing = await this.enrollments.findAllForUser(userId);
      if (existing.some((e) => e.courseId === courseId)) continue;
      try {
        await this.enrollments.create({
          userId,
          courseId,
          type: "assigned",
          assignedBy: dto.assignedBy,
          assignedByDisplayName: dto.assignedByDisplayName,
          assignmentType: dto.assignmentType,
          dueDate: dto.dueDate,
          reason: dto.reason,
          assignmentId: assignment.assignmentId,
        });
        affectedUsers++;
      } catch {
        // Prerequisite not met or course not visible to this department —
        // same real gates self-enroll respects, so this user is skipped
        // rather than force-enrolled around them.
      }
    }

    assignment.affectedUsers = affectedUsers;
    await this.assignmentRepo.save(assignment);
    return { assignmentId: assignment.assignmentId, affectedUsers };
  }

  // History of past assignment batches for a course — makes the
  // LearningAssignment record actually queryable, not just written once and
  // never read.
  listAssignments(courseId: string): Promise<LearningAssignment[]> {
    return this.assignmentRepo.find({ where: { courseId }, order: { createdAt: "DESC" } });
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
  async create(dto: CreateCourseDto) {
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
      status: dto.status ?? "published",
      category: dto.category,
      targetAudience: dto.targetAudience,
      durationUnit: dto.durationUnit ?? "hours",
      formats: dto.formats,
      ownerUserId: dto.ownerUserId,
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
  list(@Req() req: any) {
    return this.service.list(req.user?.sub);
  }

  @Get("admin")
  @Roles("admin")
  listAll() {
    return this.service.listAll();
  }

  @Get(":id")
  get(@Param("id") id: string) {
    return this.service.get(id);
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

  @Post()
  @Roles("admin") // Permission Matrix: only Admin can publish new courses
  create(@Body() dto: CreateCourseDto) {
    return this.service.create(dto);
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
      Program,
      LearningTrack,
    ]),
    DepartmentModule,
    EnrollmentsModule,
    KeycloakAdminModule,
  ],
  controllers: [CoursesController],
  providers: [CoursesService, MoodleClient],
  exports: [CoursesService],
})
export class CoursesModule {}
