import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import ExcelJS = require("exceljs");
import { QuizAttempt } from "../quiz/quiz-attempt.entity";
import { Quiz } from "../quiz/quiz.entity";
import { KeycloakAdminClient, KeycloakUser, displayName } from "../common/keycloak/keycloak-admin.client";
import { CoursesService } from "../courses/courses.module";
import { aggregateSkillEvidence, latestAttempts, SkillEvidenceGroup, SkillEvidenceStatus } from "./skill-assessment.logic";

export interface SkillAssessmentQuery {
  courseId: string;
  from?: string;
  to?: string;
  search?: string;
  result?: "passed" | "failed";
  skillStatus?: SkillEvidenceStatus;
}

export interface SkillAssessmentCourseOption {
  courseId: string;
  code?: string;
  title: string;
  attemptCount: number;
  evidenceAttemptCount: number;
  evidenceAvailable: boolean;
}

function filterBoundary(value: string, endOfDay: boolean): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}+07:00`);
  }
  return new Date(value);
}

@Injectable()
export class SkillAssessmentService {
  constructor(
    @InjectRepository(QuizAttempt) private readonly attemptRepo: Repository<QuizAttempt>,
    private readonly keycloak: KeycloakAdminClient,
    private readonly courses: CoursesService,
    @InjectRepository(Quiz) private readonly quizRepo: Repository<Quiz>,
  ) {}

  async listCourses(): Promise<SkillAssessmentCourseOption[]> {
    const [courses, quizzes, attempts] = await Promise.all([
      this.courses.listAll(),
      this.quizRepo.find(),
      this.attemptRepo.find(),
    ]);
    const quizCourseIds = new Set(quizzes.map((quiz) => quiz.courseId));
    const attemptsByCourse = new Map<string, QuizAttempt[]>();
    for (const attempt of attempts) {
      const rows = attemptsByCourse.get(attempt.courseId) ?? [];
      rows.push(attempt);
      attemptsByCourse.set(attempt.courseId, rows);
    }
    const priority = (code?: string) => code === "PDPA-EXAM" || code === "PDPA-EXAM-2569" ? 0 : code === "SO-TECH-EXAM" ? 1 : code === "PRESALES-TECH-EXAM" ? 2 : 3;
    return courses
      .filter((course) => course.status === "published" && quizCourseIds.has(course.courseId))
      .map((course) => {
        const courseAttempts = attemptsByCourse.get(course.courseId) ?? [];
        const evidenceAttemptCount = courseAttempts.filter((attempt) => Array.isArray(attempt.skillBreakdown) && attempt.skillBreakdown.length > 0).length;
        return {
          courseId: course.courseId,
          code: course.code,
          title: course.titleTh || course.title || course.code || course.courseId,
          attemptCount: courseAttempts.length,
          evidenceAttemptCount,
          evidenceAvailable: evidenceAttemptCount > 0,
        };
      })
      .sort((a, b) => priority(a.code) - priority(b.code) || a.title.localeCompare(b.title, "th"));
  }

  async getReport(query: SkillAssessmentQuery) {
    const [allAttempts, users, courses] = await Promise.all([
      this.attemptRepo.find({ where: { courseId: query.courseId }, order: { attemptedAt: "DESC" } }),
      this.keycloak.listAllUsers().catch((): KeycloakUser[] => []),
      this.courses.listAll(),
    ]);
    const from = query.from ? filterBoundary(query.from, false).getTime() : null;
    const to = query.to ? filterBoundary(query.to, true).getTime() : null;
    const dated = allAttempts.filter((attempt) => {
      const time = new Date(attempt.attemptedAt).getTime();
      return (!from || time >= from) && (!to || time <= to);
    });
    const userById = new Map<string, KeycloakUser>(users.map((user): [string, KeycloakUser] => [user.id, user]));
    const search = query.search?.trim().toLocaleLowerCase("th");
    let selected = latestAttempts(dated).filter((attempt) => !query.result || (query.result === "passed" ? attempt.passed : !attempt.passed));
    selected = selected.filter((attempt) => {
      if (!search) return true;
      const user = userById.get(attempt.userId);
      return `${user ? displayName(user) : attempt.userId} ${user?.email ?? ""}`.toLocaleLowerCase("th").includes(search);
    });

    let learners = selected.map((attempt) => {
      const user = userById.get(attempt.userId);
      const evidence = aggregateSkillEvidence(attempt.skillBreakdown);
      const counts = { strong: 0, partial: 0, gap: 0, insufficient: 0 };
      for (const group of evidence) counts[group.status] += 1;
      return {
        quizAttemptId: attempt.quizAttemptId,
        userId: attempt.userId,
        employeeName: user ? displayName(user) : attempt.userId,
        email: user?.email,
        score: attempt.score,
        passed: attempt.passed,
        attemptedAt: attempt.attemptedAt,
        tabSwitchCount: attempt.tabSwitchCount ?? null,
        evidenceAvailable: evidence.length > 0,
        evidence,
        counts,
      };
    });
    if (query.skillStatus) learners = learners.filter((row) => row.evidence.some((group) => group.status === query.skillStatus));

    const aggregate = new Map<string, { skill: string; subSkill: string; percentages: number[]; statuses: SkillEvidenceStatus[] }>();
    for (const learner of learners) for (const group of learner.evidence) {
      const key = `${group.skill}\u0000${group.subSkill}`;
      const item = aggregate.get(key) ?? { skill: group.skill, subSkill: group.subSkill, percentages: [], statuses: [] };
      item.percentages.push(group.percentage);
      item.statuses.push(group.status);
      aggregate.set(key, item);
    }
    const skills = [...aggregate.values()].map((item) => {
      const count = (status: SkillEvidenceStatus) => item.statuses.filter((value) => value === status).length;
      const assessed = item.statuses.length;
      return {
        skill: item.skill, subSkill: item.subSkill, learnersAssessed: assessed,
        averagePercentage: Math.round(item.percentages.reduce((sum, value) => sum + value, 0) / assessed),
        strong: count("strong"), partial: count("partial"), gap: count("gap"), insufficient: count("insufficient"),
        gapRate: assessed ? Math.round((count("gap") / assessed) * 100) : 0,
      };
    }).sort((a, b) => b.gapRate - a.gapRate || a.skill.localeCompare(b.skill, "th"));

    const attemptsByUser: Record<string, Array<QuizAttempt & { evidence: SkillEvidenceGroup[] }>> = {};
    for (const attempt of dated) {
      (attemptsByUser[attempt.userId] ??= []).push({ ...attempt, evidence: aggregateSkillEvidence(attempt.skillBreakdown) });
    }
    const passed = learners.filter((row) => row.passed).length;
    const gaps = learners.reduce((sum, row) => sum + row.counts.gap, 0);
    const course = courses.find((item) => item.courseId === query.courseId);
    return {
      course: { courseId: query.courseId, code: course?.code, title: course?.titleTh || course?.title || query.courseId },
      summary: { peopleAttempted: learners.length, passed, failed: learners.length - passed, passRate: learners.length ? Math.round((passed / learners.length) * 100) : 0, gaps },
      learners,
      skills,
      attemptsByUser,
    };
  }

  async buildWorkbook(query: SkillAssessmentQuery): Promise<ExcelJS.Workbook> {
    const report = await this.getReport(query);
    const workbook = new ExcelJS.Workbook();
    const people = workbook.addWorksheet("สรุปรายบุคคล");
    people.columns = [
      { header: "ชื่อ", key: "employeeName", width: 28 }, { header: "อีเมล", key: "email", width: 30 },
      { header: "คะแนน", key: "score", width: 12 }, { header: "ผลสอบ", key: "result", width: 14 },
      { header: "วันที่สอบ", key: "attemptedAt", width: 22 }, { header: "มีทักษะ", key: "strong", width: 12 },
      { header: "มีบางส่วน", key: "partial", width: 12 }, { header: "ยังขาด", key: "gap", width: 12 },
      { header: "ข้อมูลไม่พอ", key: "insufficient", width: 14 },
    ];
    report.learners.forEach((row) => people.addRow({ ...row, result: row.passed ? "ผ่าน" : "ไม่ผ่าน", ...row.counts }));
    const skills = workbook.addWorksheet("ผลรายทักษะ");
    skills.columns = [
      { header: "ชื่อ", key: "employeeName", width: 28 }, { header: "ทักษะ", key: "skill", width: 24 },
      { header: "ทักษะย่อย", key: "subSkill", width: 24 }, { header: "ถูก", key: "correct", width: 10 },
      { header: "ทั้งหมด", key: "total", width: 10 }, { header: "ร้อยละ", key: "percentage", width: 10 }, { header: "สถานะ", key: "status", width: 16 },
    ];
    report.learners.forEach((row) => row.evidence.forEach((group) => skills.addRow({ employeeName: row.employeeName, ...group })));
    const attempts = workbook.addWorksheet("รายละเอียดแต่ละครั้ง");
    attempts.columns = [
      { header: "ผู้ใช้", key: "userId", width: 36 }, { header: "วันที่สอบ", key: "attemptedAt", width: 22 },
      { header: "คะแนน", key: "score", width: 12 }, { header: "ผลสอบ", key: "passed", width: 12 },
      { header: "ทักษะ", key: "skill", width: 24 }, { header: "ทักษะย่อย", key: "subSkill", width: 24 },
      { header: "ถูก", key: "correct", width: 10 }, { header: "ทั้งหมด", key: "total", width: 10 },
      { header: "ร้อยละ", key: "percentage", width: 10 }, { header: "สถานะ", key: "status", width: 16 },
    ];
    Object.values(report.attemptsByUser).flat().forEach((attempt) => {
      if (!attempt.evidence.length) attempts.addRow({ ...attempt, passed: attempt.passed ? "ผ่าน" : "ไม่ผ่าน" });
      else attempt.evidence.forEach((group) => attempts.addRow({ ...attempt, passed: attempt.passed ? "ผ่าน" : "ไม่ผ่าน", ...group }));
    });
    for (const sheet of workbook.worksheets) sheet.getRow(1).font = { bold: true };
    return workbook;
  }
}
