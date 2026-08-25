import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { In, Repository } from "typeorm";
import { randomUUID } from "crypto";
import { UserGoal } from "./user-goal.entity";
import { DevelopmentPlanItem, DevelopmentPlanStatus, DevelopmentPlanGoalType } from "./development-plan-item.entity";
import { FeedbackNote } from "./feedback.entity";
import { CareerGoal } from "./career-goal.entity";
import { ExternalLearningRecord } from "./external-learning-record.entity";
import { QuizAttempt } from "../quiz/quiz-attempt.entity";
import { PracticalAttempt } from "../practical/practical-attempt.entity";
import { PracticalAssessment } from "../practical/practical-assessment.entity";
import { EnrollmentsService } from "../enrollments/enrollments.service";
import { CoursesService } from "../courses/courses.module";
import { TeamService } from "../team/team.service";
import { CertificatesService } from "../certificates/certificates.service";
import { ContentService } from "../content/content.service";
import { DepartmentService } from "../department/department.service";
import { MinioStorageClient } from "../common/storage/minio.client";

const MAX_CERTIFICATE_SIZE = 10 * 1024 * 1024; // 10MB — a scanned certificate PDF/image, not a video

export interface Badge {
  id: string;
  label: string;
  description: string;
  earned: boolean;
  status: "LOCKED" | "UNLOCKED";
  progressCurrent: number;
  progressRequired: number;
  earnedAt?: Date;
}

export interface ProfileSummary {
  quarterlyGoalText?: string;
  weeklyHoursGoal: number;
  weeklyHoursActual: number;
  // Real elapsed time tracked while reading Documents (see ContentService
  // .recordDocumentOpen's readSeconds beacon) and watching Videos
  // (recordWatchProgress's watchedSeconds) — a live measurement, not
  // CourseMeta.hours (an admin-entered estimate that only ever got summed
  // once a course hit "passed"). Powers the Dashboard's "ชั่วโมงการเรียน" KPI.
  actualLearningHours: number;
  // Real count of Lessons gated on watch_percent (i.e. have a video
  // attached) across this user's enrolled courses, vs how many they've
  // actually watched to completion (VideoWatchProgress.status ===
  // "completed") — see ContentService.getVideoCompletionStats.
  videosCompleted: number;
  videosTotal: number;
  points: number;
  level: number;
  currentLevelThreshold: number;
  nextLevelThreshold: number;
  badges: Badge[];
  latestBadge?: Badge;
  avgScore: number;
  // จำนวน attempt จริงของแบบทดสอบ — ใช้แยก "ยังไม่มีคะแนน" (0 attempts)
  // ออกจาก "ได้ 0% จริง" ให้ UI ไม่ต้องสรุปผิดพลาดจากค่า 0
  attemptCount: number;
  // เฉลี่ยคะแนนงานปฏิบัติที่ถูกตรวจแล้ว (ไม่รวม submission ที่ยังรอตรวจ) —
  // null เมื่อยังไม่เคยถูกตรวจเลยสักชิ้น เพื่อแยกจาก "ได้ 0 คะแนนจริงๆ"
  avgPracticalScore: number | null;
  teamInfo?: {
    position?: string;
    // Optional, not always-present — someone at the top of the reporting
    // chain (e.g. an executive with no manager of their own) still has a
    // real position worth showing, just no TeamMembership row to source a
    // manager/mentor from.
    managerId?: string;
    managerDisplayName?: string;
    mentorId?: string;
    mentorDisplayName?: string;
  };
}

export interface DevelopmentPlanItemView {
  itemId: string;
  title: string;
  goalType?: DevelopmentPlanGoalType;
  relatedCourseId?: string;
  relatedCourseTitle?: string;
  deadline?: string;
  mentorId?: string;
  mentorDisplayName?: string;
  status: DevelopmentPlanStatus;
  progressPercent: number;
  createdBy?: string;
  createdAt: Date;
}

export interface SkillSummaryEntry {
  skill: string;
  subSkill: string;
  correctCount: number;
  totalCount: number;
  ratio: number;
}

export interface SkillSummary {
  strengths: SkillSummaryEntry[];
  gaps: SkillSummaryEntry[];
}

export interface ReadinessSummary {
  coursesPassed: number;
  coursesTotal: number;
  coursesPassedRate: number;
  certificatesEarned: number;
  complianceRate: number | null;
  metCriteria: string[];
  pendingCriteria: string[];
  overallStatus: "NOT_READY" | "IN_PROGRESS" | "READY_FOR_REVIEW" | "APPROVED";
  criteria: Array<{
    key: "PROJECT_EXPERIENCE" | "CAREER_COURSES" | "MANAGER_REVIEW";
    status: "NOT_CONFIGURED" | "PENDING" | "IN_PROGRESS" | "MET";
    owner: "HR" | "MANAGER" | "EMPLOYEE";
    requirement: string;
    currentValue: string;
    nextAction: string;
  }>;
  careerGoal?: {
    targetPosition: string;
    requiredCourseIds: string[];
    coursesRequired: number;
    coursesPassedForGoal: number;
    readinessPercent: number;
    managerApproved: boolean;
    setByManagerDisplayName?: string;
  };
}

// Level thresholds (level 1..6) — a course passed is worth 100 points, flat,
// regardless of difficulty. This is a deliberate v1 rule, same "simple and
// disclosed rather than fabricated" convention as skill-gap's gapScore
// formula — there's no basis in this system for weighting one course's
// completion more than another's.
const POINTS_PER_COURSE = 100;
const LEVEL_THRESHOLDS = [0, 300, 700, 1200, 1800, 2500];

function computeLevel(points: number) {
  let level = 1;
  for (let i = 1; i < LEVEL_THRESHOLDS.length; i++) {
    if (points >= LEVEL_THRESHOLDS[i]) level = i + 1;
  }
  const currentLevelThreshold = LEVEL_THRESHOLDS[level - 1];
  const nextLevelThreshold = LEVEL_THRESHOLDS[level] ?? currentLevelThreshold + 1000;
  return { level, currentLevelThreshold, nextLevelThreshold };
}

function startOfWeek(d: Date): Date {
  const day = d.getDay();
  const diff = (day === 0 ? -6 : 1) - day;
  const monday = new Date(d);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(d.getDate() + diff);
  return monday;
}

@Injectable()
export class ProfileService {
  constructor(
    @InjectRepository(UserGoal) private goalRepo: Repository<UserGoal>,
    @InjectRepository(QuizAttempt) private attemptRepo: Repository<QuizAttempt>,
    @InjectRepository(PracticalAttempt) private practicalAttemptRepo: Repository<PracticalAttempt>,
    @InjectRepository(PracticalAssessment) private practicalAssessmentRepo: Repository<PracticalAssessment>,
    @InjectRepository(DevelopmentPlanItem) private planRepo: Repository<DevelopmentPlanItem>,
    @InjectRepository(FeedbackNote) private feedbackRepo: Repository<FeedbackNote>,
    @InjectRepository(CareerGoal) private careerGoalRepo: Repository<CareerGoal>,
    @InjectRepository(ExternalLearningRecord) private externalLearningRepo: Repository<ExternalLearningRecord>,
    private enrollments: EnrollmentsService,
    private courses: CoursesService,
    private team: TeamService,
    private certificates: CertificatesService,
    private content: ContentService,
    private departments: DepartmentService,
    private storage: MinioStorageClient
  ) {}

  // Real authorization shared by goal/development-plan/feedback mutations —
  // matches content.controller.ts's chapters/reset pattern (manager
  // restricted to their own real team via TeamMembership, admin bypasses
  // everything). This controller previously had NO @Roles/ownership check
  // at all on any route, so any logged-in user could edit anyone else's
  // goal/IDP/feedback just by knowing their userId.
  async canActOnBehalfOf(callerId: string, callerRoles: string[], targetUserId: string): Promise<boolean> {
    if (callerId === targetUserId) return true;
    if (callerRoles?.includes("admin")) return true;
    const membership = await this.team.getMembership(targetUserId);
    return !!membership && membership.managerId === callerId;
  }

  async canManageCareerGoal(callerId: string, callerRoles: string[], targetUserId: string): Promise<boolean> {
    if (callerRoles?.includes("admin")) return true;
    const membership = await this.team.getMembership(targetUserId);
    return !!membership && membership.managerId === callerId;
  }

  // Feedback is authored by a "manager" or "mentor" specifically (see
  // FeedbackNote.authorRole) — matches against whichever real relationship
  // TeamMembership records for that role, rather than just "any manager of
  // anyone".
  async canAuthorFeedback(callerId: string, callerRoles: string[], recipientId: string, authorRole: "manager" | "mentor"): Promise<boolean> {
    if (callerRoles?.includes("admin")) return true;
    const membership = await this.team.getMembership(recipientId);
    if (!membership) return false;
    return authorRole === "manager" ? membership.managerId === callerId : membership.mentorId === callerId;
  }

  async getGoal(userId: string): Promise<UserGoal> {
    const existing = await this.goalRepo.findOneBy({ userId });
    if (existing) return existing;
    return this.goalRepo.save(this.goalRepo.create({ userId }));
  }

  async setGoal(userId: string, dto: { quarterlyGoalText?: string; weeklyHoursGoal?: number }): Promise<UserGoal> {
    const current = await this.getGoal(userId);
    await this.goalRepo.save({ ...current, ...dto, userId });
    return this.getGoal(userId);
  }

  /**
   * Real, rule-based points/level/badges — computed at request time from
   * this employee's actual enrollments/quiz attempts, not stored or
   * fabricated. Deliberately simple (see POINTS_PER_COURSE/LEVEL_THRESHOLDS
   * above): a proper points economy (weighting by difficulty, streaks,
   * peer comparison) would need business-rule sign-off this app has no
   * source for, same reasoning as skill-gap's "v1 rule-based" gapScore.
   */
  async getSummary(userId: string): Promise<ProfileSummary> {
    const [goal, myEnrollments, myAttempts, myPracticalAttempts, allCourses, membership, userDept, totalLearningSeconds, weeklyLearningSeconds] = await Promise.all([
      this.getGoal(userId),
      this.enrollments.findAllForUsers([userId]),
      this.attemptRepo.find({ where: { userId } }),
      this.practicalAttemptRepo.find({ where: { userId } }),
      this.courses.listAll(),
      this.team.getMembership(userId),
      this.departments.getUserDepartment(userId),
      this.content.getTotalLearningSeconds(userId),
      this.content.getWeeklyLearningSeconds(userId),
    ]);

    const videoStats = await this.content.getVideoCompletionStats(
      userId,
      myEnrollments.filter((e) => e.status !== "withdrawn").map((e) => e.courseId)
    );

    // avgPracticalScore — normalized to a 0-100 scale against each
    // assessment's own maxScore (rubrics/maxScore vary per assessment, so a
    // raw average of PracticalAttempt.score would mix incompatible scales).
    const gradedPractical = myPracticalAttempts.filter((a) => a.score !== null && a.score !== undefined);
    let avgPracticalScore: number | null = null;
    if (gradedPractical.length) {
      const assessmentIds = [...new Set(gradedPractical.map((a) => a.assessmentId))];
      const assessments = await this.practicalAssessmentRepo.findBy({ assessmentId: In(assessmentIds) });
      const assessmentById = new Map(assessments.map((a) => [a.assessmentId, a]));
      const percents = gradedPractical
        .map((a) => {
          const maxScore = assessmentById.get(a.assessmentId)?.maxScore;
          return maxScore ? (a.score! / maxScore) * 100 : null;
        })
        .filter((p): p is number => p !== null);
      avgPracticalScore = percents.length ? Math.round((percents.reduce((s, p) => s + p, 0) / percents.length) * 10) / 10 : null;
    }

    const courseById = new Map(allCourses.map((c) => [c.courseId, c]));
    const passed = myEnrollments.filter((e) => e.status === "passed");
    const assigned = myEnrollments.filter((e) => e.type === "assigned");
    const today = new Date().toISOString().slice(0, 10);
    const overdueCount = myEnrollments.filter(
      (e) => e.type === "assigned" && e.status !== "passed" && !!e.dueDate && e.dueDate < today
    ).length;

    const points = passed.length * POINTS_PER_COURSE;
    const { level, currentLevelThreshold, nextLevelThreshold } = computeLevel(points);

    const weeklyHoursActual = Math.round((weeklyLearningSeconds / 3600) * 10) / 10;

    const avgScore = myAttempts.length
      ? Math.round((myAttempts.reduce((s, a) => s + a.score, 0) / myAttempts.length) * 10) / 10
      : 0;

    const sortedPassed = [...passed].sort((a, b) => new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime());
    const perfectAttempt = [...myAttempts]
      .filter((a) => a.score === 100)
      .sort((a, b) => a.attemptedAt.getTime() - b.attemptedAt.getTime())[0];

    const badges: Badge[] = [
      {
        id: "first_course",
        label: "รายวิชาแรกสำเร็จ",
        description: "ผ่านรายวิชาแรกของคุณ",
        earned: sortedPassed.length >= 1,
        status: sortedPassed.length >= 1 ? "UNLOCKED" : "LOCKED",
        progressCurrent: Math.min(sortedPassed.length, 1), progressRequired: 1,
        earnedAt: sortedPassed[0] ? new Date(sortedPassed[0].updatedAt) : undefined,
      },
      {
        id: "diligent",
        label: "นักเรียนขยัน",
        description: "ผ่านรายวิชาครบ 3 รายวิชา",
        earned: sortedPassed.length >= 3,
        status: sortedPassed.length >= 3 ? "UNLOCKED" : "LOCKED",
        progressCurrent: Math.min(sortedPassed.length, 3), progressRequired: 3,
        earnedAt: sortedPassed[2] ? new Date(sortedPassed[2].updatedAt) : undefined,
      },
      {
        id: "expert",
        label: "ผู้เชี่ยวชาญ",
        description: "ผ่านรายวิชาครบ 5 รายวิชา",
        earned: sortedPassed.length >= 5,
        status: sortedPassed.length >= 5 ? "UNLOCKED" : "LOCKED",
        progressCurrent: Math.min(sortedPassed.length, 5), progressRequired: 5,
        earnedAt: sortedPassed[4] ? new Date(sortedPassed[4].updatedAt) : undefined,
      },
      {
        id: "perfect_score",
        label: "คะแนนเต็ม",
        description: "ทำแบบทดสอบได้คะแนนเต็ม 100%",
        earned: !!perfectAttempt,
        status: perfectAttempt ? "UNLOCKED" : "LOCKED",
        progressCurrent: perfectAttempt ? 1 : 0, progressRequired: 1,
        earnedAt: perfectAttempt?.attemptedAt,
      },
      {
        id: "on_time",
        label: "ส่งงานตรงเวลา",
        description: "ไม่มีรายวิชาบังคับที่เกินกำหนดในตอนนี้",
        earned: assigned.length > 0 && overdueCount === 0,
        status: assigned.length > 0 && overdueCount === 0 ? "UNLOCKED" : "LOCKED",
        progressCurrent: assigned.length > 0 ? assigned.length - overdueCount : 0,
        progressRequired: assigned.length,
        earnedAt: assigned.length > 0 && overdueCount === 0 ? new Date(Math.max(...assigned.map((item) => new Date(item.updatedAt).getTime()))) : undefined,
      },
    ];
    const earnedWithDate = badges.filter((b) => b.earned && b.earnedAt);
    const latestBadge = earnedWithDate.sort((a, b) => b.earnedAt!.getTime() - a.earnedAt!.getTime())[0];

    return {
      quarterlyGoalText: goal.quarterlyGoalText,
      weeklyHoursGoal: goal.weeklyHoursGoal,
      weeklyHoursActual,
      actualLearningHours: Math.round((totalLearningSeconds / 3600) * 10) / 10,
      videosCompleted: videoStats.completed,
      videosTotal: videoStats.total,
      points,
      level,
      currentLevelThreshold,
      nextLevelThreshold,
      badges,
      latestBadge,
      avgScore,
      attemptCount: myAttempts.length,
      avgPracticalScore,
      teamInfo: membership
        ? {
            // UserDepartment.position wins when set — it's the dedicated
            // "แผนกและตำแหน่ง" position field; TeamMembership.position is a
            // secondary input tucked into the "หัวหน้างาน/Mentor" form and
            // easily goes stale once someone starts editing position only
            // through the department form. Same priority TeamService's
            // listTeam/listEmployees use for manager-facing team lists.
            position: userDept?.position || membership.position,
            managerId: membership.managerId,
            managerDisplayName: membership.managerDisplayName,
            mentorId: membership.mentorId,
            mentorDisplayName: membership.mentorDisplayName,
          }
        : userDept?.position
        ? { position: userDept.position }
        : undefined,
    };
  }

  // Real per-sub-skill breakdown ("จุดเด่น"/"ยังขาด") built from QuizAttempt.
  // skillBreakdown — only attempts on quizzes whose questions actually carry
  // a `skill` tag contribute anything (see QuizService.questionSkillTag), so
  // this quietly returns nothing rather than a fabricated summary for any
  // course/attempt that predates that tagging. Same 80% bar used everywhere
  // else in this app decides "เด่น" vs "ยังขาด" per sub-skill, not a new
  // invented threshold.
  private static readonly SKILL_STRONG_THRESHOLD = 80;

  // Shared by getSkillSummary (one user) and getSkillSummaryForDepartment
  // (many users, real org-wide rollup) — same aggregation either way, just
  // a different attempt set going in.
  private summarizeAttempts(attempts: QuizAttempt[]): SkillSummary {
    const agg = new Map<string, { skill: string; subSkill: string; correct: number; total: number }>();
    for (const attempt of attempts) {
      if (!attempt.skillBreakdown) continue;
      for (const entry of attempt.skillBreakdown) {
        const key = `${entry.skill}::${entry.subSkill}`;
        const cur = agg.get(key) ?? { skill: entry.skill, subSkill: entry.subSkill, correct: 0, total: 0 };
        cur.total += 1;
        if (entry.correct) cur.correct += 1;
        agg.set(key, cur);
      }
    }
    const entries: SkillSummaryEntry[] = Array.from(agg.values()).map((e) => ({
      skill: e.skill,
      subSkill: e.subSkill,
      correctCount: e.correct,
      totalCount: e.total,
      ratio: Math.round((e.correct / e.total) * 100),
    }));
    return {
      strengths: entries.filter((e) => e.ratio >= ProfileService.SKILL_STRONG_THRESHOLD).sort((a, b) => b.ratio - a.ratio),
      gaps: entries.filter((e) => e.ratio < ProfileService.SKILL_STRONG_THRESHOLD).sort((a, b) => a.ratio - b.ratio),
    };
  }

  async getSkillSummary(userId: string, courseId?: string): Promise<SkillSummary> {
    const attempts = await this.attemptRepo.find({ where: { userId, ...(courseId ? { courseId } : {}) } });
    return this.summarizeAttempts(attempts);
  }

  // Manager Portal — same per-team-member fan-out pattern as
  // listDevelopmentPlanForTeam/listFeedbackForTeam below.
  async getSkillSummaryForTeam(managerId: string): Promise<(SkillSummary & { userId: string; userDisplayName?: string })[]> {
    const members = await this.team.listTeam(managerId);
    return Promise.all(
      members.map(async (m) => ({ ...(await this.getSkillSummary(m.userId)), userId: m.userId, userDisplayName: m.userDisplayName }))
    );
  }

  // Executive Portal — same real per-question skillBreakdown history as the
  // individual/team views above, just rolled up across every real employee
  // in the department instead of one manager's team. Genuinely empty
  // (strengths: [], gaps: []) for a department with no tagged-quiz attempts
  // yet, same honesty convention as everywhere else — not a fabricated
  // placeholder.
  async getSkillSummaryForDepartment(department: string): Promise<SkillSummary & { employeeCount: number }> {
    const userIds = await this.departments.listUsersInDepartment(department as any);
    if (userIds.length === 0) return { strengths: [], gaps: [], employeeCount: 0 };
    const attempts = await this.attemptRepo
      .createQueryBuilder("a")
      .where("a.userId IN (:...userIds)", { userIds })
      .getMany();
    return { ...this.summarizeAttempts(attempts), employeeCount: userIds.length };
  }

  // --- Development Plan — real, in-app authored (no external HR data needed) ---

  async createDevelopmentPlanItem(dto: {
    userId: string;
    title: string;
    description?: string;
    responsibleDisplayName?: string;
    goalType?: DevelopmentPlanGoalType;
    relatedCourseId?: string;
    deadline?: string;
    mentorId?: string;
    mentorDisplayName?: string;
    createdBy?: string;
    status?: DevelopmentPlanStatus;
  }): Promise<DevelopmentPlanItem> {
    return this.planRepo.save(this.planRepo.create(dto));
  }

  async getDevelopmentPlanItem(itemId: string): Promise<DevelopmentPlanItem> {
    return this.planRepo.findOneByOrFail({ itemId });
  }

  async updateDevelopmentPlanItem(
    itemId: string,
    dto: { status?: DevelopmentPlanStatus; title?: string; description?: string; responsibleDisplayName?: string; deadline?: string }
  ): Promise<DevelopmentPlanItem> {
    await this.planRepo.update(itemId, dto);
    return this.planRepo.findOneByOrFail({ itemId });
  }

  // "ลบพนักงานคนนั้นออกจากแผนพัฒนา" (Manager Portal) — a plan item genuinely
  // deleted, not just hidden; the caller (profile.controller.ts) already
  // ran the same canActOnBehalfOf ownership check update/create use.
  async deleteDevelopmentPlanItem(itemId: string): Promise<void> {
    await this.planRepo.delete({ itemId });
  }

  // progressPercent: real, derived from the linked course's actual chapter
  // completion (ContentService.getChapterProgress vs listChapters) once the
  // employee has passed the quiz it's 100 (a real Enrollment.status pass);
  // otherwise it's genuinely "how many of this course's real chapters has
  // this person completed", not a guessed constant. Only falls back to the
  // coarse status-based estimate (0/50/100) when there's no linked course
  // to measure against at all.
  async listDevelopmentPlan(userId: string): Promise<DevelopmentPlanItemView[]> {
    const [items, myEnrollments, allCourses] = await Promise.all([
      this.planRepo.find({ where: { userId }, order: { createdAt: "ASC" } }),
      this.enrollments.findAllForUser(userId),
      this.courses.listAll(),
    ]);
    const courseById = new Map(allCourses.map((c) => [c.courseId, c]));
    const enrollmentByCourse = new Map(myEnrollments.map((e) => [e.courseId, e]));
    const statusEstimate: Record<DevelopmentPlanStatus, number> = { not_started: 0, in_progress: 50, completed: 100 };

    return Promise.all(
      items.map(async (item) => {
        const enrollment = item.relatedCourseId ? enrollmentByCourse.get(item.relatedCourseId) : undefined;
        let progressPercent: number;
        if (item.status === "completed") {
          // A manager/employee marking the goal "สำเร็จ" is the authoritative
          // signal — previously this fell through to the chapter-progress
          // branch below whenever a course was linked, so a goal marked
          // complete before the linked course's own progress caught up
          // showed an empty bar (the reported "inverted" bug).
          progressPercent = 100;
        } else if (!enrollment) {
          progressPercent = statusEstimate[item.status];
        } else if (enrollment.status === "passed") {
          progressPercent = 100;
        } else {
          const [completed, chapters] = await Promise.all([
            this.content.getChapterProgress(userId, item.relatedCourseId!),
            this.content.listChapters(item.relatedCourseId!),
          ]);
          progressPercent = chapters.length > 0 ? Math.round((completed.length / chapters.length) * 100) : 0;
        }
        return {
          itemId: item.itemId,
          title: item.title,
          goalType: item.goalType,
          relatedCourseId: item.relatedCourseId,
          relatedCourseTitle: item.relatedCourseId ? courseById.get(item.relatedCourseId)?.title : undefined,
          deadline: item.deadline,
          mentorId: item.mentorId,
          mentorDisplayName: item.mentorDisplayName,
          status: item.status,
          progressPercent,
          createdBy: item.createdBy,
          createdAt: item.createdAt,
        };
      })
    );
  }

  // Manager Portal's "IDP & แผนพัฒนา" page — every real DevelopmentPlanItem
  // across the manager's whole team in one call, each tagged with which
  // member it belongs to (the per-user route above only covers one person).
  async listDevelopmentPlanForTeam(managerId: string): Promise<(DevelopmentPlanItemView & { userId: string; userDisplayName?: string })[]> {
    const members = await this.team.listTeam(managerId);
    const perMember = await Promise.all(
      members.map(async (m) => {
        const items = await this.listDevelopmentPlan(m.userId);
        return items.map((item) => ({ ...item, userId: m.userId, userDisplayName: m.userDisplayName }));
      })
    );
    return perMember.flat();
  }

  // --- Feedback — real, in-app authored (no external HR data needed) ---

  async createFeedback(dto: {
    authorId: string;
    authorDisplayName?: string;
    authorRole: "manager" | "mentor";
    recipientId: string;
    text: string;
  }): Promise<FeedbackNote> {
    return this.feedbackRepo.save(this.feedbackRepo.create(dto));
  }

  listFeedback(recipientId: string): Promise<FeedbackNote[]> {
    return this.feedbackRepo.find({ where: { recipientId }, order: { createdAt: "DESC" } });
  }

  // The recipient's own act of confirming they've read a note — makes
  // Feedback genuinely two-way instead of a one-way broadcast the manager
  // has no way of knowing was ever seen.
  async acknowledgeFeedback(feedbackId: string): Promise<FeedbackNote> {
    await this.feedbackRepo.update(feedbackId, { acknowledged: true, acknowledgedAt: new Date() });
    return this.feedbackRepo.findOneByOrFail({ feedbackId });
  }

  // Admin-only override — a feedback note was previously immutable once
  // posted (no update/delete existed for anyone, including the author), so
  // this is genuinely new capability, not a widened existing one.
  async updateFeedback(feedbackId: string, text: string): Promise<FeedbackNote> {
    await this.feedbackRepo.update(feedbackId, { text });
    return this.feedbackRepo.findOneByOrFail({ feedbackId });
  }

  async deleteFeedback(feedbackId: string): Promise<void> {
    await this.feedbackRepo.delete({ feedbackId });
  }

  // Manager Portal's "Coaching & Feedback" page — every real FeedbackNote
  // given to anyone on the manager's team, most recent first, each tagged
  // with the recipient's name (the per-recipient route only covers one
  // person at a time).
  async listFeedbackForTeam(managerId: string): Promise<(FeedbackNote & { recipientDisplayName?: string })[]> {
    const members = await this.team.listTeam(managerId);
    const memberById = new Map(members.map((m) => [m.userId, m]));
    const perMember = await Promise.all(members.map((m) => this.listFeedback(m.userId)));
    return perMember
      .flat()
      .map((f) => ({ ...f, recipientDisplayName: memberById.get(f.recipientId)?.userDisplayName }))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  // --- Career Readiness — only the criteria that ARE derivable from real
  // data in this app; everything requiring an actual HR-defined career
  // ladder (what "the next role" even is, project-experience requirements,
  // manager sign-off process) stays honestly listed as pending rather than
  // faked with checkmarks. ---
  async getReadiness(userId: string): Promise<ReadinessSummary> {
    const [myEnrollments, allCourses, certificates, careerGoalRow] = await Promise.all([
      this.enrollments.findAllForUser(userId),
      this.courses.list(userId),
      this.certificates.findForUser(userId),
      this.careerGoalRepo.findOneBy({ userId }),
    ]);
    const passed = myEnrollments.filter((e) => e.status === "passed");
    const passedCourseIds = new Set(passed.map((e) => e.courseId));
    const coursesTotal = allCourses.length;
    const coursesPassed = allCourses.filter((c) => passed.some((e) => e.courseId === c.courseId)).length;
    const coursesPassedRate = coursesTotal > 0 ? Math.round((coursesPassed / coursesTotal) * 100) : 0;

    const mandatory = myEnrollments.filter((e) => e.type === "assigned");
    const mandatoryPassed = mandatory.filter((e) => e.status === "passed");
    const complianceRate = mandatory.length > 0 ? Math.round((mandatoryPassed.length / mandatory.length) * 100) : null;

    const metCriteria: string[] = [];
    if (coursesPassed > 0) metCriteria.push(`ผ่านรายวิชาแล้ว ${coursesPassed}/${coursesTotal} รายวิชา`);
    if (certificates.length > 0) metCriteria.push(`ได้รับใบประกาศนียบัตรจริง ${certificates.length} ใบ`);
    if (complianceRate === 100) metCriteria.push("ผ่านรายวิชาบังคับครบทุกรายวิชา");

    const pendingCriteria: string[] = [
      "เกณฑ์ประสบการณ์โครงการ (Project Experience) — รอ HR กำหนดจำนวนที่ต้องใช้",
    ];

    // Real, in-app-authored replacement for the two criteria that used to be
    // permanently "รอ HR" — see CareerGoal. Still honestly pending (not
    // faked as met) whenever no manager has actually set/approved one yet.
    let careerGoal: ReadinessSummary["careerGoal"];
    if (careerGoalRow) {
      const coursesPassedForGoal = careerGoalRow.requiredCourseIds.filter((id) => passedCourseIds.has(id)).length;
      const coursesRequired = careerGoalRow.requiredCourseIds.length;
      const readinessPercent = coursesRequired > 0 ? Math.round((coursesPassedForGoal / coursesRequired) * 100) : 0;
      careerGoal = {
        targetPosition: careerGoalRow.targetPosition,
        requiredCourseIds: careerGoalRow.requiredCourseIds,
        coursesRequired,
        coursesPassedForGoal,
        readinessPercent,
        managerApproved: careerGoalRow.managerApproved,
        setByManagerDisplayName: careerGoalRow.setByManagerDisplayName,
      };

      if (readinessPercent === 100) {
        metCriteria.push(`เกณฑ์ตำแหน่งถัดไป (Career Ladder): ${careerGoalRow.targetPosition} — ผ่านครบ ${coursesPassedForGoal}/${coursesRequired} รายวิชา`);
      } else {
        pendingCriteria.push(
          `เกณฑ์ตำแหน่งถัดไป (Career Ladder): ${careerGoalRow.targetPosition} — ผ่านแล้ว ${coursesPassedForGoal}/${coursesRequired} รายวิชา`
        );
      }

      if (careerGoalRow.managerApproved) {
        metCriteria.push(`การอนุมัติจากหัวหน้างาน (Manager Review) — อนุมัติแล้วโดย ${careerGoalRow.setByManagerDisplayName ?? "หัวหน้างาน"}`);
      } else {
        pendingCriteria.push("การอนุมัติจากหัวหน้างาน (Manager Review) — รอหัวหน้างานอนุมัติ");
      }
    } else {
      pendingCriteria.push("เกณฑ์ตำแหน่งถัดไป (Career Ladder) — ยังไม่ได้ตั้งเป้าหมายตำแหน่งถัดไป (ให้หัวหน้างานตั้งได้ที่หน้าแผนพัฒนา)");
      pendingCriteria.push("การอนุมัติจากหัวหน้างาน (Manager Review) — ยังไม่มีเป้าหมายตำแหน่งถัดไปให้อนุมัติ");
    }

    const careerCoursesStatus = !careerGoal ? "NOT_CONFIGURED" as const : careerGoal.readinessPercent === 100 ? "MET" as const : "IN_PROGRESS" as const;
    const managerReviewStatus = !careerGoal ? "NOT_CONFIGURED" as const : careerGoal.managerApproved ? "MET" as const : "PENDING" as const;
    const overallStatus: ReadinessSummary["overallStatus"] = !careerGoal ? "NOT_READY" : careerGoal.readinessPercent < 100 ? "IN_PROGRESS" : careerGoal.managerApproved ? "APPROVED" : "READY_FOR_REVIEW";
    const criteria: ReadinessSummary["criteria"] = [
      { key: "PROJECT_EXPERIENCE", status: "NOT_CONFIGURED", owner: "HR", requirement: "เกณฑ์ประสบการณ์โครงการสำหรับตำแหน่งเป้าหมาย", currentValue: "HR ยังไม่ได้กำหนดเกณฑ์", nextAction: "ติดต่อ HR เพื่อกำหนดเกณฑ์ก่อนนำรายการนี้มาตัดสินความพร้อม" },
      { key: "CAREER_COURSES", status: careerCoursesStatus, owner: careerGoal ? "EMPLOYEE" : "MANAGER", requirement: careerGoal ? `ผ่านรายวิชาที่กำหนดสำหรับ ${careerGoal.targetPosition}` : "กำหนดตำแหน่งเป้าหมายและรายวิชาที่ต้องผ่าน", currentValue: careerGoal ? `${careerGoal.coursesPassedForGoal}/${careerGoal.coursesRequired} รายวิชา` : "ยังไม่มีตำแหน่งเป้าหมาย", nextAction: careerGoal ? (careerGoal.readinessPercent === 100 ? "ส่งให้หัวหน้างานทบทวน" : "เรียนรายวิชาที่ยังไม่ผ่านให้ครบ") : "ให้หัวหน้างานหรือแอดมินที่มีสิทธิ์กำหนดตำแหน่งเป้าหมาย" },
      { key: "MANAGER_REVIEW", status: managerReviewStatus, owner: "MANAGER", requirement: "หัวหน้างานทบทวนและอนุมัติความพร้อม", currentValue: !careerGoal ? "ยังไม่มีเป้าหมายให้ทบทวน" : careerGoal.managerApproved ? "อนุมัติแล้ว" : "รอการทบทวน", nextAction: !careerGoal ? "กำหนดตำแหน่งเป้าหมายก่อน" : careerGoal.managerApproved ? "ติดตามรอบทบทวนถัดไป" : "ให้หัวหน้างานทบทวนเมื่อเงื่อนไขรายวิชาครบ" },
    ];

    return {
      coursesPassed,
      coursesTotal,
      coursesPassedRate,
      certificatesEarned: certificates.length,
      complianceRate,
      metCriteria,
      pendingCriteria,
      overallStatus,
      criteria,
      careerGoal,
    };
  }

  // --- Career Growth — real, in-app-authored "next role" (see CareerGoal
  // entity's own comment for why this doesn't need an external HR feed). ---

  getCareerGoal(userId: string): Promise<CareerGoal | null> {
    return this.careerGoalRepo.findOneBy({ userId });
  }

  async setCareerGoal(dto: {
    userId: string;
    targetPosition: string;
    requiredCourseIds: string[];
    actorId: string;
    actorDisplayName?: string;
  }): Promise<CareerGoal> {
    const existing = await this.careerGoalRepo.findOneBy({ userId: dto.userId });
    // Changing the goal/requirements resets approval — a manager's earlier
    // sign-off shouldn't silently carry over to a different, unreviewed set
    // of requirements.
    return this.careerGoalRepo.save(
      this.careerGoalRepo.create({
        ...existing,
        userId: dto.userId,
        targetPosition: dto.targetPosition,
        requiredCourseIds: dto.requiredCourseIds,
        setByManagerId: dto.actorId,
        setByManagerDisplayName: dto.actorDisplayName,
        managerApproved: false,
        approvedAt: undefined,
      })
    );
  }

  async approveCareerGoal(userId: string): Promise<CareerGoal> {
    const goal = await this.careerGoalRepo.findOneByOrFail({ userId });
    goal.managerApproved = true;
    goal.approvedAt = new Date();
    return this.careerGoalRepo.save(goal);
  }

  // การเรียนรู้จากภายนอกบริษัท — พนักงานกรอกเอง (สถาบัน/วิชา/ช่วงเวลา) ไม่ผูก
  // กับ Enrollment/Certificate ภายในระบบเลย เพราะระบบตรวจสอบความถูกต้องของ
  // การเรียนนอกบริษัทไม่ได้
  listExternalLearning(userId: string): Promise<ExternalLearningRecord[]> {
    return this.externalLearningRepo.find({ where: { userId }, order: { startDate: "DESC" } });
  }

  async getExternalLearningRecord(recordId: string): Promise<ExternalLearningRecord> {
    const record = await this.externalLearningRepo.findOneBy({ recordId });
    if (!record) throw new NotFoundException("ไม่พบข้อมูลการเรียนนี้");
    return record;
  }

  async createExternalLearningRecord(dto: {
    userId: string;
    institution: string;
    subject: string;
    startDate: string;
    endDate?: string;
    notes?: string;
  }): Promise<ExternalLearningRecord> {
    return this.externalLearningRepo.save(this.externalLearningRepo.create(dto));
  }

  async updateExternalLearningRecord(
    recordId: string,
    dto: { institution?: string; subject?: string; startDate?: string; endDate?: string; notes?: string }
  ): Promise<ExternalLearningRecord> {
    await this.getExternalLearningRecord(recordId);
    await this.externalLearningRepo.update(recordId, dto);
    return this.getExternalLearningRecord(recordId);
  }

  async deleteExternalLearningRecord(recordId: string): Promise<void> {
    const record = await this.getExternalLearningRecord(recordId);
    if (record.certificateStorageKey) await this.storage.remove(record.certificateStorageKey);
    await this.externalLearningRepo.delete({ recordId });
  }

  // แนบไฟล์ใบประกาศ (ถ้ามี) — แทนที่ไฟล์เดิมถ้าอัปโหลดซ้ำ แทนที่จะสะสมหลายไฟล์
  // ต่อ 1 รายการ เพราะรายการนี้คือ "การเรียน 1 ครั้ง = ใบประกาศ 1 ใบ" เท่านั้น
  async uploadExternalLearningCertificate(recordId: string, file: Express.Multer.File | undefined): Promise<ExternalLearningRecord> {
    if (!file) throw new BadRequestException("กรุณาแนบไฟล์");
    if (file.size > MAX_CERTIFICATE_SIZE) throw new BadRequestException("ไฟล์มีขนาดใหญ่เกินไป (สูงสุด 10MB)");
    const record = await this.getExternalLearningRecord(recordId);

    if (record.certificateStorageKey) await this.storage.remove(record.certificateStorageKey);
    const storageKey = `external-learning/${recordId}/${randomUUID()}-${file.originalname}`;
    await this.storage.upload(storageKey, file.buffer, file.mimetype);

    record.certificateStorageKey = storageKey;
    record.certificateFileName = file.originalname;
    record.certificateMimeType = file.mimetype;
    return this.externalLearningRepo.save(record);
  }

  async getExternalLearningCertificateStream(recordId: string) {
    const record = await this.getExternalLearningRecord(recordId);
    if (!record.certificateStorageKey) throw new NotFoundException("รายการนี้ไม่มีไฟล์ใบประกาศแนบไว้");
    const stream = await this.storage.getStream(record.certificateStorageKey);
    return { record, stream };
  }
}
