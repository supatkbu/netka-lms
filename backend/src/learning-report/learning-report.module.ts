import { BadRequestException, Controller, Get, Injectable, Module, Query, Res } from "@nestjs/common";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Response } from "express";
import { Repository } from "typeorm";
import { IsDateString, IsIn, IsOptional, IsString, MaxLength } from "class-validator";
import ExcelJS = require("exceljs");
import { Roles } from "../auth/roles.guard";
import { Enrollment } from "../enrollments/enrollment.entity";
import { QuizAttempt } from "../quiz/quiz-attempt.entity";
import { Quiz } from "../quiz/quiz.entity";
import { QuizAttemptEvent } from "../quiz/quiz-attempt-event.entity";
import { ExamIntegrity, INTEGRITY_LABEL, summarizeIntegrity } from "../quiz/exam-integrity";
import { Certificate } from "../certificates/certificate.entity";
import { Chapter } from "../content/chapter.entity";
import { Lesson } from "../content/lesson.entity";
import { LessonProgress } from "../content/lesson-progress.entity";
import { CoursesModule, CoursesService } from "../courses/courses.module";
import { DepartmentModule } from "../department/department.module";
import { DepartmentService } from "../department/department.service";
import { KeycloakAdminModule } from "../common/keycloak/keycloak-admin.module";
import { KeycloakAdminClient, KeycloakUser, displayName } from "../common/keycloak/keycloak-admin.client";
import { EXCLUDED_ANALYTICS_USER_IDS } from "../common/excluded-analytics-users";
import { attemptCounts, attemptPassRate } from "../common/exam-metrics";
import { SkillAssessmentQuery, SkillAssessmentService } from "./skill-assessment.service";

const LEARNING_STATUSES = ["in-progress", "passed", "overdue", "withdrawn"] as const;
const EXAM_RESULTS = ["passed", "failed", "not-attempted"] as const;
const DATE_FIELDS = ["enrolled", "attempted"] as const;

type LearningStatus = (typeof LEARNING_STATUSES)[number];
type ExamResult = (typeof EXAM_RESULTS)[number];

export class LearningResultsQueryDto {
  @IsOptional() @IsString() department?: string;
  @IsOptional() @IsString() courseId?: string;
  @IsOptional() @IsString() userId?: string;
  // free-text search over employee name / email (case-insensitive, partial)
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsIn(LEARNING_STATUSES) status?: LearningStatus;
  @IsOptional() @IsIn(EXAM_RESULTS) exam?: ExamResult;
  @IsOptional() @IsIn(DATE_FIELDS) dateField?: (typeof DATE_FIELDS)[number];
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
}

export interface LearningResultRow {
  userId: string;
  employeeName: string;
  email?: string;
  department?: string;
  position?: string;
  courseId: string;
  courseCode?: string;
  courseTitle: string;
  enrollmentType: "self" | "assigned";
  assignmentType?: string;
  status: LearningStatus;
  progressPercent: number;
  enrolledAt: Date;
  dueDate?: string;
  attemptsCount: number;
  latestScore?: number;
  bestScore?: number;
  passScore?: number;
  exam: ExamResult;
  lastAttemptAt?: Date;
  // เวลาที่สอบผ่าน = attemptedAt ของครั้งแรก (เก่าสุด) ที่ passed=true ของคน x วิชา
  // ถ้าผ่านหลายครั้งใช้ครั้งแรก ไม่เคยผ่านเป็น undefined (เพิ่มฟิลด์ใหม่ ไม่กระทบ lastAttemptAt)
  passedAt?: Date;
  certificateNumber?: string;
  certificateIssuedAt?: Date;
  // สรุปความเรียบร้อยของการสอบจากเหตุการณ์ระหว่างสอบ (ไม่มี = ไม่มีข้อมูล เช่นข้อสอบที่ปิดการป้องกัน)
  examIntegrity?: ExamIntegrity;
}

export interface LearningResultsResponse {
  rows: LearningResultRow[];
  summary: { employees: number; enrollments: number; passed: number; inProgress: number; overdue: number; examPassed: number; examFailed: number; attempts: number; attemptsPassed: number; attemptsFailed: number; attemptPassRate: number | null };
  options: {
    departments: string[];
    courses: { courseId: string; title: string }[];
    employees: { userId: string; name: string; email?: string; department?: string }[];
  };
}

const STATUS_LABEL: Record<LearningStatus, string> = {
  "in-progress": "กำลังเรียน",
  passed: "ผ่าน",
  overdue: "เกินกำหนด",
  withdrawn: "ถอนตัว",
};
const EXAM_LABEL: Record<ExamResult, string> = { passed: "ผ่าน", failed: "ไม่ผ่าน", "not-attempted": "ยังไม่สอบ" };

/** attemptedAt ของครั้งแรกที่ passed=true (ไม่ขึ้นกับลำดับของ input) หรือ undefined ถ้าไม่เคยผ่าน */
export function firstPassedAt(attempts: Array<{ passed: boolean; attemptedAt: Date }>): Date | undefined {
  let first: Date | undefined;
  for (const a of attempts) {
    if (!a.passed) continue;
    const t = new Date(a.attemptedAt);
    if (!first || t.getTime() < first.getTime()) first = t;
  }
  return first;
}

/** dd/mm/yyyy(พ.ศ.) HH:mm เวลา Asia/Bangkok เช่น 19/11/2569 14:35 ; ไม่มีค่า = "-" */
export function formatDateTimeThai(value?: Date | string | null): string {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  const parts = new Intl.DateTimeFormat("th-TH-u-ca-buddhist", {
    timeZone: "Asia/Bangkok",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const p = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
  return `${p("day")}/${p("month")}/${p("year")} ${p("hour")}:${p("minute")}`;
}

// The date-only "to" filter means "through the end of that day", so a
// row stamped 2026-10-01T15:00 still matches to=2026-10-01.
function endOfDay(value: string): Date {
  const d = new Date(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) d.setUTCHours(23, 59, 59, 999);
  return d;
}

@Injectable()
export class LearningReportService {
  constructor(
    @InjectRepository(Enrollment) private enrollmentRepo: Repository<Enrollment>,
    @InjectRepository(QuizAttempt) private attemptRepo: Repository<QuizAttempt>,
    @InjectRepository(Quiz) private quizRepo: Repository<Quiz>,
    @InjectRepository(Certificate) private certificateRepo: Repository<Certificate>,
    private courses: CoursesService,
    private departments: DepartmentService,
    private keycloakAdmin: KeycloakAdminClient,
    @InjectRepository(Chapter) private chapterRepo: Repository<Chapter>,
    @InjectRepository(Lesson) private lessonRepo: Repository<Lesson>,
    @InjectRepository(LessonProgress) private lessonProgressRepo: Repository<LessonProgress>,
    @InjectRepository(QuizAttemptEvent) private eventRepo?: Repository<QuizAttemptEvent>
  ) {}

  /**
   * One row per employee x enrolled course, with learning status and the
   * effective exam result. Exam pass/fail follows the same keepBestScore
   * semantics as QuizService.getResultsForUser, so this report can never
   * disagree with the per-employee "ผลการสอบ" card. Same analytics
   * exclusion list as the executive/manager dashboards.
   */
  async getResults(query: LearningResultsQueryDto, now = new Date()): Promise<LearningResultsResponse> {
    const [rawEnrollments, rawAttempts, quizzes, rawCertificates, allCourses, userDepts, keycloakUsers, chapters, lessons, lessonProgress, examEvents] = await Promise.all([
      this.enrollmentRepo.find(),
      this.attemptRepo.find({ order: { attemptedAt: "DESC" } }),
      this.quizRepo.find(),
      this.certificateRepo.find(),
      this.courses.listAll(),
      this.departments.listAllUserDepartments(),
      this.keycloakAdmin.listAllUsers().catch((): KeycloakUser[] => []),
      this.chapterRepo.find(),
      this.lessonRepo.find(),
      this.lessonProgressRepo.find(),
      this.eventRepo
        ? this.eventRepo.find({ select: { userId: true, courseId: true, type: true, counted: true } })
        : Promise.resolve([] as QuizAttemptEvent[]),
    ]);

    const kcById = new Map(keycloakUsers.map((u) => [u.id, u]));
    // Enrollments left behind by accounts since deleted from Keycloak (e.g.
    // auto-enrolled by a department policy, then removed) aren't real
    // employees any more — drop them, like the executive dashboard does for
    // non-employees. Only when the Keycloak lookup actually returned users,
    // so a Keycloak outage doesn't silently empty the report.
    const enrollments = rawEnrollments.filter(
      (e) => !EXCLUDED_ANALYTICS_USER_IDS.has(e.userId) && (kcById.size === 0 || kcById.has(e.userId))
    );
    const courseById = new Map(allCourses.map((c) => [c.courseId, c]));
    const quizByCourseId = new Map(quizzes.map((q) => [q.courseId, q]));
    const deptByUser = new Map(userDepts.map((u) => [u.userId, u]));
    const key = (userId: string, courseId: string) => `${userId}::${courseId}`;

    // attempts are DESC by attemptedAt, so [0] of each bucket is the latest
    const attemptsByKey = new Map<string, QuizAttempt[]>();
    for (const a of rawAttempts) {
      const k = key(a.userId, a.courseId);
      const bucket = attemptsByKey.get(k);
      if (bucket) bucket.push(a);
      else attemptsByKey.set(k, [a]);
    }
    // enrollments.progressPercent is only written on completion, so an
    // in-progress row reads null/0 however far the learner has got. Real
    // progress = lessons completed (lesson_progress) / lessons in the course,
    // the same figure the LINE weekly summary computes in its own SQL.
    const courseByChapter = new Map(chapters.map((c) => [String(c.chapterId), c.courseId]));
    const lessonsByCourse = new Map<string, number>();
    for (const l of lessons) {
      const courseId = courseByChapter.get(String(l.chapterId));
      if (courseId) lessonsByCourse.set(courseId, (lessonsByCourse.get(courseId) ?? 0) + 1);
    }
    const lessonsDoneByKey = new Map<string, Set<string>>();
    for (const p of lessonProgress) {
      const k = key(p.userId, p.courseId);
      (lessonsDoneByKey.get(k) ?? lessonsDoneByKey.set(k, new Set()).get(k)!).add(p.lessonId);
    }
    const realProgress = (e: Enrollment) => {
      const total = lessonsByCourse.get(e.courseId) ?? 0;
      const done = lessonsDoneByKey.get(key(e.userId, e.courseId))?.size ?? 0;
      const computed = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
      return Math.max(e.progressPercent ?? 0, computed);
    };

    const eventsByKey = new Map<string, { type: string; counted: boolean }[]>();
    for (const ev of examEvents) {
      const k = key(ev.userId, ev.courseId);
      (eventsByKey.get(k) ?? eventsByKey.set(k, []).get(k)!).push({ type: ev.type, counted: ev.counted });
    }

    const certByKey = new Map<string, Certificate>();
    for (const c of rawCertificates) {
      if (c.revoked) continue;
      const k = key(c.userId, c.courseId);
      const existing = certByKey.get(k);
      if (!existing || c.issuedAt > existing.issuedAt) certByKey.set(k, c);
    }

    const allRows: LearningResultRow[] = enrollments.map((e) => {
      const course = courseById.get(e.courseId) as { title?: string; titleTh?: string; code?: string } | undefined;
      const attempts = attemptsByKey.get(key(e.userId, e.courseId)) ?? [];
      const quiz = quizByCourseId.get(e.courseId);
      const keepBest = quiz?.keepBestScore ?? false;
      let exam: ExamResult = "not-attempted";
      if (attempts.length > 0) {
        const passed = keepBest ? attempts.some((a) => a.passed) : attempts[0].passed;
        exam = passed ? "passed" : "failed";
      }
      const status: LearningStatus =
        e.status === "in-progress" && e.dueDate && endOfDay(e.dueDate) < now ? "overdue" : e.status;
      const dept = deptByUser.get(e.userId);
      const kc = kcById.get(e.userId);
      const cert = certByKey.get(key(e.userId, e.courseId));
      return {
        userId: e.userId,
        employeeName: kc ? displayName(kc) : e.userDisplayName || "(ไม่พบชื่อ)",
        email: kc?.email,
        department: dept?.department,
        position: dept?.position ?? undefined,
        courseId: e.courseId,
        courseCode: course?.code,
        courseTitle: course?.titleTh || course?.title || e.courseId,
        enrollmentType: e.type,
        assignmentType: e.assignmentType ?? undefined,
        status,
        progressPercent: status === "passed" ? 100 : realProgress(e),
        enrolledAt: e.createdAt,
        dueDate: e.dueDate ?? undefined,
        attemptsCount: attempts.length,
        latestScore: attempts[0]?.score,
        bestScore: attempts.length ? Math.max(...attempts.map((a) => a.score)) : undefined,
        passScore: quiz?.passScore,
        exam,
        lastAttemptAt: attempts[0]?.attemptedAt,
        passedAt: firstPassedAt(attempts),
        certificateNumber: cert?.certificateNumber,
        certificateIssuedAt: cert?.issuedAt,
        examIntegrity: summarizeIntegrity(eventsByKey.get(key(e.userId, e.courseId)) ?? []),
      };
    });

    const from = query.from ? new Date(query.from) : null;
    const to = query.to ? endOfDay(query.to) : null;
    const rows = allRows
      .filter((r) => !query.department || r.department === query.department)
      .filter((r) => !query.courseId || r.courseId === query.courseId)
      .filter((r) => !query.userId || r.userId === query.userId)
      .filter((r) => {
        const q = query.q?.trim().toLocaleLowerCase("th");
        if (!q) return true;
        return r.employeeName.toLocaleLowerCase("th").includes(q) || (r.email ?? "").toLocaleLowerCase().includes(q);
      })
      .filter((r) => !query.status || r.status === query.status)
      .filter((r) => !query.exam || r.exam === query.exam)
      .filter((r) => {
        if (!from && !to) return true;
        const at = query.dateField === "attempted" ? r.lastAttemptAt : r.enrolledAt;
        if (!at) return false;
        const t = new Date(at).getTime();
        return (!from || t >= from.getTime()) && (!to || t <= to.getTime());
      })
      .sort(
        (a, b) =>
          (a.department ?? "").localeCompare(b.department ?? "", "th") ||
          a.employeeName.localeCompare(b.employeeName, "th") ||
          a.courseTitle.localeCompare(b.courseTitle, "th")
      );

    const rowAttempts = [...new Set(rows.map((r) => key(r.userId, r.courseId)))].flatMap((k) => attemptsByKey.get(k) ?? []);

    // Newly published exams must be selectable before the first employee enrolls.
    // Retain historical enrolled courses too; this changes options, not result rows or KPIs.
    const courseOptions = new Map(allRows.map((r) => [r.courseId, { courseId: r.courseId, title: r.courseTitle }]));
    for (const course of allCourses) {
      if (course.status !== "published" && !courseOptions.has(course.courseId)) continue;
      const title = course.titleTh || course.title || course.courseId;
      courseOptions.set(course.courseId, {
        courseId: course.courseId,
        title: course.code ? `${course.code} — ${title}` : title,
      });
    }

    return {
      rows,
      summary: {
        employees: new Set(rows.map((r) => r.userId)).size,
        enrollments: rows.length,
        passed: rows.filter((r) => r.status === "passed").length,
        inProgress: rows.filter((r) => r.status === "in-progress").length,
        overdue: rows.filter((r) => r.status === "overdue").length,
        examPassed: rows.filter((r) => r.exam === "passed").length,
        examFailed: rows.filter((r) => r.exam === "failed").length,
        // Per-attempt figures (failed retakes included) — same definition as the
        // executive dashboard / reports. See common/exam-metrics.ts.
        attempts: rowAttempts.length,
        attemptsPassed: attemptCounts(rowAttempts).passed,
        attemptsFailed: attemptCounts(rowAttempts).failed,
        attemptPassRate: attemptPassRate(rowAttempts),
      },
      options: {
        departments: [...new Set(allRows.map((r) => r.department).filter((d): d is string => !!d))].sort((a, b) => a.localeCompare(b, "th")),
        employees: [...new Map(allRows.map((r) => [r.userId, { userId: r.userId, name: r.employeeName, email: r.email, department: r.department }])).values()].sort(
          (a, b) => a.name.localeCompare(b.name, "th")
        ),
        courses: [...courseOptions.values()].sort((a, b) =>
          a.title.localeCompare(b.title, "th")
        ),
      },
    };
  }

  async buildWorkbook(query: LearningResultsQueryDto): Promise<ExcelJS.Workbook> {
    const { rows, summary } = await this.getResults(query);
    const wb = new ExcelJS.Workbook();
    wb.creator = "Netka Academy";
    wb.created = new Date();

    const detail = wb.addWorksheet("ผลการเรียนรายบุคคล", { views: [{ state: "frozen", ySplit: 1 }] });
    detail.columns = [
      { header: "ชื่อพนักงาน", key: "employeeName", width: 28 },
      { header: "อีเมล", key: "email", width: 30 },
      { header: "แผนก", key: "department", width: 22 },
      { header: "ตำแหน่ง", key: "position", width: 20 },
      { header: "รหัสคอร์ส", key: "courseCode", width: 14 },
      { header: "คอร์ส", key: "courseTitle", width: 40 },
      { header: "ประเภทการลงทะเบียน", key: "enrollmentType", width: 18 },
      { header: "สถานะการเรียน", key: "status", width: 16 },
      { header: "ความคืบหน้า (%)", key: "progressPercent", width: 14 },
      { header: "วันที่ลงทะเบียน", key: "enrolledAt", width: 16, style: { numFmt: "dd/mm/yyyy" } },
      { header: "กำหนดส่ง", key: "dueDate", width: 14, style: { numFmt: "dd/mm/yyyy" } },
      { header: "จำนวนครั้งที่สอบ", key: "attemptsCount", width: 14 },
      { header: "คะแนนล่าสุด (%)", key: "latestScore", width: 14 },
      { header: "คะแนนสูงสุด (%)", key: "bestScore", width: 14 },
      { header: "เกณฑ์ผ่าน (%)", key: "passScore", width: 12 },
      { header: "ผลสอบ", key: "exam", width: 12 },
      // Excel dates have no timezone; use the same explicit Bangkok text as passedAt.
      { header: "วันที่สอบล่าสุด", key: "lastAttemptAtText", width: 22 },
      { header: "เลขที่ใบรับรอง", key: "certificateNumber", width: 20 },
      { header: "วันที่ออกใบรับรอง", key: "certificateIssuedAt", width: 16, style: { numFmt: "dd/mm/yyyy" } },
      // ต่อท้ายสุดเพื่อไม่ให้คอลัมน์เดิมเลื่อน เป็นข้อความเวลาไทย (Asia/Bangkok) ไม่ใช่ Date
      { header: "วัน-เวลาที่สอบผ่าน", key: "passedAtText", width: 20 },
      // ความเรียบร้อยของการสอบ (จากเหตุการณ์ที่เบราว์เซอร์รายงาน) ต่อท้ายสุดเช่นกัน
      { header: "ผลตรวจการสอบ", key: "integrityLevel", width: 14 },
      { header: "ออกจากหน้าจอ (ครั้ง)", key: "integrityTabs", width: 16 },
      { header: "ออกจากเต็มจอ (ครั้ง)", key: "integrityFs", width: 16 },
      { header: "คัดลอก/จับภาพ (ครั้ง)", key: "integrityCopy", width: 16 },
      { header: "ต่อหลายจอ", key: "integrityMulti", width: 12 },
    ];
    for (const r of rows) {
      detail.addRow({
        ...r,
        lastAttemptAtText: r.lastAttemptAt ? formatDateTimeThai(r.lastAttemptAt) : undefined,
        passedAtText: r.passedAt ? formatDateTimeThai(r.passedAt) : undefined,
        integrityLevel: r.examIntegrity ? INTEGRITY_LABEL[r.examIntegrity.level] : undefined,
        integrityTabs: r.examIntegrity?.tabSwitches,
        integrityFs: r.examIntegrity?.fullscreenExits,
        integrityCopy: r.examIntegrity?.copyAttempts,
        integrityMulti: r.examIntegrity ? (r.examIntegrity.multiScreen ? "พบ" : "ไม่พบ") : undefined,
        dueDate: r.dueDate ? new Date(r.dueDate) : undefined,
        enrollmentType: r.enrollmentType === "assigned" ? `มอบหมาย${r.assignmentType === "mandatory" ? " (บังคับ)" : ""}` : "ลงทะเบียนเอง",
        status: STATUS_LABEL[r.status],
        exam: EXAM_LABEL[r.exam],
        latestScore: r.latestScore === undefined ? undefined : Math.round(r.latestScore * 10) / 10,
        bestScore: r.bestScore === undefined ? undefined : Math.round(r.bestScore * 10) / 10,
      });
    }
    detail.getRow(1).font = { bold: true };
    detail.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: detail.columns.length } };

    const sheet = wb.addWorksheet("สรุป");
    sheet.columns = [
      { header: "รายการ", key: "label", width: 32 },
      { header: "ค่า", key: "value", width: 40 },
    ];
    const courseTitle = query.courseId ? rows.find((r) => r.courseId === query.courseId)?.courseTitle ?? query.courseId : "ทั้งหมด";
    sheet.addRows([
      { label: "วันที่ออกรายงาน", value: new Date().toLocaleString("th-TH", { timeZone: "Asia/Bangkok" }) },
      { label: "ตัวกรอง: แผนก", value: query.department || "ทั้งหมด" },
      { label: "ตัวกรอง: คอร์ส", value: courseTitle },
      {
        label: "ตัวกรอง: พนักงาน",
        value: query.userId ? rows.find((r) => r.userId === query.userId)?.employeeName ?? "-" : query.q ? `ค้นหา "${query.q}"` : "ทั้งหมด",
      },
      { label: "ตัวกรอง: สถานะการเรียน", value: query.status ? STATUS_LABEL[query.status] : "ทั้งหมด" },
      { label: "ตัวกรอง: ผลสอบ", value: query.exam ? EXAM_LABEL[query.exam] : "ทั้งหมด" },
      {
        label: `ตัวกรอง: ช่วงวันที่ (${query.dateField === "attempted" ? "วันที่สอบล่าสุด" : "วันที่ลงทะเบียน"})`,
        value: query.from || query.to ? `${query.from ?? "-"} ถึง ${query.to ?? "-"}` : "ทั้งหมด",
      },
      { label: "จำนวนพนักงาน", value: summary.employees },
      { label: "จำนวนการลงทะเบียน", value: summary.enrollments },
      { label: "เรียนผ่าน", value: summary.passed },
      { label: "กำลังเรียน", value: summary.inProgress },
      { label: "เกินกำหนด", value: summary.overdue },
      { label: "สอบผ่าน", value: summary.examPassed },
      { label: "สอบไม่ผ่าน", value: summary.examFailed },
    ]);
    sheet.getRow(1).font = { bold: true };
    return wb;
  }
}

@Controller("admin/learning-results")
export class LearningReportController {
  constructor(private readonly service: LearningReportService) {}

  @Get()
  @Roles("admin")
  list(@Query() query: LearningResultsQueryDto) {
    return this.service.getResults(query);
  }

  @Get("export")
  @Roles("admin")
  async export(@Query() query: LearningResultsQueryDto, @Res() res: Response) {
    const wb = await this.service.buildWorkbook(query);
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="learning-results-${stamp}.xlsx"`);
    await wb.xlsx.write(res);
    res.end();
  }
}

@Controller("admin/skill-assessments")
export class SkillAssessmentController {
  constructor(private readonly service: SkillAssessmentService) {}

  private query(courseId?: string, from?: string, to?: string, search?: string, result?: "passed" | "failed", skillStatus?: any): SkillAssessmentQuery {
    if (!courseId) throw new BadRequestException("courseId is required");
    return { courseId, from, to, search, result, skillStatus };
  }

  @Get("courses")
  @Roles("admin")
  courses() {
    return this.service.listCourses();
  }

  @Get()
  @Roles("admin")
  list(@Query("courseId") courseId?: string, @Query("from") from?: string, @Query("to") to?: string, @Query("search") search?: string, @Query("result") result?: "passed" | "failed", @Query("skillStatus") skillStatus?: any) {
    return this.service.getReport(this.query(courseId, from, to, search, result, skillStatus));
  }

  @Get("export")
  @Roles("admin")
  async export(@Res() res: Response, @Query("courseId") courseId?: string, @Query("from") from?: string, @Query("to") to?: string, @Query("search") search?: string, @Query("result") result?: "passed" | "failed", @Query("skillStatus") skillStatus?: any) {
    const workbook = await this.service.buildWorkbook(this.query(courseId, from, to, search, result, skillStatus));
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="skill-assessment-${courseId}.xlsx"`);
    await workbook.xlsx.write(res);
    res.end();
  }
}

@Module({
  imports: [
    TypeOrmModule.forFeature([Enrollment, QuizAttempt, Quiz, Certificate, Chapter, Lesson, LessonProgress, QuizAttemptEvent]),
    CoursesModule,
    DepartmentModule,
    KeycloakAdminModule,
  ],
  controllers: [LearningReportController, SkillAssessmentController],
  providers: [LearningReportService, SkillAssessmentService],
})
export class LearningReportModule {}
