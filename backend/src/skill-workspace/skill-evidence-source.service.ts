import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { In, Repository } from "typeorm";
import { QuizAttempt } from "../quiz/quiz-attempt.entity";
import { PracticalAttempt } from "../practical/practical-attempt.entity";
import { PracticalAssessment } from "../practical/practical-assessment.entity";
import { Enrollment } from "../enrollments/enrollment.entity";
import { CourseMeta } from "../courses/course-meta.entity";
import { CourseSkillWeight } from "../skill-mapping/course-skill-weight.entity";
import { SkillEvaluationService } from "../skill-evaluation/skill-evaluation.service";
import { isKpiSemanticSkill } from "../competency/skill-semantics";
import { scoreToLevel, WorkspaceEvidence } from "./skill-score-policy";
import { SkillTargetLevel } from "../skill-gap/skill-target-level.entity";
import { TeamService } from "../team/team.service";
import { Quiz } from "../quiz/quiz.entity";

export interface SkillCourseOption {
  courseId: string;
  title: string;
  level?: string;
  hours?: number;
  weight: number;
  status: "passed" | "in-progress" | "overdue" | "not-enrolled";
}

// ทักษะที่คอร์สหนึ่ง "ให้" เมื่อเรียนผ่าน — mapping = Skill Mapping (course_skill_weights),
// quiz = ข้อสอบของคอร์สมีคำถามที่ติดแท็กทักษะนี้ (questionCount ข้อ)
export interface CourseSkillGrant {
  skillName: string;
  via: ("mapping" | "quiz")[];
  questionCount: number;
}

export interface CourseSkillEntry {
  courseId: string;
  title: string;
  level?: string;
  hours?: number;
  skills: CourseSkillGrant[];
}

export interface LearnedCourse extends CourseSkillEntry {
  status: "passed" | "in-progress" | "overdue";
  progressPercent?: number;
  updatedAt: string;
}

const ENROLLMENT_RANK: Record<string, number> = { passed: 3, "in-progress": 2, overdue: 1, withdrawn: 0 };

// Skill Workspace Phase 2 — หลักฐานทักษะ "อนุพันธ์" จากข้อมูลจริงที่ระบบเก็บอยู่แล้ว
// (ผลสอบ, งานปฏิบัติ, การเรียนจบคอร์สที่ map ทักษะไว้, ผลประเมินหัวหน้า) — คำนวณตอน
// อ่านทุกครั้ง ไม่เขียนลง skill_evidence: ไม่ต้อง backfill/hook ข้ามโมดูล ไม่ต้องเปลี่ยน
// schema และไม่มีทางค้างไม่ตรงกับต้นทาง ตาราง skill_evidence ยังใช้สำหรับหลักฐานที่
// บันทึกด้วยมือ (เช่นใบรับรองภายนอก) เท่านั้น
@Injectable()
export class SkillEvidenceSourceService {
  constructor(
    @InjectRepository(QuizAttempt) private quizAttemptRepo: Repository<QuizAttempt>,
    @InjectRepository(PracticalAttempt) private practicalAttemptRepo: Repository<PracticalAttempt>,
    @InjectRepository(PracticalAssessment) private practicalAssessmentRepo: Repository<PracticalAssessment>,
    @InjectRepository(Enrollment) private enrollmentRepo: Repository<Enrollment>,
    @InjectRepository(CourseMeta) private courseMetaRepo: Repository<CourseMeta>,
    @InjectRepository(CourseSkillWeight) private courseSkillWeightRepo: Repository<CourseSkillWeight>,
    private evaluations: SkillEvaluationService,
    @InjectRepository(SkillTargetLevel) private targetRepo?: Repository<SkillTargetLevel>,
    private team?: TeamService,
    @InjectRepository(Quiz) private quizRepo?: Repository<Quiz>
  ) {}

  // คอร์ส → ทักษะที่ได้เมื่อเรียนผ่าน (Skill Mapping + แท็กทักษะของข้อสอบคอร์ส)
  // publishedOnly = แคตตาล็อกสำหรับแนะนำ; ไม่ระบุ = ทุกคอร์สใน courseIds (คอร์สที่เคยเรียน)
  async courseSkillCatalog(opts: { courseIds?: string[]; publishedOnly?: boolean } = {}): Promise<CourseSkillEntry[]> {
    const ids = opts.courseIds;
    if (ids && ids.length === 0) return [];
    const [metas, weights, quizzes] = await Promise.all([
      ids ? this.courseMetaRepo.findBy({ courseId: In(ids) }) : this.courseMetaRepo.find(),
      ids ? this.courseSkillWeightRepo.findBy({ courseId: In(ids) }) : this.courseSkillWeightRepo.find(),
      this.quizRepo
        ? this.quizRepo.find({ select: { courseId: true, questions: true }, ...(ids ? { where: { courseId: In(ids) } } : {}) })
        : Promise.resolve([] as Quiz[]),
    ]);
    const grants = new Map<string, Map<string, CourseSkillGrant>>();
    const grant = (courseId: string, skillName: string) => {
      const byCourse = grants.get(courseId) ?? new Map<string, CourseSkillGrant>();
      grants.set(courseId, byCourse);
      const g = byCourse.get(skillName) ?? { skillName, via: [], questionCount: 0 };
      byCourse.set(skillName, g);
      return g;
    };
    for (const w of weights) {
      if (w.weight <= 0 || isKpiSemanticSkill(w.skillName)) continue;
      const g = grant(w.courseId, w.skillName);
      if (!g.via.includes("mapping")) g.via.push("mapping");
    }
    for (const q of quizzes) {
      for (const question of q.questions ?? []) {
        const skill = question?.skill?.trim();
        if (!skill || isKpiSemanticSkill(skill)) continue;
        const g = grant(q.courseId, skill);
        if (!g.via.includes("quiz")) g.via.push("quiz");
        g.questionCount += 1;
      }
    }
    return metas
      .filter((m) => !opts.publishedOnly || m.status === "published")
      .map((m) => ({
        courseId: m.courseId,
        title: m.titleTh || m.courseId,
        level: m.level,
        hours: m.hours,
        skills: [...(grants.get(m.courseId)?.values() ?? [])].sort(
          (a, b) => Number(b.via.includes("mapping")) - Number(a.via.includes("mapping")) || b.questionCount - a.questionCount || a.skillName.localeCompare(b.skillName)
        ),
      }))
      .sort((a, b) => (a.level ?? "").localeCompare(b.level ?? "") || a.title.localeCompare(b.title));
  }

  // คอร์สที่พนักงานลงเรียน (ไม่นับที่ถอนแล้ว) พร้อมทักษะที่แต่ละคอร์สให้
  async learnedCourses(employeeId: string): Promise<LearnedCourse[]> {
    const enrollments = await this.enrollmentRepo.find({ where: { userId: employeeId } });
    const best = new Map<string, Enrollment>();
    for (const e of enrollments) {
      if (e.status === "withdrawn") continue;
      const cur = best.get(e.courseId);
      if (!cur || (ENROLLMENT_RANK[e.status] ?? 0) > (ENROLLMENT_RANK[cur.status] ?? 0)) best.set(e.courseId, e);
    }
    const catalog = await this.courseSkillCatalog({ courseIds: [...best.keys()] });
    const byId = new Map(catalog.map((c) => [c.courseId, c]));
    const order: Record<string, number> = { passed: 0, "in-progress": 1, overdue: 2 };
    return [...best.values()]
      .map((e) => {
        const c = byId.get(e.courseId) ?? { courseId: e.courseId, title: e.courseId, skills: [] };
        return {
          ...c,
          status: e.status as LearnedCourse["status"],
          progressPercent: e.progressPercent,
          updatedAt: new Date(e.updatedAt).toISOString(),
        };
      })
      .sort((a, b) => order[a.status] - order[b.status] || a.title.localeCompare(b.title));
  }

  // บริบทของโปรไฟล์ทักษะ: มีลูกทีมไหม (→ ชุด Management) และ Target Level ตามตำแหน่ง
  // (skill_target_levels, 0–100 → L0–L5)
  async profileContext(employeeId: string, position?: string | null): Promise<{ isManager: boolean; positionTargets: Map<string, number> }> {
    const [team, targets] = await Promise.all([
      this.team?.listTeam(employeeId).catch(() => []) ?? Promise.resolve([]),
      position && this.targetRepo ? this.targetRepo.findBy({ position }) : Promise.resolve([] as SkillTargetLevel[]),
    ]);
    const positionTargets = new Map<string, number>();
    for (const t of targets) {
      if (isKpiSemanticSkill(t.skillName)) continue;
      positionTargets.set(t.skillName, Math.max(1, scoreToLevel(t.targetLevel)));
    }
    return { isManager: team.length > 0, positionTargets };
  }

  async deriveForUser(employeeId: string): Promise<WorkspaceEvidence[]> {
    const [quiz, practical, course, manager] = await Promise.all([
      this.fromQuizAttempts(employeeId),
      this.fromPracticalAttempts(employeeId),
      this.fromCourseCompletions(employeeId),
      this.fromManagerEvaluations(employeeId),
    ]);
    return [...quiz, ...practical, ...course, ...manager].filter((e) => !isKpiSemanticSkill(e.skillName));
  }

  // คอร์สที่ "สร้าง" ทักษะนี้ตาม Skill Mapping (course_skill_weights) — เฉพาะคอร์สที่
  // เผยแพร่แล้ว พร้อมสถานะการเรียนของพนักงานคนนี้ ใช้ทำ "แผนการเรียนรู้" บนเรดาร์
  async coursesForSkill(employeeId: string, skillName: string): Promise<SkillCourseOption[]> {
    const weights = (await this.courseSkillWeightRepo.findBy({ skillName })).filter((w) => w.weight > 0);
    if (weights.length === 0) return [];
    const courseIds = weights.map((w) => w.courseId);
    const [metas, enrollments] = await Promise.all([
      this.courseMetaRepo.findBy({ courseId: In(courseIds) }),
      this.enrollmentRepo.find({ where: { userId: employeeId, courseId: In(courseIds) } }),
    ]);
    const metaById = new Map(metas.map((m) => [m.courseId, m]));
    const statusRank = { passed: 3, "in-progress": 2, overdue: 1, withdrawn: 0 } as Record<string, number>;
    const enrollmentByCourse = new Map<string, string>();
    for (const e of enrollments) {
      const cur = enrollmentByCourse.get(e.courseId);
      if (!cur || (statusRank[e.status] ?? 0) > (statusRank[cur] ?? 0)) enrollmentByCourse.set(e.courseId, e.status);
    }
    return weights
      .filter((w) => metaById.get(w.courseId)?.status === "published")
      .map((w) => {
        const meta = metaById.get(w.courseId)!;
        const status = enrollmentByCourse.get(w.courseId);
        return {
          courseId: w.courseId,
          title: meta.titleTh || w.courseId,
          level: meta.level,
          hours: meta.hours,
          weight: w.weight,
          status: status === "passed" || status === "in-progress" || status === "overdue" ? status : "not-enrolled",
        } as SkillCourseOption;
      })
      .sort((a, b) => b.weight - a.weight || (a.level ?? "").localeCompare(b.level ?? ""));
  }

  private async courseTitles(courseIds: string[]): Promise<Map<string, string>> {
    if (courseIds.length === 0) return new Map();
    const metas = await this.courseMetaRepo.findBy({ courseId: In([...new Set(courseIds)]) });
    return new Map(metas.map((m) => [m.courseId, m.titleTh || m.courseId]));
  }

  // ต่อ (คอร์ส, ทักษะ) เก็บเฉพาะ attempt ที่ได้สัดส่วนถูกของทักษะนั้นสูงสุด — กติกา
  // เดียวกับ keepBestScore: สอบซ้ำแล้วได้น้อยลงไม่ควรดึงทักษะที่เคยผ่านแล้วลง
  private async fromQuizAttempts(employeeId: string): Promise<WorkspaceEvidence[]> {
    const attempts = await this.quizAttemptRepo.find({ where: { userId: employeeId } });
    const best = new Map<string, WorkspaceEvidence>();
    for (const attempt of attempts) {
      if (!attempt.skillBreakdown?.length) continue;
      const agg = new Map<string, { earned: number; total: number }>();
      for (const entry of attempt.skillBreakdown) {
        if (!entry.skill) continue;
        const weight = entry.weight ?? 1;
        const cur = agg.get(entry.skill) ?? { earned: 0, total: 0 };
        cur.total += weight;
        if (entry.correct) cur.earned += weight;
        agg.set(entry.skill, cur);
      }
      for (const [skillName, { earned, total }] of agg) {
        if (total === 0) continue;
        const score = Math.round((earned / total) * 100);
        const key = `${attempt.courseId}::${skillName}`;
        const cur = best.get(key);
        if (cur && cur.score >= score) continue;
        best.set(key, {
          evidenceId: `quiz:${attempt.quizAttemptId}:${skillName}`,
          employeeId,
          skillName,
          source: "quiz",
          label: attempt.courseId,
          score,
          weight: total,
          occurredAt: new Date(attempt.attemptedAt).toISOString(),
          refType: "quiz_attempt",
          refId: attempt.quizAttemptId,
          derived: true,
        });
      }
    }
    const rows = [...best.values()];
    const titles = await this.courseTitles(rows.map((r) => r.label));
    return rows.map((r) => ({ ...r, label: `แบบทดสอบ: ${titles.get(r.label) ?? r.label}` }));
  }

  private async fromPracticalAttempts(employeeId: string): Promise<WorkspaceEvidence[]> {
    const graded = (await this.practicalAttemptRepo.find({ where: { userId: employeeId } })).filter(
      (a) => a.score !== null && a.score !== undefined
    );
    if (graded.length === 0) return [];
    const bestByAssessment = new Map<string, PracticalAttempt>();
    for (const a of graded) {
      const cur = bestByAssessment.get(a.assessmentId);
      if (!cur || (a.score ?? 0) > (cur.score ?? 0)) bestByAssessment.set(a.assessmentId, a);
    }
    const assessments = await this.practicalAssessmentRepo.findBy({ assessmentId: In([...bestByAssessment.keys()]) });
    const byId = new Map(assessments.map((a) => [a.assessmentId, a]));
    const rows: WorkspaceEvidence[] = [];
    for (const attempt of bestByAssessment.values()) {
      const assessment = byId.get(attempt.assessmentId);
      if (!assessment?.skillTags?.length || !assessment.maxScore) continue;
      const score = Math.round(Math.min(100, ((attempt.score ?? 0) / assessment.maxScore) * 100));
      for (const skillName of assessment.skillTags) {
        rows.push({
          evidenceId: `practical:${attempt.attemptId}:${skillName}`,
          employeeId,
          skillName,
          source: "practical",
          label: `งานปฏิบัติ: ${assessment.title}`,
          score,
          weight: 1,
          occurredAt: new Date(attempt.reviewedAt ?? attempt.submittedAt).toISOString(),
          refType: "practical_attempt",
          refId: attempt.attemptId,
          derived: true,
        });
      }
    }
    return rows;
  }

  // คอร์สที่ "ผ่าน" แล้ว และ admin map ไว้กับทักษะใน Skill Mapping (course_skill_weights)
  // — น้ำหนักของหลักฐาน = น้ำหนักที่ map ไว้ (ออกแบบให้รวมกันเป็น 100 ต่อทักษะ)
  private async fromCourseCompletions(employeeId: string): Promise<WorkspaceEvidence[]> {
    const passed = await this.enrollmentRepo.find({ where: { userId: employeeId, status: "passed" } });
    if (passed.length === 0) return [];
    const weights = await this.courseSkillWeightRepo.findBy({ courseId: In(passed.map((e) => e.courseId)) });
    if (weights.length === 0) return [];
    const enrollmentByCourse = new Map(passed.map((e) => [e.courseId, e]));
    const metas = await this.courseMetaRepo.findBy({ courseId: In([...new Set(weights.map((w) => w.courseId))]) });
    const metaById = new Map(metas.map((m) => [m.courseId, m]));
    const titles = new Map(metas.map((m) => [m.courseId, m.titleTh || m.courseId]));
    return weights
      .filter((w) => w.weight > 0)
      .map((w) => {
        const enrollment = enrollmentByCourse.get(w.courseId)!;
        return {
          evidenceId: `course:${enrollment.enrollmentId}:${w.skillName}`,
          employeeId,
          skillName: w.skillName,
          source: "course",
          label: `เรียนจบคอร์ส: ${titles.get(w.courseId) ?? w.courseId}`,
          score: 100,
          weight: w.weight,
          occurredAt: new Date(enrollment.updatedAt).toISOString(),
          courseLevel: metaById.get(w.courseId)?.level,
          refType: "enrollment",
          refId: enrollment.enrollmentId,
          derived: true,
        };
      });
  }

  private async fromManagerEvaluations(employeeId: string): Promise<WorkspaceEvidence[]> {
    const rows = await this.evaluations.listForUser(employeeId);
    return rows.map((ev) => ({
      evidenceId: `manager:${ev.evaluationId}`,
      employeeId,
      skillName: ev.skillName,
      source: "manager",
      label: `หัวหน้าประเมิน${ev.evaluatorDisplayName ? `: ${ev.evaluatorDisplayName}` : ""}${ev.comment ? ` — ${ev.comment}` : ""}`,
      score: Math.round(ev.score),
      weight: 1,
      occurredAt: new Date(ev.evaluatedAt).toISOString(),
      refType: "manager_skill_evaluation",
      refId: ev.evaluationId,
      derived: true,
    }));
  }
}
