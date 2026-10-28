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
import { isKpiSemanticSkill } from "../competency/skill-semantics";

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

export interface TeamSkillGapSummary {
  userId: string;
  verificationStatus: "VERIFIED" | "UNVERIFIED";
  worstGapScore: number | null;
  bucket: "สูง" | "ปานกลาง" | "ต่ำ" | null;
  unavailableReason?: string;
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
        .filter((s) => competencyNameById.has(s.competencyId) && !isKpiSemanticSkill(s.name))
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
        if (isKpiSemanticSkill(skill)) continue;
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
   * Real per-skill proficiency from this user's own course completions —
   * weighted by CourseSkillWeight (Workflow 20) when an admin has
   * configured it for that skill, falling back to a flat passed/required
   * ratio over CourseMeta.skillTags otherwise (courseBySkill()'s existing
   * fallback). A skill with no explicit position/skill SkillTargetLevel
   * configured is omitted entirely (SkillTargetLevelService's own
   * contract: no fabricated target), and a skill with neither a
   * configured weight nor any tagged course at all is also omitted rather
   * than reported as a fabricated 0.
   *
   * This was `return []` until 2026-09-18 (course completion "alone" was
   * judged not proof enough of current skill) — re-enabled by explicit
   * user request now that there's real completion data to reflect,
   * scoped deliberately to course-completion only. aggregateQuizRatio/
   * aggregatePracticalRatio above and SkillEvaluationService (manager-
   * certified evidence) are real, already-computed signals in this same
   * module that are NOT blended in yet — a deliberately deferred next
   * step for when there are enough employees/attempts to weigh them
   * against, not an oversight. Don't blend them in without checking with
   * the user first; this function's whole point is not guessing.
   */
  async recomputeForUser(userId: string): Promise<SkillGapEntity[]> {
    const position = await this.resolvePosition(userId);
    if (!position) return [];
    const targets = await this.targetLevels.targetsForPosition(position);
    if (targets.size === 0) return [];

    const [enrollments, allSkills, categoryLookupMap, flatBySkill, weightedBySkill] = await Promise.all([
      this.enrollments.findAllForUser(userId),
      this.competencySkillRepo.find(),
      this.categoryLookup(),
      this.coursesBySkill(),
      this.skillMapping.allBySkill(),
    ]);
    const passedIds = new Set(enrollments.filter((e) => e.status === "passed").map((e) => e.courseId));
    const skillIdByName = new Map(allSkills.map((s) => [s.name, s.skillId]));

    const results: SkillGapEntity[] = [];
    for (const [skillName, targetLevel] of targets) {
      if (isKpiSemanticSkill(skillName)) continue;

      const weights = weightedBySkill.get(skillName);
      let proficiencyScore = weights ? this.weightedCourseRatio(weights, passedIds) : null;
      if (proficiencyScore === null) {
        const required = flatBySkill.get(skillName);
        proficiencyScore =
          required && required.length > 0
            ? Math.round((required.filter((c) => passedIds.has(c.courseId)).length / required.length) * 100)
            : null;
      }
      if (proficiencyScore === null) continue; // no course signal for this skill at all yet

      results.push({
        skillGapId: `computed:${userId}:${skillName}`, // computed on the fly, never persisted to skill_gaps — see findForUser
        userId,
        competencyId: skillIdByName.get(skillName) ?? skillName,
        competencyName: skillName,
        category: this.resolveCategory(skillName, categoryLookupMap),
        proficiencyScore,
        targetLevel,
        gapScore: Math.max(0, targetLevel - proficiencyScore),
      });
    }
    return results;
  }

  findForUser(userId: string): Promise<SkillGapEntity[]> {
    return this.recomputeForUser(userId);
  }

  async getIndividualStatus(userId: string): Promise<{
    status: "NOT_CONFIGURED" | "NOT_ASSESSED" | "NO_GAP" | "HAS_GAP";
    readinessAverage: number | null;
    nextAction: string;
    gaps: SkillGapEntity[];
  }> {
    const configuredSkills = (await this.competencySkillRepo.find()).filter((skill) => !isKpiSemanticSkill(skill.name));
    if (configuredSkills.length === 0) {
      return { status: "NOT_CONFIGURED", readinessAverage: null, nextAction: "ให้ผู้ดูแลระบบกำหนด Skill Framework และเป้าหมายของตำแหน่งก่อน", gaps: [] };
    }
    const gaps = await this.findForUser(userId);
    if (gaps.length === 0) {
      return { status: "NOT_ASSESSED", readinessAverage: null, nextAction: "รวบรวมและรับรองหลักฐานทักษะก่อนคำนวณความพร้อม", gaps: [] };
    }
    const readinessAverage = Math.round(gaps.reduce((sum, gap) => sum + gap.proficiencyScore, 0) / gaps.length);
    const hasGap = gaps.some((gap) => gap.gapScore > 0);
    return { status: hasGap ? "HAS_GAP" : "NO_GAP", readinessAverage, nextAction: hasGap ? "ทบทวนช่องว่างทักษะและแผนพัฒนาร่วมกับหัวหน้างาน" : "ติดตามหลักฐานตามรอบการประเมินถัดไป", gaps };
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

  // Missing certified evidence is not a zero gap or a low-risk result.
  // Return an explicit unavailable state without an HR risk inference.
  async getSkillGapSummaryForTeam(managerId: string): Promise<TeamSkillGapSummary[]> {
    const members = await this.team.listTeam(managerId);
    return Promise.all(
      members.map(async (member) => {
        const gaps = await this.recomputeForUser(member.userId);
        if (gaps.length === 0) {
          return {
            userId: member.userId,
            verificationStatus: "UNVERIFIED" as const,
            worstGapScore: null,
            bucket: null,
            unavailableReason: "ยังไม่มีตำแหน่งที่กำหนด Skill Target Level ไว้ หรือยังไม่มีคอร์สที่ผ่านซึ่งผูกกับทักษะใดเลย",
          };
        }
        // Same >40 "worth flagging" threshold recommendCourses() above
        // already uses for this exact field — one real number, bucketed
        // for display, not a second scale invented just for this summary.
        const worst = gaps.reduce((a, b) => (b.gapScore > a.gapScore ? b : a));
        const bucket: TeamSkillGapSummary["bucket"] = worst.gapScore > 40 ? "สูง" : worst.gapScore >= 15 ? "ปานกลาง" : "ต่ำ";
        return {
          userId: member.userId,
          verificationStatus: "VERIFIED" as const,
          worstGapScore: worst.gapScore,
          bucket,
        };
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
