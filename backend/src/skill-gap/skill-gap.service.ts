import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { In, Repository } from "typeorm";
import { SkillGapEntity } from "./skill-gap.entity";
import { CourseMeta } from "../courses/course-meta.entity";
import { CompetencySkill } from "../competency/competency-skill.entity";
import { Competency } from "../competency/competency.entity";
import { QuizAttempt } from "../quiz/quiz-attempt.entity";
import { PracticalAttempt } from "../practical/practical-attempt.entity";
import { PracticalAssessment } from "../practical/practical-assessment.entity";
import { EnrollmentsService } from "../enrollments/enrollments.service";
import { DepartmentService } from "../department/department.service";
import { TeamService } from "../team/team.service";
import { SkillEvaluationService } from "../skill-evaluation/skill-evaluation.service";
import { SkillTargetLevelService } from "./skill-target-level.service";
import { SkillMappingService } from "../skill-mapping/skill-mapping.module";
import { CourseSkillWeight } from "../skill-mapping/course-skill-weight.entity";

export interface RecommendedCourse {
  courseId: string;
  competencyName: string;
  gapScore: number;
}

export interface LearningPathStep {
  courseId: string;
  titleTh?: string;
  level: string;
  competencyName: string;
  gapScore: number;
}

export interface LearningPath {
  trackName: string;
  steps: LearningPathStep[];
}

// Real group label for skill/subSkill tags that were authored for a single
// diagnostic exam (course 42's 6 domains) rather than added to the general
// CompetencySkill catalog — a distinct, real source, not a fabricated
// bucket. Matched by exact name rather than a "(S1)".."(S6)" suffix — those
// suffixes were removed from course_meta.skillTags at the user's request, so
// this is now a fixed lookup of the 6 known domain names instead of a regex
// on a naming convention that no longer exists in the data.
const DIAGNOSTIC_DOMAIN_NAMES = new Set([
  "Product และ NDPP Knowledge",
  "Infrastructure Network และ System",
  "Troubleshooting และ Root Cause Analysis",
  "Security Privacy และ Responsible AI",
  "Implementation Testing และ Project Delivery",
  "Communication Documentation และ Teamwork",
]);
const DIAGNOSTIC_DOMAIN_CATEGORY = "ทักษะตามโดเมน (Diagnostic Pretest)";
const UNCATEGORIZED = "อื่นๆ";

// Natural progression order for CourseMeta.level — a real field already on
// every course (Netka System's own 5-tier curriculum standard), reused here
// to order a learning path's steps instead of inventing a new sequencing
// concept.
const LEVEL_ORDER = ["101", "201", "301", "401", "501"];

@Injectable()
export class SkillGapService {
  constructor(
    @InjectRepository(SkillGapEntity) private repo: Repository<SkillGapEntity>,
    @InjectRepository(CourseMeta) private courseMetaRepo: Repository<CourseMeta>,
    @InjectRepository(CompetencySkill) private competencySkillRepo: Repository<CompetencySkill>,
    @InjectRepository(Competency) private competencyRepo: Repository<Competency>,
    @InjectRepository(QuizAttempt) private quizAttemptRepo: Repository<QuizAttempt>,
    @InjectRepository(PracticalAttempt) private practicalAttemptRepo: Repository<PracticalAttempt>,
    @InjectRepository(PracticalAssessment) private practicalAssessmentRepo: Repository<PracticalAssessment>,
    private enrollments: EnrollmentsService,
    private departments: DepartmentService,
    private team: TeamService,
    private skillEvaluations: SkillEvaluationService,
    private targetLevels: SkillTargetLevelService,
    private skillMapping: SkillMappingService
  ) {}

  // Workflow 20's course-level weight (CourseSkillWeight): Σ(weight_i ×
  // passed_i) / Σ(weight_i) across whichever courses an admin has actually
  // weighted for this skill — independent of coursesBySkill()'s flat
  // required/passed count, which stays the fallback when nobody has
  // configured weights for this skill yet (unweighted admin-authored
  // skillTags are still a real, if cruder, signal).
  private weightedCourseRatio(weights: CourseSkillWeight[], passedIds: Set<string>): number | null {
    if (weights.length === 0) return null;
    const totalWeight = weights.reduce((sum, w) => sum + w.weight, 0);
    if (totalWeight === 0) return null;
    const earned = weights.reduce((sum, w) => sum + (passedIds.has(w.courseId) ? w.weight : 0), 0);
    return Math.round((earned / totalWeight) * 100);
  }

  private slugify(name: string): string {
    return `skill-${name.toLowerCase().trim().replace(/\s+/g, "-")}`;
  }

  // Groups every real skill/subSkill tag consistently across the employee,
  // manager, and executive views — resolved from the admin-authored
  // CompetencySkill catalog when the name matches one of its entries (e.g.
  // "API" -> "Technical Skill", "NDPP" -> "Product Knowledge"), falling
  // back to the diagnostic-pretest bucket for the S1-S6 domain tags (never
  // added to that catalog since they're specific to one exam), or a real
  // "อื่นๆ" bucket for anything else uncategorized rather than guessing.
  private async categoryLookup(): Promise<Map<string, string>> {
    const [skills, competencies] = await Promise.all([this.competencySkillRepo.find(), this.competencyRepo.find()]);
    const competencyNameById = new Map(competencies.map((c) => [c.competencyId, c.name]));
    return new Map(
      skills
        .filter((s) => competencyNameById.has(s.competencyId))
        .map((s) => [s.name, competencyNameById.get(s.competencyId)!])
    );
  }

  private resolveCategory(name: string, lookup: Map<string, string>): string {
    if (lookup.has(name)) return lookup.get(name)!;
    if (DIAGNOSTIC_DOMAIN_NAMES.has(name)) return DIAGNOSTIC_DOMAIN_CATEGORY;
    return UNCATEGORIZED;
  }

  // Same ownership rule as ProfileService.canActOnBehalfOf — self, admin, or
  // the target's real manager. findForUser/recommendCourses had no check at
  // all (any logged-in user could query any other user's skill gap by
  // guessing/knowing their userId), the same class of gap already closed
  // elsewhere in this controller layer.
  async canViewSkillGap(callerId: string, callerRoles: string[], targetUserId: string): Promise<boolean> {
    if (callerId === targetUserId) return true;
    if (callerRoles?.includes("admin")) return true;
    const membership = await this.team.getMembership(targetUserId);
    return !!membership && membership.managerId === callerId;
  }

  // Real courses tagged with each skill (course.skillTags — admin-authored,
  // see course-meta.entity.ts), grouped by skill name. Only published
  // courses count toward "required", matching what a learner can actually
  // enroll in.
  private async coursesBySkill(): Promise<Map<string, CourseMeta[]>> {
    const courses = await this.courseMetaRepo.find({ where: { status: "published" } });
    const map = new Map<string, CourseMeta[]>();
    for (const c of courses) {
      for (const skill of c.skillTags ?? []) {
        if (!map.has(skill)) map.set(skill, []);
        map.get(skill)!.push(c);
      }
    }
    return map;
  }

  // Real position for this user — same priority UserDepartment.position wins
  // over TeamMembership.position that ProfileService.getSummary/
  // TeamService.withDeptPosition already use, so the target level this user
  // is measured against matches the position shown everywhere else in the app.
  private async resolvePosition(userId: string): Promise<string | undefined> {
    const [membership, userDept] = await Promise.all([this.team.getMembership(userId), this.departments.getUserDepartment(userId)]);
    return userDept?.position || membership?.position;
  }

  // Per-skill quiz accuracy (0-100) from every real QuizAttempt.skillBreakdown
  // entry this user has — same source ProfileService.getSkillSummary uses,
  // just rolled up to skill level (not skill+subSkill) since that's the
  // granularity CourseMeta.skillTags/gap tracking works at.
  private aggregateQuizRatio(attempts: QuizAttempt[]): Map<string, number> {
    const agg = new Map<string, { earned: number; total: number }>();
    for (const attempt of attempts) {
      if (!attempt.skillBreakdown) continue;
      for (const entry of attempt.skillBreakdown) {
        const weight = entry.weight ?? 1;
        const cur = agg.get(entry.skill) ?? { earned: 0, total: 0 };
        cur.total += weight;
        if (entry.correct) cur.earned += weight;
        agg.set(entry.skill, cur);
      }
    }
    return new Map(Array.from(agg.entries()).map(([skill, v]) => [skill, v.total === 0 ? 0 : Math.round((v.earned / v.total) * 100)]));
  }

  // Per-skill practical/lab score (0-100, normalized against each
  // assessment's own maxScore) — Workflow 21's "ดึงผล Lab และ Assignment",
  // previously not wired to skill anything at all (see
  // PracticalAssessment.skillTags). Only graded attempts count; only the
  // best (highest-scoring) graded attempt per assessment, same "a failed
  // retake shouldn't drag down an already-passed score" rule as
  // ProfileService.getSummary's avgPracticalScore / PracticalService.getScoreSummary.
  private async aggregatePracticalRatio(attempts: PracticalAttempt[]): Promise<Map<string, number>> {
    const graded = attempts.filter((a) => a.score !== null && a.score !== undefined);
    if (graded.length === 0) return new Map();

    const assessmentIds = [...new Set(graded.map((a) => a.assessmentId))];
    const assessments = await this.practicalAssessmentRepo.findBy({ assessmentId: In(assessmentIds) });
    const assessmentById = new Map(assessments.map((a) => [a.assessmentId, a]));

    const bestByAssessment = new Map<string, PracticalAttempt>();
    for (const a of graded) {
      const cur = bestByAssessment.get(a.assessmentId);
      if (!cur || (a.score ?? 0) > (cur.score ?? 0)) bestByAssessment.set(a.assessmentId, a);
    }

    const agg = new Map<string, { sum: number; count: number }>();
    for (const attempt of bestByAssessment.values()) {
      const assessment = assessmentById.get(attempt.assessmentId);
      if (!assessment?.skillTags?.length || !assessment.maxScore) continue;
      const percent = ((attempt.score ?? 0) / assessment.maxScore) * 100;
      for (const skill of assessment.skillTags) {
        const cur = agg.get(skill) ?? { sum: 0, count: 0 };
        cur.sum += percent;
        cur.count += 1;
        agg.set(skill, cur);
      }
    }
    return new Map(Array.from(agg.entries()).map(([skill, v]) => [skill, Math.round(v.sum / v.count)]));
  }

  /**
   * Live-computed, not user-entered, every call — Workflow 21's "คำนวณ Skill
   * ใหม่จากข้อมูลจริง" (never re-uses a stale prior result): deletes and
   * re-inserts this user's rows every time, same as before.
   *
   * proficiencyScore (0-100, higher = better) is a straight average of every
   * real signal that actually has data for this user+skill:
   *   - course completion ratio (courses passed / courses tagged with this
   *     skill among published courses) — always present once the skill has
   *     at least one tagged course, same base signal as the old formula
   *   - quiz accuracy from QuizAttempt.skillBreakdown (Workflow 21 "ดึงผลสอบจริง")
   *   - practical/lab score from PracticalAttempt (Workflow 21 "ดึงผล Lab และ
   *     Assignment") — only if this skill is tagged on at least one graded
   *     assessment
   *   - latest manager evaluation score (Workflow 21 "ดึงผลประเมินจากหัวหน้า")
   *     — only if a manager has actually evaluated this skill for this user
   * A source missing entirely (e.g. no practical assessment tags this skill
   * yet) is left out of the average rather than counted as 0 — an untagged
   * source isn't evidence of low skill, just evidence nobody's measured it
   * that way yet.
   *
   * gapScore = max(0, targetLevel - proficiencyScore) — Workflow 21's
   * "เปรียบเทียบกับ Target Level" (see SkillTargetLevelService).
   *
   * ⚠️ The weighting (equal-weight average across available sources) and the
   * default target level are v1 rule-based placeholders — same "must be
   * confirmed with HR before this goes live" caveat as the original
   * course-ratio-only formula (see "กฎทางธุรกิจที่ต้องยืนยัน" in CLAUDE.md).
   */
  async recomputeForUser(userId: string): Promise<SkillGapEntity[]> {
    const [bySkill, categoryLookup] = await Promise.all([this.coursesBySkill(), this.categoryLookup()]);
    if (bySkill.size === 0) {
      await this.repo.delete({ userId });
      return [];
    }

    const [enrollments, quizAttempts, practicalAttempts, managerScores, position, courseWeightsBySkill] = await Promise.all([
      this.enrollments.findAllForUser(userId),
      this.quizAttemptRepo.find({ where: { userId } }),
      this.practicalAttemptRepo.find({ where: { userId } }),
      this.skillEvaluations.latestBySkill(userId),
      this.resolvePosition(userId),
      this.skillMapping.allBySkill(),
    ]);
    const passedIds = new Set(enrollments.filter((e) => e.status === "passed").map((e) => e.courseId));
    const quizRatioBySkill = this.aggregateQuizRatio(quizAttempts);
    const practicalRatioBySkill = await this.aggregatePracticalRatio(practicalAttempts);
    const targets = await this.targetLevels.targetsForPosition(position);

    const rows = Array.from(bySkill.entries()).map(([competencyName, courses]) => {
      const required = courses.length;
      const passed = courses.filter((c) => passedIds.has(c.courseId)).length;
      const flatCourseRatio = required === 0 ? 0 : Math.round((passed / required) * 100);
      const courseRatio = this.weightedCourseRatio(courseWeightsBySkill.get(competencyName) ?? [], passedIds) ?? flatCourseRatio;

      const sources = [courseRatio];
      const quizRatio = quizRatioBySkill.get(competencyName);
      if (quizRatio !== undefined) sources.push(quizRatio);
      const practicalRatio = practicalRatioBySkill.get(competencyName);
      if (practicalRatio !== undefined) sources.push(practicalRatio);
      const managerScore = managerScores.get(competencyName);
      if (managerScore !== undefined) sources.push(managerScore);

      const proficiencyScore = Math.round(sources.reduce((s, v) => s + v, 0) / sources.length);
      const targetLevel = targets.get(competencyName) ?? this.targetLevels.getDefault();
      const gapScore = Math.max(0, Math.round(targetLevel - proficiencyScore));

      return this.repo.create({
        userId,
        competencyId: this.slugify(competencyName),
        competencyName,
        category: this.resolveCategory(competencyName, categoryLookup),
        proficiencyScore,
        targetLevel,
        gapScore,
      });
    });

    await this.repo.delete({ userId });
    return this.repo.save(rows);
  }

  findForUser(userId: string): Promise<SkillGapEntity[]> {
    return this.recomputeForUser(userId);
  }

  /**
   * Auto-Recommend Loop (Section 3 of the workflow):
   * once a gap is found (>40, same threshold used elsewhere this session),
   * suggest real courses tagged to that competency the user hasn't passed
   * yet and can actually take now (prerequisite already satisfied or none).
   * Kept intentionally simple (no ML) for the same reason as
   * recomputeForUser's proficiency/target weighting above.
   */
  async recommendCourses(userId: string): Promise<RecommendedCourse[]> {
    const [gaps, bySkill, enrollments] = await Promise.all([
      this.recomputeForUser(userId),
      this.coursesBySkill(),
      this.enrollments.findAllForUser(userId),
    ]);
    const passedIds = new Set(enrollments.filter((e) => e.status === "passed").map((e) => e.courseId));
    const worstGaps = gaps.filter((g) => g.gapScore > 40).sort((a, b) => b.gapScore - a.gapScore);

    const seen = new Set<string>();
    const result: RecommendedCourse[] = [];
    for (const gap of worstGaps) {
      const courses = bySkill.get(gap.competencyName) ?? [];
      for (const c of courses) {
        if (seen.has(c.courseId) || passedIds.has(c.courseId)) continue;
        if (c.prerequisiteCourseId && !passedIds.has(c.prerequisiteCourseId)) continue;
        seen.add(c.courseId);
        result.push({ courseId: c.courseId, competencyName: gap.competencyName, gapScore: gap.gapScore });
      }
    }

    // Department-targeted courses (Publish step's "การมองเห็น" restriction,
    // e.g. a department-wide diagnostic pretest) are a real, distinct
    // "recommended for you" signal even with no CompetencySkill tag driving
    // it — a course an admin specifically published for this user's own
    // department, that they haven't passed yet, genuinely is one. gapScore
    // 100 here means "not yet completed" (a real binary gap), not a
    // skill-tag ratio like the loop above.
    const userDept = await this.departments.getUserDepartment(userId);
    if (userDept) {
      const deptCourses = await this.courseMetaRepo.find({ where: { status: "published", visibility: "department" } });
      for (const c of deptCourses) {
        if (seen.has(c.courseId) || passedIds.has(c.courseId)) continue;
        if (!c.visibleDepartments?.includes(userDept.department)) continue;
        if (c.prerequisiteCourseId && !passedIds.has(c.prerequisiteCourseId)) continue;
        seen.add(c.courseId);
        result.push({ courseId: c.courseId, competencyName: "แนะนำสำหรับแผนกของคุณ", gapScore: 100 });
      }
    }

    return result;
  }

  /**
   * Workflow 21's "แนะนำ Course หรือ Learning Path" — groups the same
   * recommendCourses() output into ordered sequences instead of a flat list.
   * Grouping key is the real CourseMeta.learningTrack label (Workflow 8);
   * courses with no track fall into a real "แนะนำเพิ่มเติม" bucket rather
   * than being silently dropped. Ordered within each track by CourseMeta.level
   * (101 -> 501, Netka's own real 5-tier curriculum standard) — a genuine
   * progression signal already on the data, not an invented sequence.
   */
  async recommendLearningPath(userId: string): Promise<LearningPath[]> {
    const [recommended, courses] = await Promise.all([
      this.recommendCourses(userId),
      this.courseMetaRepo.find({ where: { status: "published" } }),
    ]);
    const courseById = new Map(courses.map((c) => [c.courseId, c]));

    const byTrack = new Map<string, LearningPathStep[]>();
    for (const r of recommended) {
      const course = courseById.get(r.courseId);
      const trackName = course?.learningTrack || "แนะนำเพิ่มเติม";
      const steps = byTrack.get(trackName) ?? [];
      steps.push({
        courseId: r.courseId,
        titleTh: course?.titleTh,
        level: course?.level ?? "101",
        competencyName: r.competencyName,
        gapScore: r.gapScore,
      });
      byTrack.set(trackName, steps);
    }

    return Array.from(byTrack.entries()).map(([trackName, steps]) => ({
      trackName,
      steps: steps.sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level)),
    }));
  }

  // Manager Portal's "พนักงานในทีม" table — each team member's single
  // worst gapScore (0-100, real, same recomputeForUser formula as
  // everywhere else), bucketed into High/Medium/Low for a compact column.
  // Not a per-skill breakdown (no per-question scoring exists to support
  // that granularity yet — see the ENG-PRETEST report's own disclosure).
  async getSkillGapSummaryForTeam(managerId: string): Promise<{ userId: string; worstGapScore: number; bucket: "สูง" | "ปานกลาง" | "ต่ำ" }[]> {
    const members = await this.team.listTeam(managerId);
    return Promise.all(
      members.map(async (m) => {
        const gaps = await this.recomputeForUser(m.userId);
        const worstGapScore = gaps.length ? Math.max(...gaps.map((g) => g.gapScore)) : 0;
        const bucket = worstGapScore > 60 ? "สูง" : worstGapScore > 30 ? "ปานกลาง" : "ต่ำ";
        return { userId: m.userId, worstGapScore, bucket };
      })
    );
  }

  // Executive Portal — real per-department Competency Framework rollup:
  // every real employee in the department gets their own live
  // recomputeForUser gap set (same formula/data as the individual/manager
  // views), averaged per competency name so an executive sees "NDPP
  // readiness across Engineering", not any one person's number. Genuinely
  // empty for a department with nobody enrolled in a tagged course yet
  // (e.g. Sales/Management today) rather than a fabricated placeholder.
  async getDepartmentCompetencySummary(
    department: string
  ): Promise<{ competencyName: string; category: string; avgReadiness: number; employeeCount: number }[]> {
    const userIds = await this.departments.listUsersInDepartment(department as any);
    if (userIds.length === 0) return [];

    const allGaps = await Promise.all(userIds.map((id) => this.recomputeForUser(id)));
    const byCompetency = new Map<string, { category: string; readinessSum: number; count: number }>();
    for (const gaps of allGaps) {
      for (const g of gaps) {
        const cur = byCompetency.get(g.competencyName) ?? { category: g.category ?? UNCATEGORIZED, readinessSum: 0, count: 0 };
        cur.readinessSum += 100 - g.gapScore;
        cur.count += 1;
        byCompetency.set(g.competencyName, cur);
      }
    }
    return Array.from(byCompetency.entries())
      .map(([competencyName, v]) => ({
        competencyName,
        category: v.category,
        avgReadiness: Math.round(v.readinessSum / v.count),
        employeeCount: v.count,
      }))
      .sort((a, b) => a.avgReadiness - b.avgReadiness);
  }
}
