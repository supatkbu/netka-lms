import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { ManagerCourseEvaluation } from "./manager-course-evaluation.entity";
import { CourseMeta } from "../courses/course-meta.entity";
import { Quiz } from "../quiz/quiz.entity";
import { QuizAttempt } from "../quiz/quiz-attempt.entity";
import { ContentService } from "../content/content.service";
// Entity-only imports (not PracticalModule) — PracticalModule now imports
// NotificationsModule (Workflow 29's certificate-issued notification), which
// imports TeamModule, which imports THIS module (ProgressModule, for the
// Team Dashboard's individualProgress rows) — importing PracticalModule back
// here closed that into a real circular module dependency (confirmed at
// runtime: "Nest cannot create the ProgressModule instance... imports array
// is undefined"). Same avoidance pattern as TeamMembership/ManagerSkillEvaluation
// below — just needs read access to 2 tables, not the rest of PracticalService.
import { PracticalAssessment } from "../practical/practical-assessment.entity";
import { PracticalAttempt } from "../practical/practical-attempt.entity";
// Repository injected directly rather than importing TeamModule/TeamService
// — TeamModule needs computeOverallProgress below for the Team Dashboard's
// individualProgress rows, so importing TeamModule back here would be a
// circular module dependency (same reasoning as content.controller.ts's
// identical TeamMembership-direct-injection comment). This just needs one
// lookup, not the whole service.
import { TeamMembership } from "../team/team-membership.entity";
// Entity-only import — Workflow 28 ("การประเมินโดยหัวหน้า") ขั้นตอน "ให้คะแนน
// Skill" writes into the SAME table SkillEvaluationService/SkillGapService
// already read from (SkillGapService.recomputeForUser calls
// skillEvaluations.latestBySkill on every read — live-computed, no separate
// "update Skill Report" step needed once this row exists). Not importing
// SkillEvaluationModule for the same circular-dependency reason as
// TeamMembership above (it also imports TeamModule).
import { ManagerSkillEvaluation } from "../skill-evaluation/manager-skill-evaluation.entity";

export interface OverallProgressComponent {
  percent: number;
  weight: number;
  applicable: boolean;
}

export interface OverallProgressBreakdown {
  lesson: OverallProgressComponent;
  assessment: OverallProgressComponent;
  lab: OverallProgressComponent;
  manager: OverallProgressComponent;
  overallPercent: number;
  requiredActivityPercent: number;
}

// Workflow 27 ("Course Progress") — สร้าง Overall Progress ถ่วงน้ำหนักจาก 4
// องค์ประกอบจริง (ไม่ใช่ค่าคงที่/เดา): Lesson Completion, Assessment (Quiz),
// Lab/Assignment (Practical), Manager Assessment ใหม่ (ManagerCourseEvaluation
// ด้านบน — คนละตัวกับ ManagerSkillEvaluation ที่ประเมินรายทักษะสำหรับ Skill
// Gap Engine). ผลลัพธ์นี้เป็น "ตัวเลขแสดงคู่กัน" เท่านั้น — เกณฑ์ผ่านวิชา/
// การออก certificate จริง (QuizService.submit + PracticalService.review)
// ยังคงใช้ตรรกะเดิม (สอบผ่าน + งานปฏิบัติภาคบังคับผ่าน) ไม่ถูกแทนที่ ตามที่
// ยืนยันกับผู้ใช้แล้ว.
@Injectable()
export class ProgressService {
  constructor(
    @InjectRepository(ManagerCourseEvaluation) private evalRepo: Repository<ManagerCourseEvaluation>,
    @InjectRepository(CourseMeta) private courseMetaRepo: Repository<CourseMeta>,
    @InjectRepository(Quiz) private quizRepo: Repository<Quiz>,
    @InjectRepository(QuizAttempt) private quizAttemptRepo: Repository<QuizAttempt>,
    @InjectRepository(TeamMembership) private membershipRepo: Repository<TeamMembership>,
    @InjectRepository(ManagerSkillEvaluation) private skillEvalRepo: Repository<ManagerSkillEvaluation>,
    @InjectRepository(PracticalAssessment) private practicalAssessmentRepo: Repository<PracticalAssessment>,
    @InjectRepository(PracticalAttempt) private practicalAttemptRepo: Repository<PracticalAttempt>,
    private content: ContentService
  ) {}

  // --- Authorization — เดียวกับ SkillEvaluationService.canEvaluate/canView
  // (หัวหน้าจริงของ user คนนั้นตาม TeamMembership หรือ admin เท่านั้น) ---
  async canEvaluate(callerId: string, callerRoles: string[], targetUserId: string): Promise<boolean> {
    if (callerRoles?.includes("admin")) return true;
    const membership = await this.membershipRepo.findOneBy({ userId: targetUserId });
    return !!membership && membership.managerId === callerId;
  }

  async canView(callerId: string, callerRoles: string[], targetUserId: string): Promise<boolean> {
    if (callerId === targetUserId) return true;
    return this.canEvaluate(callerId, callerRoles, targetUserId);
  }

  // --- Manager Course Evaluation (Workflow 27 "ดึงผลประเมินจากหัวหน้า" +
  // Workflow 28 "การประเมินโดยหัวหน้า" เต็มรูปแบบ) ---

  // Workflow 28 ขั้นตอน 4-9: รับ 3 มิติการประเมิน (การนำไปใช้งานจริง/คุณภาพ
  // งาน/พฤติกรรม) + ข้อเสนอแนะ + คะแนน Skill (ถ้ามี) ในการ "ส่งผลประเมิน"
  // ครั้งเดียว — `score` รวม derive จากค่าเฉลี่ย 3 มิติเสมอ (ไม่รับจาก client
  // ตรงๆ, เดียวกับแนวทาง PracticalService.review ที่ derive score จาก
  // rubricScores) ส่วน skillScores เขียนแยกเป็น ManagerSkillEvaluation คนละ
  // แถวต่อ skill (Workflow 28 ขั้นตอน 7 "ให้คะแนน Skill" -> ขั้นตอน 11
  // "อัปเดต Skill Report" — อัปเดตอัตโนมัติเพราะ SkillGapService.recomputeForUser
  // อ่านค่าล่าสุดสดทุกครั้งที่เปิดดู ไม่ต้อง trigger เพิ่ม).
  async createCourseEvaluation(dto: {
    userId: string;
    courseId: string;
    evaluatorId: string;
    evaluatorDisplayName?: string;
    applicationScore: number;
    qualityScore: number;
    behaviorScore: number;
    comment?: string;
    skillScores?: { skillName: string; score: number }[];
  }): Promise<ManagerCourseEvaluation> {
    const score = (dto.applicationScore + dto.qualityScore + dto.behaviorScore) / 3;
    const [saved] = await Promise.all([
      this.evalRepo.save(
        this.evalRepo.create({
          userId: dto.userId,
          courseId: dto.courseId,
          evaluatorId: dto.evaluatorId,
          evaluatorDisplayName: dto.evaluatorDisplayName,
          applicationScore: dto.applicationScore,
          qualityScore: dto.qualityScore,
          behaviorScore: dto.behaviorScore,
          score,
          comment: dto.comment,
        })
      ),
      dto.skillScores?.length
        ? this.skillEvalRepo.save(
            dto.skillScores.map((s) =>
              this.skillEvalRepo.create({
                userId: dto.userId,
                evaluatorId: dto.evaluatorId,
                evaluatorDisplayName: dto.evaluatorDisplayName,
                skillName: s.skillName,
                score: s.score,
              })
            )
          )
        : Promise.resolve([]),
    ]);
    return saved;
  }

  listCourseEvaluations(userId: string, courseId: string): Promise<ManagerCourseEvaluation[]> {
    return this.evalRepo.find({ where: { userId, courseId }, order: { evaluatedAt: "DESC" } });
  }

  // ค่าล่าสุดเท่านั้น — เดียวกับ SkillEvaluationService.latestBySkill: การ
  // ประเมินคือภาพ ณ ปัจจุบัน ไม่ใช่ประวัติสะสม
  private async latestCourseEvaluation(userId: string, courseId: string): Promise<ManagerCourseEvaluation | null> {
    const rows = await this.listCourseEvaluations(userId, courseId);
    return rows[0] ?? null;
  }

  // --- Overall Progress (Workflow 27 ขั้นตอน 6-7: "คำนวณตาม Weight ของ
  // Course" + "สร้าง Overall Progress") ---
  //
  // แต่ละองค์ประกอบมี applicable flag: เมื่อ course ไม่มีองค์ประกอบนั้นจริง
  // (เช่น ยังไม่มีบทเรียน หรือไม่มี Quiz/งานปฏิบัติภาคบังคับตั้งไว้เลย)
  // จะไม่ถูกนับเป็น "0%" ที่ดึงคะแนนรวมตกอย่างไม่เป็นธรรม แต่ตัด weight
  // ของมันออกและกระจาย weight ที่เหลือใหม่ตามสัดส่วน — ยกเว้น Manager
  // Assessment ซึ่งถือว่า "applicable เสมอ" ตามเจตนาของ workflow (เป็น 0%
  // จนกว่าหัวหน้าจะประเมินจริง ไม่ใช่ถูกยกเว้น เพราะทุกวิชาควรมีการประเมิน
  // จากหัวหน้าได้เสมอในหลักการ).
  async computeOverallProgress(userId: string, courseId: string): Promise<OverallProgressBreakdown> {
    const [meta, chapters, completedLessonIds, quiz, quizAttempts, requiredLabAssessments, labAttempts, latestManagerEval] =
      await Promise.all([
        this.courseMetaRepo.findOneBy({ courseId }),
        this.content.listChapters(courseId),
        this.content.getLessonProgress(userId, courseId),
        this.quizRepo.findOneBy({ courseId }),
        this.quizAttemptRepo.find({ where: { userId, courseId } }),
        this.practicalAssessmentRepo.find({ where: { courseId, isPublished: true, isRequired: true } }),
        this.practicalAttemptRepo.find({ where: { userId, courseId } }),
        this.latestCourseEvaluation(userId, courseId),
      ]);

    // Ratio against total Lessons across every Chapter, not Chapters
    // themselves — every course is now authored as a single Chapter holding
    // many Lessons (see Workflow 11's per-Lesson restructure), so a
    // Chapter-completion ratio here would only ever read 0% or 100%, never
    // anything reflecting a learner partway through.
    const lessonsPerChapter = await Promise.all(chapters.map((ch) => this.content.listLessons(ch.chapterId)));
    const totalLessons = lessonsPerChapter.reduce((sum, ls) => sum + ls.length, 0);
    const hasLessons = totalLessons > 0;
    const lessonPercent = hasLessons ? (completedLessonIds.length / totalLessons) * 100 : 0;

    const hasQuiz = !!quiz && quiz.status === "published";
    const assessmentPercent = hasQuiz && quizAttempts.length ? Math.max(...quizAttempts.map((a) => a.score)) : 0;

    const hasLab = requiredLabAssessments.length > 0;
    const labPercent = hasLab
      ? requiredLabAssessments.reduce((sum, a) => {
          const mine = labAttempts.filter((t) => t.assessmentId === a.assessmentId && t.score !== null && t.score !== undefined);
          const best = mine.length ? Math.max(...mine.map((t) => t.score as number)) : 0;
          return sum + (a.maxScore > 0 ? (best / a.maxScore) * 100 : 0);
        }, 0) / requiredLabAssessments.length
      : 0;

    const managerPercent = latestManagerEval?.score ?? 0;

    const weights = {
      lesson: meta?.progressWeightLesson ?? 30,
      assessment: meta?.progressWeightAssessment ?? 30,
      lab: meta?.progressWeightLab ?? 30,
      manager: meta?.progressWeightManager ?? 10,
    };

    const components = {
      lesson: { percent: Math.round(lessonPercent * 10) / 10, weight: weights.lesson, applicable: hasLessons },
      assessment: { percent: Math.round(assessmentPercent * 10) / 10, weight: weights.assessment, applicable: hasQuiz },
      lab: { percent: Math.round(labPercent * 10) / 10, weight: weights.lab, applicable: hasLab },
      manager: { percent: Math.round(managerPercent * 10) / 10, weight: weights.manager, applicable: true },
    };

    const applicableWeightSum = Object.values(components)
      .filter((c) => c.applicable)
      .reduce((s, c) => s + c.weight, 0);
    const completedRequiredActivities =
      completedLessonIds.length +
      (hasQuiz && quizAttempts.length > 0 ? 1 : 0) +
      requiredLabAssessments.filter((assessment) =>
        labAttempts.some((attempt) => attempt.assessmentId === assessment.assessmentId && attempt.status === "passed")
      ).length;
    const totalRequiredActivities = totalLessons + (hasQuiz ? 1 : 0) + requiredLabAssessments.length;
    const requiredActivityPercent = totalRequiredActivities > 0
      ? Math.round((completedRequiredActivities / totalRequiredActivities) * 100)
      : 0;

    const overallPercent =
      applicableWeightSum > 0
        ? Object.values(components)
            .filter((c) => c.applicable)
            .reduce((s, c) => s + (c.percent * c.weight) / applicableWeightSum, 0)
        : 0;

    return { ...components, overallPercent: Math.round(overallPercent * 10) / 10, requiredActivityPercent };
  }
}
