import { Controller, Get, Injectable, Module, Query, Res } from "@nestjs/common";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Response } from "express";
import { Repository } from "typeorm";
import { IsIn, IsOptional, IsString } from "class-validator";
import ExcelJS = require("exceljs");
import { Roles } from "../auth/roles.guard";
import { Enrollment } from "../enrollments/enrollment.entity";
import { QuizAttempt } from "../quiz/quiz-attempt.entity";
import { Quiz } from "../quiz/quiz.entity";
import { Certificate } from "../certificates/certificate.entity";
import { Chapter } from "../content/chapter.entity";
import { Lesson } from "../content/lesson.entity";
import { LessonProgress } from "../content/lesson-progress.entity";
import { LearningTimeDaily } from "../content/learning-time-daily.entity";
import { UserPresence } from "../presence/user-presence.entity";
import { CoursesModule, CoursesService } from "../courses/courses.module";
import { DepartmentModule } from "../department/department.module";
import { DepartmentService } from "../department/department.service";
import { KeycloakAdminModule } from "../common/keycloak/keycloak-admin.module";
import { KeycloakAdminClient, KeycloakUser, displayName } from "../common/keycloak/keycloak-admin.client";
import { EXCLUDED_ANALYTICS_USER_IDS } from "../common/excluded-analytics-users";
import { attemptPassRate, firstAttemptPassRate } from "../common/exam-metrics";
import { activeLearnerIds } from "../common/active-learners";
import { bangkokDateKey, daysUntilDueBangkok } from "../common/due-status";

const DATE_RANGES = ["last-month", "last-quarter", "last-year", "all"] as const;
type DateRange = (typeof DATE_RANGES)[number];
const RANGE_DAYS: Record<Exclude<DateRange, "all">, number> = { "last-month": 30, "last-quarter": 90, "last-year": 365 };
const DAY_MS = 86_400_000;
// No lesson/exam/learning-time activity for this long = "หยุดเรียน".
export const STALL_DAYS = 14;
// Mandatory work due within this many days counts as "ใกล้ครบกำหนด".
export const DUE_SOON_DAYS = 7;
const TREND_MONTHS = 12;
const NO_DEPARTMENT = "ไม่ระบุแผนก";

export class AdminAnalyticsQueryDto {
  @IsOptional() @IsIn(DATE_RANGES) dateRange?: DateRange;
  @IsOptional() @IsString() department?: string;
}

export interface Kpi {
  value: number;
  previous: number | null;
}

export type ComplianceStatus = "passed" | "overdue" | "due-soon" | "in-progress" | "not-started";
export type ActivityStatus = "active" | "stalled" | "not-started" | "completed" | "no-enrollment";

export interface ComplianceItem {
  userId: string;
  name: string;
  department: string;
  courseId: string;
  courseTitle: string;
  mandatory: boolean;
  dueDate?: string;
  daysLeft: number | null;
  status: ComplianceStatus;
  progressPercent: number;
  lastActivityAt?: Date;
}

export interface ChapterFunnel {
  chapterId: string;
  title: string;
  order: number;
  lessons: number;
  started: number;
  completed: number;
}

export interface CourseQualityRow {
  courseId: string;
  code?: string;
  title: string;
  tag?: string;
  status: string;
  learners: number;
  inProgress: number;
  passed: number;
  stalled: number;
  completionRate: number | null;
  examTakers: number;
  attempts: number;
  passRate: number | null;
  firstAttemptPassRate: number | null;
  avgScore: number | null;
  passScore?: number;
  chapters: ChapterFunnel[];
  biggestDropChapter?: string;
  flags: string[];
}

export interface WeakSkill {
  courseId: string;
  courseTitle: string;
  skill: string;
  subSkill: string;
  answered: number;
  wrong: number;
  wrongRate: number;
}

export interface PersonRow {
  userId: string;
  name: string;
  email?: string;
  department: string;
  position?: string;
  enrolled: number;
  inProgress: number;
  passed: number;
  overdue: number;
  requiredOutstanding: number;
  examAttempts: number;
  avgScore: number | null;
  learningHours: number;
  lastActivityAt?: Date;
  lastSeenAt?: Date;
  activity: ActivityStatus;
}

export interface AdminAnalytics {
  generatedAt: Date;
  dateRange: DateRange;
  department?: string;
  period: { from: Date | null; to: Date };
  options: { departments: string[] };
  overview: {
    kpis: {
      employees: Kpi;
      activeLearners: Kpi;
      enrollments: Kpi;
      completions: Kpi;
      examAttempts: Kpi;
      examPassRate: Kpi;
      avgScore: Kpi;
      learningHours: Kpi;
      certificates: Kpi;
    };
    monthly: {
      month: string;
      enrollments: number;
      completions: number;
      examAttempts: number;
      examPasses: number;
      activeLearners: number;
      learningHours: number;
    }[];
    activityMix: Record<ActivityStatus, number>;
  };
  compliance: {
    summary: { required: number; passed: number; inProgress: number; notStarted: number; overdue: number; dueSoon: number; rate: number | null };
    departments: { department: string; employees: number; required: number; passed: number; outstanding: number; overdue: number; notStarted: number; rate: number | null }[];
    courses: { courseId: string; title: string; required: number; passed: number; overdue: number; rate: number | null }[];
    items: ComplianceItem[];
  };
  courses: { rows: CourseQualityRow[]; weakSkills: WeakSkill[]; zeroLearnerCount: number };
  people: { rows: PersonRow[] };
}

const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 1000) / 10 : null);
const round1 = (n: number) => Math.round(n * 10) / 10;
const avg = (xs: number[]) => (xs.length ? round1(xs.reduce((s, x) => s + x, 0) / xs.length) : null);
const maxDate = (...ds: (Date | undefined | null)[]) =>
  ds.reduce<Date | undefined>((m, d) => (d && (!m || d > m) ? d : m), undefined);
const inWindow = (d: Date | undefined | null, from: Date | null, to: Date) => !!d && (!from || d >= from) && d < to;

export const COMPLIANCE_LABEL: Record<ComplianceStatus, string> = {
  passed: "ผ่านแล้ว",
  overdue: "เกินกำหนด",
  "due-soon": "ใกล้ครบกำหนด",
  "in-progress": "กำลังเรียน",
  "not-started": "ยังไม่เริ่ม",
};
export const ACTIVITY_LABEL: Record<ActivityStatus, string> = {
  active: "กำลังเรียนอยู่",
  stalled: `หยุดเรียน > ${STALL_DAYS} วัน`,
  "not-started": "ลงทะเบียนแต่ยังไม่เริ่ม",
  completed: "เรียนครบแล้ว",
  "no-enrollment": "ยังไม่มีรายวิชา",
};

/**
 * One payload behind the admin/executive "รายงาน / Analytics" page:
 * overview + monthly trends, assigned/mandatory compliance, course & exam
 * quality, and a per-person activity table. Everything is computed from
 * real rows (no estimates); the population is enabled Keycloak accounts
 * minus EXCLUDED_ANALYTICS_USER_IDS, so people with no department yet are
 * still counted (as "ไม่ระบุแผนก") instead of silently disappearing.
 *
 * "Required" follows the executive dashboard's definition — an enrollment
 * with type "assigned" — so compliance numbers here and there agree.
 */
@Injectable()
export class AdminAnalyticsService {
  constructor(
    @InjectRepository(Enrollment) private enrollmentRepo: Repository<Enrollment>,
    @InjectRepository(QuizAttempt) private attemptRepo: Repository<QuizAttempt>,
    @InjectRepository(Quiz) private quizRepo: Repository<Quiz>,
    @InjectRepository(Certificate) private certificateRepo: Repository<Certificate>,
    @InjectRepository(Chapter) private chapterRepo: Repository<Chapter>,
    @InjectRepository(Lesson) private lessonRepo: Repository<Lesson>,
    @InjectRepository(LessonProgress) private lessonProgressRepo: Repository<LessonProgress>,
    @InjectRepository(LearningTimeDaily) private learningTimeRepo: Repository<LearningTimeDaily>,
    @InjectRepository(UserPresence) private presenceRepo: Repository<UserPresence>,
    private courses: CoursesService,
    private departments: DepartmentService,
    private keycloakAdmin: KeycloakAdminClient
  ) {}

  async getAnalytics(query: AdminAnalyticsQueryDto, now = new Date()): Promise<AdminAnalytics> {
    const dateRange: DateRange = query.dateRange ?? "last-quarter";
    const [rawEnrollments, rawAttempts, quizzes, rawCerts, chapters, lessons, rawProgress, rawTime, rawPresence, allCourses, userDepts, kcUsers] =
      await Promise.all([
        this.enrollmentRepo.find(),
        this.attemptRepo.find({ order: { attemptedAt: "ASC" } }),
        this.quizRepo.find(),
        this.certificateRepo.find(),
        this.chapterRepo.find(),
        this.lessonRepo.find(),
        this.lessonProgressRepo.find(),
        this.learningTimeRepo.find(),
        this.presenceRepo.find(),
        this.courses.listAll(),
        this.departments.listAllUserDepartments(),
        this.keycloakAdmin.listAllUsers().catch((): KeycloakUser[] => []),
      ]);

    // ---- population -------------------------------------------------------
    const deptByUser = new Map(userDepts.map((u) => [u.userId, u]));
    const kcById = new Map(kcUsers.map((u) => [u.id, u]));
    // Keycloak is the directory; only if it's unreachable fall back to
    // everyone we have learning/department data for, so an outage doesn't
    // blank the report.
    const baseIds =
      kcUsers.length > 0
        ? kcUsers.filter((u) => u.enabled !== false).map((u) => u.id)
        : [...new Set([...userDepts.map((u) => u.userId), ...rawEnrollments.map((e) => e.userId)])];
    const deptOf = (userId: string) => deptByUser.get(userId)?.department ?? NO_DEPARTMENT;
    const everyone = baseIds.filter((id) => !EXCLUDED_ANALYTICS_USER_IDS.has(id));
    const departmentOptions = [...new Set(everyone.map(deptOf))].sort((a, b) => a.localeCompare(b, "th"));
    const population = new Set(everyone.filter((id) => !query.department || deptOf(id) === query.department));
    const inPop = <T extends { userId: string }>(rows: T[]) => rows.filter((r) => population.has(r.userId));

    const enrollments = inPop(rawEnrollments).filter((e) => e.status !== "withdrawn");
    const attempts = inPop(rawAttempts);
    const certs = inPop(rawCerts).filter((c) => !c.revoked);
    const progress = inPop(rawProgress);
    const learningTime = inPop(rawTime);
    const presenceByUser = new Map(inPop(rawPresence).map((p) => [p.userId, p.lastSeenAt]));

    const courseById = new Map(allCourses.map((c) => [c.courseId, c]));
    const courseTitle = (id: string) => {
      const c = courseById.get(id) as { title?: string; titleTh?: string } | undefined;
      return c?.titleTh || c?.title || id;
    };
    const quizByCourse = new Map(quizzes.map((q) => [q.courseId, q]));
    const nameOf = (userId: string, fallback?: string) => {
      const kc = kcById.get(userId);
      return kc ? displayName(kc) : fallback || "(ไม่พบชื่อ)";
    };
    const key = (u: string, c: string) => `${u}::${c}`;

    // ---- per user×course activity ------------------------------------------
    const lastLearnByKey = new Map<string, Date>();
    const lastLearnByUser = new Map<string, Date>();
    const touch = (u: string, c: string | null, at: Date) => {
      if (c) lastLearnByKey.set(key(u, c), maxDate(lastLearnByKey.get(key(u, c)), at)!);
      lastLearnByUser.set(u, maxDate(lastLearnByUser.get(u), at)!);
    };
    for (const p of progress) touch(p.userId, p.courseId, p.completedAt);
    for (const a of attempts) touch(a.userId, a.courseId, a.attemptedAt);
    for (const t of learningTime) if (t.seconds > 0) touch(t.userId, null, t.updatedAt);
    const attemptsByKey = new Map<string, QuizAttempt[]>();
    for (const a of attempts) {
      const k = key(a.userId, a.courseId);
      (attemptsByKey.get(k) ?? attemptsByKey.set(k, []).get(k)!).push(a);
    }
    const lessonsDoneByKey = new Map<string, number>();
    for (const p of progress) lessonsDoneByKey.set(key(p.userId, p.courseId), (lessonsDoneByKey.get(key(p.userId, p.courseId)) ?? 0) + 1);
    // When an enrollment became "passed": first passing attempt, else the
    // certificate, else the row's last update (manual/no-quiz completion).
    const certByKey = new Map(certs.map((c) => [key(c.userId, c.courseId), c.issuedAt]));
    const passedAt = (e: Enrollment) =>
      attemptsByKey.get(key(e.userId, e.courseId))?.find((a) => a.passed)?.attemptedAt ?? certByKey.get(key(e.userId, e.courseId)) ?? e.updatedAt;
    const stallCutoff = new Date(now.getTime() - STALL_DAYS * DAY_MS);
    const hasStarted = (e: Enrollment) =>
      (e.progressPercent ?? 0) > 0 || lessonsDoneByKey.has(key(e.userId, e.courseId)) || attemptsByKey.has(key(e.userId, e.courseId));
    const isStalled = (e: Enrollment) => {
      if (e.status === "passed") return false;
      const last = lastLearnByKey.get(key(e.userId, e.courseId)) ?? e.createdAt;
      return last < stallCutoff;
    };

    // ---- 1. overview --------------------------------------------------------
    const to = now;
    const from = dateRange === "all" ? null : new Date(now.getTime() - RANGE_DAYS[dateRange] * DAY_MS);
    const prevFrom = from ? new Date(from.getTime() - (to.getTime() - from.getTime())) : null;
    const scalars = (f: Date | null, t: Date) => {
      const att = attempts.filter((a) => inWindow(a.attemptedAt, f, t));
      const passedEnr = enrollments.filter((e) => e.status === "passed" && inWindow(passedAt(e), f, t));
      const secs = learningTime.filter((x) => inWindow(new Date(`${x.learningDate}T12:00:00+07:00`), f, t));
      // shared with the executive dashboard so both show the same number
      const active = activeLearnerIds({ attempts, lessonCompletions: progress, learningTime }, f, t);
      return {
        activeLearners: active.size,
        enrollments: enrollments.filter((e) => inWindow(e.createdAt, f, t)).length,
        completions: passedEnr.length,
        examAttempts: att.length,
        examPassRate: attemptPassRate(att) ?? 0,
        avgScore: avg(att.map((a) => a.score)) ?? 0,
        learningHours: round1(secs.reduce((s, x) => s + x.seconds, 0) / 3600),
        certificates: certs.filter((c) => inWindow(c.issuedAt, f, t)).length,
      };
    };
    const cur = scalars(from, to);
    const prev = prevFrom && from ? scalars(prevFrom, from) : null;
    const kpi = (k: keyof typeof cur): Kpi => ({ value: cur[k], previous: prev ? prev[k] : null });

    const monthKeys: string[] = [];
    const nowKey = bangkokDateKey(now).slice(0, 7);
    {
      let [y, m] = nowKey.split("-").map(Number);
      for (let i = 0; i < TREND_MONTHS; i++) {
        monthKeys.unshift(`${y}-${String(m).padStart(2, "0")}`);
        m -= 1;
        if (m === 0) { m = 12; y -= 1; }
      }
    }
    const monthOf = (d: Date) => bangkokDateKey(d).slice(0, 7);
    const monthly = monthKeys.map((month) => {
      const att = attempts.filter((a) => monthOf(a.attemptedAt) === month);
      const secs = learningTime.filter((x) => x.learningDate.slice(0, 7) === month);
      return {
        month,
        enrollments: enrollments.filter((e) => monthOf(e.createdAt) === month).length,
        completions: enrollments.filter((e) => e.status === "passed" && monthOf(passedAt(e)) === month).length,
        examAttempts: att.length,
        examPasses: att.filter((a) => a.passed).length,
        activeLearners: new Set([
          ...att.map((a) => a.userId),
          ...progress.filter((p) => monthOf(p.completedAt) === month).map((p) => p.userId),
          ...secs.filter((x) => x.seconds > 0).map((x) => x.userId),
        ]).size,
        learningHours: round1(secs.reduce((s, x) => s + x.seconds, 0) / 3600),
      };
    });

    // ---- 2. compliance ------------------------------------------------------
    const required = enrollments.filter((e) => e.type === "assigned");
    const complianceStatus = (e: Enrollment): { status: ComplianceStatus; daysLeft: number | null } => {
      const daysLeft = e.dueDate ? daysUntilDueBangkok(e.dueDate, now) : null;
      if (e.status === "passed") return { status: "passed", daysLeft };
      if (e.status === "overdue" || (daysLeft !== null && daysLeft < 0)) return { status: "overdue", daysLeft };
      if (daysLeft !== null && daysLeft <= DUE_SOON_DAYS) return { status: "due-soon", daysLeft };
      return { status: hasStarted(e) ? "in-progress" : "not-started", daysLeft };
    };
    const items: ComplianceItem[] = required.map((e) => {
      const { status, daysLeft } = complianceStatus(e);
      return {
        userId: e.userId,
        name: nameOf(e.userId, e.userDisplayName),
        department: deptOf(e.userId),
        courseId: e.courseId,
        courseTitle: courseTitle(e.courseId),
        mandatory: e.assignmentType === "mandatory",
        dueDate: e.dueDate ?? undefined,
        daysLeft,
        status,
        progressPercent: e.status === "passed" ? 100 : e.progressPercent ?? 0,
        lastActivityAt: lastLearnByKey.get(key(e.userId, e.courseId)),
      };
    });
    const count = (xs: ComplianceItem[], s: ComplianceStatus) => xs.filter((x) => x.status === s).length;
    const deptNames = [...new Set([...population].map(deptOf))];
    const complianceDepartments = deptNames
      .map((department) => {
        const xs = items.filter((x) => x.department === department);
        const passed = count(xs, "passed");
        return {
          department,
          employees: [...population].filter((u) => deptOf(u) === department).length,
          required: xs.length,
          passed,
          outstanding: xs.length - passed,
          overdue: count(xs, "overdue"),
          notStarted: count(xs, "not-started"),
          rate: pct(passed, xs.length),
        };
      })
      .sort((a, b) => (a.rate ?? 101) - (b.rate ?? 101) || b.overdue - a.overdue || a.department.localeCompare(b.department, "th"));
    const complianceCourses = [...new Set(items.map((x) => x.courseId))]
      .map((courseId) => {
        const xs = items.filter((x) => x.courseId === courseId);
        const passed = count(xs, "passed");
        return { courseId, title: courseTitle(courseId), required: xs.length, passed, overdue: count(xs, "overdue"), rate: pct(passed, xs.length) };
      })
      .sort((a, b) => (a.rate ?? 101) - (b.rate ?? 101) || b.required - a.required);
    const STATUS_ORDER: ComplianceStatus[] = ["overdue", "due-soon", "not-started", "in-progress", "passed"];
    const outstandingItems = items
      .filter((x) => x.status !== "passed")
      .sort(
        (a, b) =>
          STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) ||
          (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999) ||
          a.name.localeCompare(b.name, "th")
      );

    // ---- 3. course & exam quality ----------------------------------------
    const lessonsByChapter = new Map<string, number>();
    for (const l of lessons) lessonsByChapter.set(l.chapterId, (lessonsByChapter.get(l.chapterId) ?? 0) + 1);
    const progressByChapter = new Map<string, Map<string, number>>();
    for (const p of progress) {
      const m = progressByChapter.get(p.chapterId) ?? progressByChapter.set(p.chapterId, new Map()).get(p.chapterId)!;
      m.set(p.userId, (m.get(p.userId) ?? 0) + 1);
    }
    const chaptersByCourse = new Map<string, Chapter[]>();
    for (const c of chapters) (chaptersByCourse.get(c.courseId) ?? chaptersByCourse.set(c.courseId, []).get(c.courseId)!).push(c);
    const enrByCourse = new Map<string, Enrollment[]>();
    for (const e of enrollments) (enrByCourse.get(e.courseId) ?? enrByCourse.set(e.courseId, []).get(e.courseId)!).push(e);
    const periodAttempts = attempts.filter((a) => inWindow(a.attemptedAt, from, to));
    const courseIds = new Set([
      ...allCourses.filter((c) => c.status === "published").map((c) => c.courseId),
      ...enrollments.map((e) => e.courseId),
    ]);
    const courseRows: CourseQualityRow[] = [...courseIds].map((courseId) => {
      const c = courseById.get(courseId);
      const enr = enrByCourse.get(courseId) ?? [];
      const learnerIds = new Set(enr.map((e) => e.userId));
      const att = periodAttempts.filter((a) => a.courseId === courseId);
      const takers = new Set(att.map((a) => a.userId));
      // first attempt ever per learner, counted when it falls in the period
      const firsts = [...takers]
        .map((u) => attemptsByKey.get(key(u, courseId))?.[0])
        .filter((a): a is QuizAttempt => !!a && inWindow(a.attemptedAt, from, to));
      const passed = enr.filter((e) => e.status === "passed").length;
      const funnel: ChapterFunnel[] = (chaptersByCourse.get(courseId) ?? [])
        .sort((a, b) => a.order - b.order)
        .map((ch) => {
          const total = lessonsByChapter.get(ch.chapterId) ?? 0;
          const done = progressByChapter.get(ch.chapterId) ?? new Map<string, number>();
          let started = 0;
          let completed = 0;
          for (const [u, n] of done) {
            if (!learnerIds.has(u)) continue;
            started += 1;
            if (total > 0 && n >= total) completed += 1;
          }
          return { chapterId: ch.chapterId, title: ch.title, order: ch.order, lessons: total, started, completed };
        });
      let biggestDrop: { title: string; drop: number } | undefined;
      let prevReach = learnerIds.size;
      for (const ch of funnel) {
        const drop = prevReach - ch.started;
        if (drop > 0 && (!biggestDrop || drop > biggestDrop.drop)) biggestDrop = { title: ch.title, drop };
        prevReach = ch.completed;
      }
      const passRate = attemptPassRate(att);
      const completionRate = pct(passed, enr.length);
      const stalled = enr.filter(isStalled).length;
      const flags: string[] = [];
      if (enr.length === 0) flags.push("ยังไม่มีผู้เรียน");
      if (c?.status === "published" && !quizByCourse.get(courseId)) flags.push("ไม่มีแบบทดสอบ");
      if (att.length >= 5 && passRate !== null && passRate < 50) flags.push("อัตราสอบผ่านต่ำ");
      if (att.length >= 5 && passRate !== null && passRate >= 95) flags.push("ข้อสอบอาจง่ายเกินไป");
      if (enr.length >= 3 && stalled / enr.length >= 0.5) flags.push("ผู้เรียนค้างเกินครึ่ง");
      return {
        courseId,
        code: c?.code,
        title: courseTitle(courseId),
        tag: c?.tag,
        status: c?.status ?? "unknown",
        learners: learnerIds.size,
        inProgress: enr.length - passed,
        passed,
        stalled,
        completionRate,
        examTakers: takers.size,
        attempts: att.length,
        passRate,
        firstAttemptPassRate: firstAttemptPassRate(firsts),
        avgScore: avg(att.map((a) => a.score)),
        passScore: quizByCourse.get(courseId)?.passScore,
        chapters: funnel,
        biggestDropChapter: biggestDrop?.title,
        flags,
      };
    });
    courseRows.sort((a, b) => b.flags.length - a.flags.length || b.learners - a.learners || a.title.localeCompare(b.title, "th"));

    // Most-missed topics: per-question choices aren't stored, but every
    // attempt keeps a correct/incorrect breakdown for skill-tagged questions.
    const skillAgg = new Map<string, WeakSkill>();
    for (const a of periodAttempts) {
      for (const s of a.skillBreakdown ?? []) {
        const k = `${a.courseId}::${s.skill}::${s.subSkill}`;
        const row =
          skillAgg.get(k) ??
          skillAgg
            .set(k, { courseId: a.courseId, courseTitle: courseTitle(a.courseId), skill: s.skill, subSkill: s.subSkill, answered: 0, wrong: 0, wrongRate: 0 })
            .get(k)!;
        row.answered += 1;
        if (!s.correct) row.wrong += 1;
      }
    }
    const weakSkills = [...skillAgg.values()]
      .filter((s) => s.answered >= 5)
      .map((s) => ({ ...s, wrongRate: round1((s.wrong / s.answered) * 100) }))
      .filter((s) => s.wrong > 0)
      .sort((a, b) => b.wrongRate - a.wrongRate || b.answered - a.answered)
      .slice(0, 30);

    // ---- 4. people --------------------------------------------------------
    const enrByUser = new Map<string, Enrollment[]>();
    for (const e of enrollments) (enrByUser.get(e.userId) ?? enrByUser.set(e.userId, []).get(e.userId)!).push(e);
    const people: PersonRow[] = [...population].map((userId) => {
      const enr = enrByUser.get(userId) ?? [];
      const passed = enr.filter((e) => e.status === "passed").length;
      const open = enr.filter((e) => e.status !== "passed");
      const myAtt = periodAttempts.filter((a) => a.userId === userId);
      const secs = learningTime.filter((x) => x.userId === userId && inWindow(new Date(`${x.learningDate}T12:00:00+07:00`), from, to));
      const lastLearn = lastLearnByUser.get(userId);
      let activity: ActivityStatus;
      if (enr.length === 0) activity = "no-enrollment";
      else if (open.length === 0) activity = "completed";
      else if (lastLearn && lastLearn >= stallCutoff) activity = "active";
      else if (!lastLearn && !open.some(hasStarted)) activity = "not-started";
      else activity = "stalled";
      const kc = kcById.get(userId);
      return {
        userId,
        name: nameOf(userId, enr[0]?.userDisplayName),
        email: kc?.email,
        department: deptOf(userId),
        position: deptByUser.get(userId)?.position ?? undefined,
        enrolled: enr.length,
        inProgress: open.length,
        passed,
        overdue: items.filter((x) => x.userId === userId && x.status === "overdue").length,
        requiredOutstanding: items.filter((x) => x.userId === userId && x.status !== "passed").length,
        examAttempts: myAtt.length,
        avgScore: avg(myAtt.map((a) => a.score)),
        learningHours: round1(secs.reduce((s, x) => s + x.seconds, 0) / 3600),
        lastActivityAt: lastLearn,
        lastSeenAt: presenceByUser.get(userId),
        activity,
      };
    });
    people.sort((a, b) => a.department.localeCompare(b.department, "th") || a.name.localeCompare(b.name, "th"));
    const activityMix = { active: 0, stalled: 0, "not-started": 0, completed: 0, "no-enrollment": 0 } as Record<ActivityStatus, number>;
    for (const p of people) activityMix[p.activity] += 1;

    return {
      generatedAt: now,
      dateRange,
      department: query.department,
      period: { from, to },
      options: { departments: departmentOptions },
      overview: {
        kpis: {
          employees: { value: population.size, previous: null },
          activeLearners: kpi("activeLearners"),
          enrollments: kpi("enrollments"),
          completions: kpi("completions"),
          examAttempts: kpi("examAttempts"),
          examPassRate: kpi("examPassRate"),
          avgScore: kpi("avgScore"),
          learningHours: kpi("learningHours"),
          certificates: kpi("certificates"),
        },
        monthly,
        activityMix,
      },
      compliance: {
        summary: {
          required: items.length,
          passed: count(items, "passed"),
          inProgress: count(items, "in-progress"),
          notStarted: count(items, "not-started"),
          overdue: count(items, "overdue"),
          dueSoon: count(items, "due-soon"),
          rate: pct(count(items, "passed"), items.length),
        },
        departments: complianceDepartments,
        courses: complianceCourses,
        items: outstandingItems,
      },
      courses: { rows: courseRows, weakSkills, zeroLearnerCount: courseRows.filter((r) => r.learners === 0).length },
      people: { rows: people },
    };
  }

  async buildWorkbook(query: AdminAnalyticsQueryDto): Promise<ExcelJS.Workbook> {
    const data = await this.getAnalytics(query);
    const wb = new ExcelJS.Workbook();
    wb.creator = "Netka Academy";
    wb.created = new Date();
    const sheet = (name: string, columns: Partial<ExcelJS.Column>[], rows: Record<string, unknown>[]) => {
      const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
      ws.columns = columns;
      ws.addRows(rows);
      ws.getRow(1).font = { bold: true };
      ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
      return ws;
    };
    const dt = { numFmt: "dd/mm/yyyy hh:mm" };
    const k = data.overview.kpis;
    const RANGE_LABEL: Record<DateRange, string> = { "last-month": "30 วันล่าสุด", "last-quarter": "90 วันล่าสุด", "last-year": "365 วันล่าสุด", all: "ทั้งหมด" };

    sheet(
      "สรุป",
      [
        { header: "ตัวชี้วัด", key: "label", width: 36 },
        { header: "ช่วงนี้", key: "value", width: 16 },
        { header: "ช่วงก่อนหน้า", key: "previous", width: 16 },
      ],
      [
        { label: "วันที่ออกรายงาน", value: data.generatedAt.toLocaleString("th-TH", { timeZone: "Asia/Bangkok" }) },
        { label: "ช่วงเวลา", value: RANGE_LABEL[data.dateRange] },
        { label: "แผนก", value: data.department || "ทั้งหมด" },
        { label: "พนักงานทั้งหมด", value: k.employees.value },
        { label: "ผู้เรียนที่มีกิจกรรม", ...k.activeLearners },
        { label: "ลงทะเบียนใหม่", ...k.enrollments },
        { label: "เรียนจบ", ...k.completions },
        { label: "ครั้งที่สอบ", ...k.examAttempts },
        { label: "อัตราสอบผ่าน (%)", ...k.examPassRate },
        { label: "คะแนนเฉลี่ย (%)", ...k.avgScore },
        { label: "เวลาเรียนจริง (ชม.)", ...k.learningHours },
        { label: "ใบประกาศที่ออก", ...k.certificates },
        { label: "อัตราผ่านวิชาที่มอบหมาย (%)", value: data.compliance.summary.rate },
        { label: "งานมอบหมายเกินกำหนด", value: data.compliance.summary.overdue },
        ...Object.entries(data.overview.activityMix).map(([s, n]) => ({ label: `พนักงาน: ${ACTIVITY_LABEL[s as ActivityStatus]}`, value: n })),
      ]
    );
    sheet(
      "แนวโน้มรายเดือน",
      [
        { header: "เดือน", key: "month", width: 12 },
        { header: "ลงทะเบียน", key: "enrollments", width: 12 },
        { header: "เรียนจบ", key: "completions", width: 12 },
        { header: "ครั้งที่สอบ", key: "examAttempts", width: 12 },
        { header: "สอบผ่าน", key: "examPasses", width: 12 },
        { header: "ผู้เรียนที่มีกิจกรรม", key: "activeLearners", width: 18 },
        { header: "เวลาเรียนจริง (ชม.)", key: "learningHours", width: 16 },
      ],
      data.overview.monthly
    );
    sheet(
      "Compliance แผนก",
      [
        { header: "แผนก", key: "department", width: 24 },
        { header: "พนักงาน", key: "employees", width: 10 },
        { header: "วิชาที่มอบหมาย", key: "required", width: 14 },
        { header: "ผ่านแล้ว", key: "passed", width: 10 },
        { header: "ค้าง", key: "outstanding", width: 10 },
        { header: "เกินกำหนด", key: "overdue", width: 12 },
        { header: "ยังไม่เริ่ม", key: "notStarted", width: 12 },
        { header: "อัตราผ่าน (%)", key: "rate", width: 12 },
      ],
      data.compliance.departments
    );
    sheet(
      "งานมอบหมายที่ค้าง",
      [
        { header: "ชื่อ", key: "name", width: 26 },
        { header: "แผนก", key: "department", width: 22 },
        { header: "คอร์ส", key: "courseTitle", width: 40 },
        { header: "บังคับ", key: "mandatory", width: 8 },
        { header: "สถานะ", key: "status", width: 16 },
        { header: "กำหนดส่ง", key: "dueDate", width: 12 },
        { header: "เหลือ (วัน)", key: "daysLeft", width: 10 },
        { header: "ความคืบหน้า (%)", key: "progressPercent", width: 14 },
        { header: "เรียนล่าสุด", key: "lastActivityAt", width: 18, style: dt },
      ],
      data.compliance.items.map((x) => ({ ...x, mandatory: x.mandatory ? "ใช่" : "", status: COMPLIANCE_LABEL[x.status] }))
    );
    sheet(
      "คุณภาพรายวิชา",
      [
        { header: "รหัส", key: "code", width: 12 },
        { header: "คอร์ส", key: "title", width: 40 },
        { header: "สถานะคอร์ส", key: "status", width: 12 },
        { header: "ผู้เรียน", key: "learners", width: 10 },
        { header: "จบแล้ว", key: "passed", width: 10 },
        { header: "ค้างเรียน", key: "stalled", width: 10 },
        { header: "อัตราจบ (%)", key: "completionRate", width: 12 },
        { header: "ผู้สอบ", key: "examTakers", width: 10 },
        { header: "ครั้งที่สอบ", key: "attempts", width: 10 },
        { header: "อัตราสอบผ่าน (%)", key: "passRate", width: 14 },
        { header: "ผ่านครั้งแรก (%)", key: "firstAttemptPassRate", width: 14 },
        { header: "คะแนนเฉลี่ย (%)", key: "avgScore", width: 14 },
        { header: "เกณฑ์ผ่าน (%)", key: "passScore", width: 12 },
        { header: "บทที่คนหลุดมากสุด", key: "biggestDropChapter", width: 32 },
        { header: "ข้อสังเกต", key: "flags", width: 40 },
      ],
      data.courses.rows.map((r) => ({ ...r, flags: r.flags.join(", ") }))
    );
    sheet(
      "หัวข้อที่ตอบผิดบ่อย",
      [
        { header: "คอร์ส", key: "courseTitle", width: 40 },
        { header: "ทักษะ", key: "skill", width: 28 },
        { header: "หัวข้อย่อย", key: "subSkill", width: 28 },
        { header: "ตอบทั้งหมด", key: "answered", width: 12 },
        { header: "ตอบผิด", key: "wrong", width: 10 },
        { header: "ผิด (%)", key: "wrongRate", width: 10 },
      ],
      data.courses.weakSkills as unknown as Record<string, unknown>[]
    );
    sheet(
      "รายบุคคล",
      [
        { header: "ชื่อ", key: "name", width: 26 },
        { header: "อีเมล", key: "email", width: 30 },
        { header: "แผนก", key: "department", width: 22 },
        { header: "ตำแหน่ง", key: "position", width: 18 },
        { header: "สถานะการเรียน", key: "activity", width: 22 },
        { header: "ลงทะเบียน", key: "enrolled", width: 10 },
        { header: "กำลังเรียน", key: "inProgress", width: 10 },
        { header: "จบแล้ว", key: "passed", width: 10 },
        { header: "มอบหมายที่ค้าง", key: "requiredOutstanding", width: 14 },
        { header: "เกินกำหนด", key: "overdue", width: 10 },
        { header: "ครั้งที่สอบ (ช่วงนี้)", key: "examAttempts", width: 16 },
        { header: "คะแนนเฉลี่ย (%)", key: "avgScore", width: 14 },
        { header: "เวลาเรียนจริง (ชม.) ช่วงนี้", key: "learningHours", width: 20 },
        { header: "เรียนล่าสุด", key: "lastActivityAt", width: 18, style: dt },
        { header: "เข้าระบบล่าสุด", key: "lastSeenAt", width: 18, style: dt },
      ],
      data.people.rows.map((p) => ({ ...p, activity: ACTIVITY_LABEL[p.activity] }))
    );
    return wb;
  }
}

@Controller("admin/analytics")
export class AdminAnalyticsController {
  constructor(private readonly service: AdminAnalyticsService) {}

  // Same audience as the page it backs: /admin/reports and /executive/reports.
  @Get()
  @Roles("executive", "admin")
  get(@Query() query: AdminAnalyticsQueryDto) {
    return this.service.getAnalytics(query);
  }

  @Get("export")
  @Roles("executive", "admin")
  async export(@Query() query: AdminAnalyticsQueryDto, @Res() res: Response) {
    const wb = await this.service.buildWorkbook(query);
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="lms-analytics-${stamp}.xlsx"`);
    await wb.xlsx.write(res);
    res.end();
  }
}

@Module({
  imports: [
    TypeOrmModule.forFeature([Enrollment, QuizAttempt, Quiz, Certificate, Chapter, Lesson, LessonProgress, LearningTimeDaily, UserPresence]),
    CoursesModule,
    DepartmentModule,
    KeycloakAdminModule,
  ],
  controllers: [AdminAnalyticsController],
  providers: [AdminAnalyticsService],
})
export class AdminAnalyticsModule {}
