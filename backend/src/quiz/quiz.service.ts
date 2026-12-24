import { isPdpaExamCourseId } from "../common/pdpa-exam-course";
import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { MoreThan, Repository } from "typeorm";
import { Quiz, QuizProtectionLevel, QuizPublishStatus, QuizQuestion } from "./quiz.entity";
import { QUIZ_EVENT_TYPES, QuizAttemptEvent, QuizEventType } from "./quiz-attempt-event.entity";
import { QuizAttempt } from "./quiz-attempt.entity";
import { PresentedQuestion, QuizAttemptDraft } from "./quiz-attempt-draft.entity";
import { QuizSetAssignment } from "./quiz-set-assignment.entity";
import { EnrollmentsService } from "../enrollments/enrollments.service";
import { CertificatesService } from "../certificates/certificates.service";
import { ContentService } from "../content/content.service";
import { CoursesService } from "../courses/courses.module";
import { KeycloakAdminClient, displayName } from "../common/keycloak/keycloak-admin.client";
import { PracticalService } from "../practical/practical.module";
import { NotificationsService } from "../notifications/notifications.service";
// Entity-only import (not ProgressModule) — ProgressModule already imports
// PracticalModule (which this module also imports), so importing
// ProgressModule back here would be circular. Same convention
// progress.service.ts itself uses for TeamMembership/ManagerSkillEvaluation.
// Only needs a read (Workflow 29's "ตรวจ Manager Approval ถ้ากำหนด" gate),
// not the rest of ProgressService.
import { ManagerCourseEvaluation } from "../progress/manager-course-evaluation.entity";

export interface QuizSettings {
  chapterId?: string;
  lessonId?: string;
  examType?: "Quiz" | "Final Exam" | "Pre-test" | "Post-test";
  language?: "TH" | "EN" | "TH+EN";
  title?: string;
  description?: string;
  product?: string;
  level?: "101" | "201" | "301" | "401";
  targetAudience?: string[];
  version?: string;
  ownerUserId?: string;
  reviewerUserId?: string;
  randomizeQuestions?: boolean;
  shuffleChoices?: boolean;
  timeLimitMinutes?: number;
  maxAttempts?: number;
  showAnswersAfter?: boolean;
  showScoreImmediately?: boolean;
  keepBestScore?: boolean;
  requireLessonComplete?: boolean;
  preventBacktrack?: boolean;
  isScenarioBased?: boolean;
  issuesCertificate?: boolean;
  requireManagerApproval?: boolean;
  revealAnswersAfterAttempts?: number;
  questionsPerSet?: number;
  // ไม่ส่ง = คงค่าเดิมของข้อสอบ (ข้อสอบใหม่ได้ค่าเริ่มต้น light จากฐานข้อมูล)
  protectionLevel?: QuizProtectionLevel;
  // ไม่ส่ง = คงค่าเดิม, null = ล้างค่า
  secondsPerQuestion?: number | null;
}

@Injectable()
export class QuizService {
  constructor(
    @InjectRepository(Quiz) private quizRepo: Repository<Quiz>,
    @InjectRepository(QuizAttempt) private attemptRepo: Repository<QuizAttempt>,
    @InjectRepository(QuizAttemptDraft) private draftRepo: Repository<QuizAttemptDraft>,
    @InjectRepository(QuizSetAssignment) private setAssignmentRepo: Repository<QuizSetAssignment>,
    @InjectRepository(ManagerCourseEvaluation) private managerEvalRepo: Repository<ManagerCourseEvaluation>,
    private enrollments: EnrollmentsService,
    private certificates: CertificatesService,
    private content: ContentService,
    private courses: CoursesService,
    private keycloakAdmin: KeycloakAdminClient,
    private practicals: PracticalService,
    private notifications: NotificationsService,
    @InjectRepository(QuizAttemptEvent) private eventRepo?: Repository<QuizAttemptEvent>
  ) {}

  // Admin wizard's "ตั้งแบบทดสอบ" step (Section 0/9 of the plan). `settings`
  // is always the form's COMPLETE current state, not a partial patch — so
  // an omitted/undefined field here means "no limit"/"unset", not "leave
  // whatever was there before". Falling back to `existing` for these would
  // make it impossible to ever clear a maxAttempts/timeLimitMinutes once
  // set, since JSON.stringify drops undefined keys and the fallback would
  // silently keep resurrecting the old value.
  async upsertForCourse(
    courseId: string,
    passScore: number,
    questions: QuizQuestion[],
    settings: QuizSettings = {}
  ): Promise<Quiz> {
    await this.courses.assertCourseMutable(courseId);
    const existing = await this.quizRepo.findOneBy({ courseId });
    const authoritativeOwner = existing ? existing.ownerUserId : settings.ownerUserId;
    if (!authoritativeOwner?.trim()) {
      throw new BadRequestException("MISSING_DEPENDENCY: authenticated quiz creator identity is required");
    }
    if (settings.reviewerUserId && settings.reviewerUserId === authoritativeOwner) {
      throw new BadRequestException("Reviewer must be different from the quiz creator");
    }
    return this.quizRepo.save({
      ...existing,
      courseId,
      passScore,
      questions,
      // Saving the exam-builder form is never itself a publish/unpublish
      // action (see setPublishStatus) — a brand-new quiz (no `existing` row)
      // starts life as "draft" so it stays invisible to learners until an
      // admin explicitly publishes it; editing an existing quiz keeps
      // whatever status it already had.
      status: existing?.status ?? "draft",
      chapterId: settings.chapterId,
      lessonId: settings.lessonId,
      examType: settings.examType ?? "Quiz",
      language: settings.language ?? "TH",
      title: settings.title,
      description: settings.description,
      product: settings.product,
      level: settings.level,
      targetAudience: settings.targetAudience,
      version: settings.version || "v1.0",
      ownerUserId: authoritativeOwner,
      reviewerUserId: settings.reviewerUserId,
      // Default true (not false) as of the anti-AI-lookup hardening pass —
      // a fresh question/choice shuffle on every attempt (see
      // buildPresentedQuestions) makes it harder to just paste a shared
      // static answer key. An admin explicitly setting false still wins;
      // this only changes what a brand-new quiz gets when the form doesn't
      // send a value at all.
      randomizeQuestions: settings.randomizeQuestions ?? true,
      shuffleChoices: settings.shuffleChoices ?? true,
      timeLimitMinutes: settings.timeLimitMinutes,
      maxAttempts: settings.maxAttempts,
      showAnswersAfter: settings.showAnswersAfter ?? false,
      showScoreImmediately: settings.showScoreImmediately ?? true,
      keepBestScore: settings.keepBestScore ?? false,
      requireLessonComplete: settings.requireLessonComplete ?? false,
      preventBacktrack: settings.preventBacktrack ?? false,
      isScenarioBased: settings.isScenarioBased ?? false,
      issuesCertificate: settings.issuesCertificate ?? true,
      // Final certificate approval belongs to admin for every course.
      // Persist false as well as ignoring legacy true rows during issuance,
      // so the retired manager gate cannot reappear after an edit.
      requireManagerApproval: false,
      revealAnswersAfterAttempts: settings.revealAnswersAfterAttempts ?? 3,
      questionsPerSet: settings.questionsPerSet ?? 20,
      ...(settings.protectionLevel ? { protectionLevel: settings.protectionLevel } : {}),
      ...(settings.secondsPerQuestion !== undefined ? { secondsPerQuestion: settings.secondsPerQuestion } : {}),
    });
  }

  // Workflow 16, ขั้นตอน 12 "Publish Assessment" — a distinct action from
  // saving the exam-builder form (upsertForCourse never touches status on
  // its own). Publishing requires the exam set to actually be usable: at
  // least one "ready" question (draft/need_review questions are invisible
  // to learners anyway — see isQuestionReady) and a title, same bar
  // PublishCourseStep's checklist holds courses to.
  async setPublishStatus(courseId: string, status: QuizPublishStatus): Promise<Quiz> {
    await this.courses.assertCourseMutable(courseId);
    const quiz = await this.quizRepo.findOneBy({ courseId });
    if (!quiz) throw new NotFoundException("ยังไม่มีชุดข้อสอบสำหรับรายวิชานี้");
    if (status === "published") {
      const readyCount = quiz.questions.filter((q) => this.isQuestionReady(q.status)).length;
      if (readyCount === 0) {
        throw new BadRequestException("ต้องมีคำถามสถานะพร้อมใช้งานอย่างน้อย 1 ข้อก่อน Publish");
      }
      if (!quiz.title?.trim()) {
        throw new BadRequestException("ต้องตั้งชื่อชุดข้อสอบก่อน Publish");
      }
    }
    quiz.status = status;
    return this.quizRepo.save(quiz);
  }

  // Best score per course for this user, from real QuizAttempt history —
  // powers the Learning Path's "คะแนน" column without a new fabricated field.
  async getBestScoresForUser(userId: string): Promise<Record<string, number>> {
    const attempts = await this.attemptRepo.find({ where: { userId } });
    const best: Record<string, number> = {};
    for (const a of attempts) {
      if (!(a.courseId in best) || a.score > best[a.courseId]) best[a.courseId] = a.score;
    }
    return best;
  }

  async getForCourse(courseId: string): Promise<Quiz | null> {
    return this.quizRepo.findOneBy({ courseId });
  }

  // Admin correction tooling — lists one user's real attempt history for one
  // course so an admin can pick which attempt to correct (e.g. a grading
  // error), rather than only ever seeing the current best score.
  getAttemptsForUserCourse(userId: string, courseId: string): Promise<QuizAttempt[]> {
    return this.attemptRepo.find({ where: { userId, courseId }, order: { attemptedAt: "DESC" } });
  }

  /**
   * Admin-only correction of a historical QuizAttempt (e.g. a grading
   * mistake) — re-derives pass/fail and re-applies the exact same
   * enrollment/certificate consequences submit() would have applied, so a
   * corrected score doesn't just change a number on a report while the
   * real enrollment status/certificate silently stays wrong.
   */
  async correctAttempt(attemptId: string, dto: { score?: number; passed?: boolean }): Promise<QuizAttempt> {
    const attempt = await this.attemptRepo.findOneBy({ quizAttemptId: attemptId });
    if (!attempt) throw new NotFoundException("Quiz attempt not found");
    const quiz = await this.quizRepo.findOneBy({ courseId: attempt.courseId });
    if (!quiz) throw new NotFoundException("No quiz configured for this course");

    const newScore = dto.score ?? attempt.score;
    const newPassed = dto.passed ?? newScore >= quiz.passScore;
    await this.attemptRepo.update(attemptId, { score: newScore, passed: newPassed });

    // Same "keepBestScore" semantics submit() uses: if the quiz keeps the
    // best-ever attempt, a pass on ANY attempt (including this corrected
    // one) counts; otherwise only the most recent attempt's outcome does.
    const allAttempts = await this.attemptRepo.find({
      where: { userId: attempt.userId, courseId: attempt.courseId },
      order: { attemptedAt: "DESC" },
    });
    const effectivePassed = quiz.keepBestScore ? allAttempts.some((a) => a.passed) : allAttempts[0]?.passed ?? false;

    if (effectivePassed) {
      await this.enrollments.markPassed(attempt.enrollmentId);
      // Same practical-assessment gate as submit() — a corrected quiz score
      // alone can't mint a certificate while required hands-on work is
      // still unreviewed/unpassed.
      const practicalPending = await this.practicals.hasUnpassedRequiredPractical(attempt.userId, attempt.courseId);
      // Same relocated-Workshop gate as submit() — see
      // PracticalService.hasIncompleteRelocatedWorkshop's own comment (only
      // course 72 currently has an entry; every other course always gets
      // false back, unaffected).
      const relocatedWorkshopPending = await this.practicals.hasIncompleteRelocatedWorkshop(attempt.userId, attempt.courseId);
      if (quiz.issuesCertificate && !practicalPending && !relocatedWorkshopPending) {
        // 2026-08-26: no longer issues a real certificate directly — records
        // eligibility for admin approval instead (see
        // CertificatesService.recordPendingApproval). hasPendingOrIssued
        // covers both "already has a real cert" and "already has a pending
        // approval queued", same dedupe intent the old alreadyIssued check
        // had.
        const alreadyPendingOrIssued = await this.certificates.hasPendingOrIssued(attempt.userId, attempt.courseId);
        if (!alreadyPendingOrIssued) {
          const [course, kcUser] = await Promise.all([
            this.courses.get(attempt.courseId),
            this.keycloakAdmin.listAllUsers().then((users) => users.find((u) => u.id === attempt.userId)),
          ]);
          await this.certificates.recordPendingApproval(attempt.userId, displayName(kcUser), attempt.courseId, course.title);
        }
      }
    } else {
      await this.enrollments.markQuizFailed(attempt.enrollmentId);
    }

    return this.attemptRepo.findOneByOrFail({ quizAttemptId: attemptId });
  }

  // "draft"/"need_review" questions are the admin's in-progress exam-builder
  // state, not exam-ready — treated as if they don't exist yet for both the
  // learner-facing quiz and scoring (see submit() below). Undefined status
  // (quizzes authored before this field existed) counts as ready, so
  // existing working quizzes aren't suddenly hidden.
  // วิชา PDPA เท่านั้น: ถ้ามี draft ที่หมดเวลาไปแล้ว (เกินเวลา + grace เดิม 2 นาที) และผู้สอบไม่ได้ส่งเลย
  // (ปิดเบราว์เซอร์/หลุด) ให้ปิด draft เป็น attempt เดียวด้วยคำตอบที่ autosave ไว้ (ข้อว่างนับผิด) แทนการลบ
  // เพื่อไม่ให้มีทางเริ่มใหม่ เรียกจาก getForLearner/startAttempt (เวลาผู้สอบกลับเข้ามา) ใช้นาฬิกา server
  // ล้มเหลวเงียบ ๆ (ไม่มี enrollment ฯลฯ) = ปล่อย draft ไว้เฉยๆ ไม่กระทบวิชาอื่น
  private async finalizeExpiredPdpaDraft(quiz: Quiz, userId: string, courseId: string): Promise<void> {
    if (!quiz.timeLimitMinutes) return;
    if (!(await isPdpaExamCourseId(this.courses, courseId))) return;
    const draft = await this.draftRepo.findOneBy({ userId, courseId });
    if (!draft) return;
    const elapsedMinutes = (Date.now() - draft.startedAt.getTime()) / 60000;
    if (elapsedMinutes < quiz.timeLimitMinutes) return;
    try {
      const enrollment = (await this.enrollments.findAllForUser(userId)).find((e) => e.courseId === courseId && e.status !== "withdrawn");
      if (!enrollment) return;
      const answers = new Array(Math.max(0, ...draft.questionOrder) + 1).fill(-1);
      draft.questionOrder.forEach((originalQuestionIndex, displayIndex) => {
        const chosenDisplayChoice = draft.answers?.[displayIndex];
        if (chosenDisplayChoice === undefined || chosenDisplayChoice === null || chosenDisplayChoice < 0) return;
        const originalChoice = draft.presentedQuestions[displayIndex]?.choiceOrder?.[chosenDisplayChoice];
        if (originalChoice !== undefined) answers[originalQuestionIndex] = originalChoice;
      });
      const course = await this.courses.get(courseId).catch(() => null);
      await this.submit({
        userId,
        userDisplayName: enrollment.userDisplayName ?? userId,
        courseId,
        courseTitle: (course as any)?.title ?? courseId,
        enrollmentId: enrollment.enrollmentId,
        answers,
        presentedIndices: draft.questionOrder,
      });
    } catch {
      // ปล่อย draft ไว้ — จะลองปิดใหม่ครั้งถัดไปที่ผู้สอบเปิดหน้า
    }
  }

  private isQuestionReady(status?: string): boolean {
    return status !== "draft" && status !== "need_review";
  }

  // Learner-facing: never return correctIndex or explanation up front, or
  // the quiz answers leak straight through the network tab before
  // submission. When randomizeQuestions/shuffleChoices are on,
  // `questionOrder`/each question's `choiceOrder` carry the ORIGINAL
  // indices so the frontend can put answers back in storage order before
  // submitting — submit()'s scoring below never has to know shuffling
  // happened. Draft/need_review questions are excluded from `questionOrder`
  // entirely, so they're never shown and never counted (their ORIGINAL
  // index is simply absent from the order, which submit() also treats as
  // absent from scoring).
  // Multiple independent question-sets per course (Section: "สร้างแบบทดสอบของ
  // แต่ละรายวิชาไว้ 3 ชุด") — stored as ONE array in set order (e.g. a
  // questionsPerSet:20 course with 60 questions = indices 0-19 set 1, 20-39
  // set 2, 40-59 set 3), one random set picked per attempt so retaking after
  // a reveal+reset doesn't show the exact questions the learner just saw
  // answers for. A course whose questions.length isn't an exact multiple of
  // questionsPerSet (e.g. a course not yet updated to multiple sets) is
  // treated as ONE set spanning everything it has — unchanged, existing
  // behavior. questionsPerSet is per-quiz (not a fixed 20) so a course like
  // ENG-PRETEST, whose 6-domain x 5-question structure is native to 30, can
  // rotate 30-question sets instead of being forced into 20-question blocks
  // that would split a skill domain across sets.
  // excludeSetIndex (the set the learner's last attempt used) is left out of
  // the random draw whenever more than one set exists, so two consecutive
  // attempts never hand back the identical question set — still uniform
  // random among every OTHER set, not a fixed round-robin order.
  // forcedSetIndex (an admin's QuizSetAssignment for this learner) wins over
  // the random draw whenever it names a set that actually exists — e.g.
  // NET501's certification retake must use the specific other form the
  // admin picked, not merely "a different one".
  private countQuestionSets(totalQuestions: number, questionsPerSet: number): number {
    const SET_SIZE = questionsPerSet > 0 ? questionsPerSet : 20;
    return totalQuestions > 0 && totalQuestions % SET_SIZE === 0 ? totalQuestions / SET_SIZE : 1;
  }

  private pickQuestionSetRange(
    totalQuestions: number,
    questionsPerSet: number,
    excludeSetIndex?: number | null,
    forcedSetIndex?: number | null
  ): { start: number; end: number } {
    const SET_SIZE = questionsPerSet > 0 ? questionsPerSet : 20;
    const totalSets = this.countQuestionSets(totalQuestions, questionsPerSet);
    let chosenSet: number;
    if (totalSets > 1 && forcedSetIndex != null && forcedSetIndex >= 0 && forcedSetIndex < totalSets) {
      chosenSet = forcedSetIndex;
    } else if (totalSets > 1 && excludeSetIndex != null && excludeSetIndex >= 0 && excludeSetIndex < totalSets) {
      const pool = Array.from({ length: totalSets }, (_, i) => i).filter((i) => i !== excludeSetIndex);
      chosenSet = pool[Math.floor(Math.random() * pool.length)];
    } else {
      chosenSet = Math.floor(Math.random() * totalSets);
    }
    const start = totalSets === 1 ? 0 : chosenSet * SET_SIZE;
    const end = totalSets === 1 ? totalQuestions : start + SET_SIZE;
    return { start, end };
  }

  // Parses a question's skill/sub-skill for the skill-gap summary — only
  // questions actually authored with a `skill` field participate (most
  // existing quizzes' questions predate this and simply have none, so they
  // contribute nothing rather than a fabricated entry).
  private questionSkillTag(q: QuizQuestion): { skill: string; subSkill: string } | null {
    if (!q.skill) return null;
    const subSkillTag = q.tags?.find((t) => t.startsWith("SubSkill:"));
    const subSkill = subSkillTag ? subSkillTag.slice("SubSkill:".length) : q.skill;
    return { skill: q.skill, subSkill };
  }

  // Workflow 24 ข้อ "จบทุก Lesson -> เข้าสู่ Post-test": whether this learner
  // is allowed to see/take this quiz's real questions right now.
  // requireLessonComplete is the admin-configurable opt-in gate (any exam
  // type); examType:"Post-test" ALSO implies it automatically, so tagging a
  // quiz as a Post-test is sufficient on its own — an admin doesn't have to
  // separately remember to tick requireLessonComplete for the gate the label
  // itself implies. Previously this flag was only read by the frontend to
  // hide the quiz panel in the UI — getForLearner/startAttempt/submit never
  // checked it themselves, so calling the API directly bypassed the gate
  // entirely.
  private async isLessonGateOpen(quiz: Quiz, userId: string): Promise<boolean> {
    const gated = quiz.requireLessonComplete || quiz.examType === "Post-test";
    if (!gated) return true;
    return this.content.areAllChaptersComplete(userId, quiz.courseId);
  }

  // Shared by submit()'s maxAttempts/3-strikes checks AND getForLearner()'s
  // proactive "attempts exhausted" flag — same "since last reset" boundary
  // in both places (see submit()'s comment on why lifetime-all would be
  // wrong) so the count a learner sees before starting matches exactly what
  // submit() itself will enforce.
  async getAttemptsUsedSinceReset(userId: string, courseId: string): Promise<number> {
    // วิชา PDPA (สอบครั้งเดียว): การรีเซ็ตของผู้เรียน/ระบบไม่ล้างการนับ — ขอบเขตการนับขยับได้เฉพาะ
    // เมื่อ admin รีเซ็ต (กรณีฉุกเฉิน) วิชาอื่นใช้เส้นทางเดิมด้านล่างทุกประการ
    const lastResetAt = (await isPdpaExamCourseId(this.courses, courseId))
      ? await this.content.getLastAdminResetAt(userId, courseId)
      : await this.content.getLastResetAt(userId, courseId);
    return this.attemptRepo.count({
      where: { userId, courseId, ...(lastResetAt ? { attemptedAt: MoreThan(lastResetAt) } : {}) },
    });
  }

  private shuffle(n: number): number[] {
    const order = Array.from({ length: n }, (_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    return order;
  }

  // Shared by getForLearner (ephemeral preview) and startAttempt (the same
  // draw, but frozen into a QuizAttemptDraft so it survives a refresh) — one
  // random question-set draw + one random question/choice shuffle, kept in
  // exactly one place so the two callers can never drift out of sync.
  private buildPresentedQuestions(
    quiz: Quiz,
    excludeSetIndex?: number | null,
    forcedSetIndex?: number | null
  ): { questionOrder: number[]; questions: PresentedQuestion[] } {
    const { start, end } = this.pickQuestionSetRange(quiz.questions.length, quiz.questionsPerSet, excludeSetIndex, forcedSetIndex);
    const readyIndices = quiz.questions
      .map((_, i) => i)
      .filter((i) => i >= start && i < end && this.isQuestionReady(quiz.questions[i].status));
    const questionOrder = quiz.randomizeQuestions
      ? this.shuffle(readyIndices.length).map((i) => readyIndices[i])
      : readyIndices;
    const questions = questionOrder.map((i) => {
      const q = quiz.questions[i];
      const choiceOrder = quiz.shuffleChoices ? this.shuffle(q.choices.length) : q.choices.map((_, ci) => ci);
      return {
        questionText: q.questionText,
        questionType: q.questionType,
        points: q.points ?? 1,
        choiceOrder,
        choices: choiceOrder.map((ci) => q.choices[ci]),
      };
    });
    return { questionOrder, questions };
  }

  // ระดับการป้องกันที่ใช้จริง: วิชา PDPA ถูกบังคับเป็น off เสมอ (ไม่แตะข้อสอบ PDPA)
  // ค่าที่ไม่รู้จักถือเป็น light เพื่อไม่ให้ข้อมูลผิดทำให้ป้องกันหลุด
  async effectiveProtection(quiz: Quiz): Promise<QuizProtectionLevel> {
    if (await isPdpaExamCourseId(this.courses, quiz.courseId)) return "off";
    const v = quiz.protectionLevel;
    return v === "off" || v === "full" ? v : "light";
  }

  // ค่าป้องกันที่ส่งให้ผู้สอบ: เวลาต่อข้อใช้เฉพาะระดับ full (PDPA เป็น off เสมอจึงไม่มี)
  async learnerProtection(quiz: Quiz): Promise<{ protectionLevel: QuizProtectionLevel; secondsPerQuestion?: number }> {
    const protectionLevel = await this.effectiveProtection(quiz);
    const secs = quiz.secondsPerQuestion;
    return protectionLevel === "full" && typeof secs === "number" && secs >= 5 ? { protectionLevel, secondsPerQuestion: secs } : { protectionLevel };
  }

  // รับเหตุการณ์จากเบราว์เซอร์เป็นชุด — ตัดชนิดที่ไม่รู้จัก จำกัดจำนวนต่อคำขอและต่อคนต่อวิชา
  // วิชา PDPA และข้อสอบที่ปิดการป้องกันไม่เก็บอะไรเลย
  async recordEvents(
    courseId: string,
    userId: string,
    draftId: string | undefined,
    events: { type: string; questionNo?: number; counted?: boolean; detail?: string; at?: number }[]
  ): Promise<{ stored: number }> {
    if (!this.eventRepo) return { stored: 0 };
    const quiz = await this.quizRepo.findOneBy({ courseId });
    if (!quiz || (await this.effectiveProtection(quiz)) === "off") return { stored: 0 };
    const MAX_PER_USER_COURSE = 2000;
    const already = await this.eventRepo.count({ where: { courseId, userId } });
    const room = Math.max(0, MAX_PER_USER_COURSE - already);
    const now = Date.now();
    const rows = events
      .filter((e) => (QUIZ_EVENT_TYPES as readonly string[]).includes(e.type))
      .slice(0, Math.min(100, room))
      .map((e) => {
        const at = typeof e.at === "number" && e.at > now - 6 * 3600_000 && e.at <= now + 60_000 ? e.at : now;
        return this.eventRepo!.create({
          userId,
          courseId,
          draftId,
          type: e.type as QuizEventType,
          questionNo: Number.isInteger(e.questionNo) ? e.questionNo : undefined,
          counted: e.counted !== false,
          detail: typeof e.detail === "string" ? e.detail.slice(0, 200) : undefined,
          occurredAt: new Date(at),
        });
      });
    if (!rows.length) return { stored: 0 };
    await this.eventRepo.save(rows);
    return { stored: rows.length };
  }

  // แอดมินดูเหตุการณ์ของวิชา (กรองตามผู้สอบได้) — อ่านอย่างเดียว
  async listEvents(courseId: string, userId?: string) {
    if (!this.eventRepo) return [];
    return this.eventRepo.find({
      where: userId ? { courseId, userId } : { courseId },
      order: { occurredAt: "ASC" },
      take: 2000,
    });
  }

  async getForLearner(courseId: string, userId?: string) {
    const quiz = await this.quizRepo.findOneBy({ courseId });
    // A "draft" quiz (not yet Published — Workflow 16 ขั้นตอน 12) is treated
    // exactly like "no quiz configured": same null contract getForLearner
    // already used for courses with none, so the frontend's existing
    // "ยังไม่มีแบบทดสอบสำหรับรายวิชานี้" placeholder covers this for free.
    if (!quiz || quiz.status !== "published") return null;

    // Real, server-enforced version of the same gate the frontend's
    // requireLessonComplete UI check computes for itself — never send real
    // questions/answers down the wire while it's locked, since the frontend
    // check alone was only ever a display convenience, not access control.
    if (userId && !(await this.isLessonGateOpen(quiz, userId))) {
      return {
        quizId: quiz.quizId,
        title: quiz.title,
        examType: quiz.examType,
        passScore: quiz.passScore,
        timeLimitMinutes: quiz.timeLimitMinutes,
        maxAttempts: quiz.maxAttempts,
        attemptsUsed: undefined,
        showScoreImmediately: quiz.showScoreImmediately,
        preventBacktrack: quiz.preventBacktrack,
        ...(await this.learnerProtection(quiz)),
        isScenarioBased: quiz.isScenarioBased,
        requireLessonComplete: true,
        questionOrder: [],
        questions: [],
      };
    }

    // Proactive gate — lets the frontend show "คุณใช้สิทธิ์ทำแบบทดสอบครบแล้ว"
    // up front instead of only finding out via a submit()-time 400 after
    // filling out the whole form. userId is optional only so any old
    // caller that doesn't pass it keeps working (just without this field).
    if (userId) await this.finalizeExpiredPdpaDraft(quiz, userId, courseId);
    const attemptsUsed = userId ? await this.getAttemptsUsedSinceReset(userId, courseId) : undefined;

    // Whatever set the learner's most recent attempt on this course used —
    // excluded from this draw so a retake never repeats the same set (see
    // pickQuestionSetRange).
    const lastAttempt = userId
      ? await this.attemptRepo.findOne({ where: { userId, courseId }, order: { attemptedAt: "DESC" } })
      : null;
    const forced = userId ? await this.setAssignmentRepo.findOneBy({ userId, courseId }) : null;
    const { questionOrder, questions } = this.buildPresentedQuestions(quiz, lastAttempt?.setIndex, forced?.setIndex);

    return {
      quizId: quiz.quizId,
      title: quiz.title,
      examType: quiz.examType,
      passScore: quiz.passScore,
      timeLimitMinutes: quiz.timeLimitMinutes,
      maxAttempts: quiz.maxAttempts,
      attemptsUsed,
      showScoreImmediately: quiz.showScoreImmediately,
      preventBacktrack: quiz.preventBacktrack,
      ...(await this.learnerProtection(quiz)),
      isScenarioBased: quiz.isScenarioBased,
      requireLessonComplete: quiz.requireLessonComplete,
      questionOrder,
      questions,
    };
  }

  /**
   * Starts (or resumes) an Assessment Attempt: creates a QuizAttemptDraft
   * row the first time a learner opens this quiz, so there's a real record
   * of "started but not yet submitted" — and hands back the SAME frozen
   * question/choice order + whatever answers were autosaved on every later
   * call, instead of reshuffling a fresh draw each time (which would
   * silently desync from answers already picked). One draft per
   * user+course (see QuizAttemptDraft's unique constraint), so reopening
   * the quiz before submitting always resumes rather than duplicating.
   */
  async startAttempt(courseId: string, userId: string) {
    // Same "no quiz configured" contract as getForLearner (null, not a
    // 404) — most courses genuinely have none yet, and the frontend's
    // "ยังไม่มีแบบทดสอบสำหรับรายวิชานี้" placeholder relies on that.
    const quiz = await this.quizRepo.findOneBy({ courseId });
    if (!quiz || quiz.status !== "published") return null;

    // Same server-side gate as getForLearner — locked out before a
    // QuizAttemptDraft is ever created, so a learner can't get a frozen
    // question draw started early and just wait for lessons to unlock the
    // display around it.
    if (!(await this.isLessonGateOpen(quiz, userId))) {
      return {
        quizId: quiz.quizId,
        title: quiz.title,
        examType: quiz.examType,
        passScore: quiz.passScore,
        timeLimitMinutes: quiz.timeLimitMinutes,
        maxAttempts: quiz.maxAttempts,
        attemptsUsed: undefined,
        showScoreImmediately: quiz.showScoreImmediately,
        preventBacktrack: quiz.preventBacktrack,
        ...(await this.learnerProtection(quiz)),
        isScenarioBased: quiz.isScenarioBased,
        requireLessonComplete: true,
        questionOrder: [],
        questions: [],
        draftId: undefined,
        answers: [],
      };
    }

    await this.finalizeExpiredPdpaDraft(quiz, userId, courseId);
    const attemptsUsed = await this.getAttemptsUsedSinceReset(userId, courseId);
    // วิชา PDPA (สอบครั้งเดียว): สอบไปแล้วไม่สร้าง draft ใหม่และไม่ส่งข้อสอบกลับ (เก็บข้อมูลการสอบครั้งเดียว)
    if (attemptsUsed >= 1 && (await isPdpaExamCourseId(this.courses, courseId))) {
      return {
        quizId: quiz.quizId,
        title: quiz.title,
        examType: quiz.examType,
        passScore: quiz.passScore,
        timeLimitMinutes: quiz.timeLimitMinutes,
        maxAttempts: 1,
        attemptsUsed,
        showScoreImmediately: quiz.showScoreImmediately,
        preventBacktrack: quiz.preventBacktrack,
        ...(await this.learnerProtection(quiz)),
        isScenarioBased: quiz.isScenarioBased,
        requireLessonComplete: quiz.requireLessonComplete,
        questionOrder: [],
        questions: [],
        draftId: undefined,
        answers: [],
      };
    }
    const existing = await this.draftRepo.findOneBy({ userId, courseId });

    let questionOrder: number[];
    let questions: PresentedQuestion[];
    let draftId: string;

    if (existing) {
      questionOrder = existing.questionOrder;
      questions = existing.presentedQuestions;
      draftId = existing.draftId;
    } else {
      const lastAttempt = await this.attemptRepo.findOne({ where: { userId, courseId }, order: { attemptedAt: "DESC" } });
      const forced = await this.setAssignmentRepo.findOneBy({ userId, courseId });
      const built = this.buildPresentedQuestions(quiz, lastAttempt?.setIndex, forced?.setIndex);
      questionOrder = built.questionOrder;
      questions = built.questions;
      const saved = await this.draftRepo.save({ userId, courseId, questionOrder, presentedQuestions: questions, answers: {} });
      draftId = saved.draftId;
    }

    const draftAnswers = existing?.answers ?? {};
    const answers = questions.map((_, i) => draftAnswers[i] ?? -1);

    // วิชา PDPA กลับมาทำต่อจาก draft เดิม: ส่งเวลาที่เหลือจริง (นาฬิกา server) แทนเวลาเต็ม เพื่อไม่ให้นับถอยหลังเริ่มใหม่
    let timeLimitForClient = quiz.timeLimitMinutes;
    if (existing && quiz.timeLimitMinutes && (await isPdpaExamCourseId(this.courses, courseId))) {
      const elapsedMinutes = (Date.now() - existing.startedAt.getTime()) / 60000;
      timeLimitForClient = Math.max(1 / 60, quiz.timeLimitMinutes - elapsedMinutes);
    }

    return {
      quizId: quiz.quizId,
      title: quiz.title,
      examType: quiz.examType,
      passScore: quiz.passScore,
      timeLimitMinutes: timeLimitForClient,
      maxAttempts: quiz.maxAttempts,
      attemptsUsed,
      showScoreImmediately: quiz.showScoreImmediately,
      preventBacktrack: quiz.preventBacktrack,
      ...(await this.learnerProtection(quiz)),
      isScenarioBased: quiz.isScenarioBased,
      requireLessonComplete: quiz.requireLessonComplete,
      questionOrder,
      questions,
      draftId,
      answers,
    };
  }

  // Admin view for pinning a question set per learner: how many sets the
  // quiz splits into, plus every enrolled learner's pinned set (if any) and
  // the set their latest attempt actually used.
  async getSetAssignments(courseId: string) {
    const quiz = await this.quizRepo.findOneBy({ courseId });
    if (!quiz) throw new NotFoundException("รายวิชานี้ยังไม่มีแบบทดสอบ");
    const totalSets = this.countQuestionSets(quiz.questions.length, quiz.questionsPerSet);
    const [enrollments, assignments, attempts] = await Promise.all([
      this.enrollments.findAllForCourse(courseId),
      this.setAssignmentRepo.findBy({ courseId }),
      this.attemptRepo.find({ where: { courseId }, order: { attemptedAt: "DESC" } }),
    ]);
    const assignedByUser = new Map(assignments.map((a) => [a.userId, a.setIndex]));
    const learners = enrollments
      .filter((e) => e.status !== "withdrawn")
      .map((e) => {
        const mine = attempts.filter((a) => a.userId === e.userId);
        return {
          userId: e.userId,
          userDisplayName: e.userDisplayName,
          enrollmentStatus: e.status,
          assignedSetIndex: assignedByUser.get(e.userId) ?? null,
          attemptCount: mine.length,
          lastSetIndex: mine[0]?.setIndex ?? null,
          lastAttemptedAt: mine[0]?.attemptedAt ?? null,
          lastScore: mine[0]?.score ?? null,
        };
      });
    return { courseId, questionsPerSet: quiz.questionsPerSet, totalSets, learners };
  }

  // setIndex null = back to the random draw. Any in-progress draft is
  // discarded either way, since it froze its question set at start time
  // and would otherwise keep serving the old set until submitted.
  async setSetAssignment(courseId: string, userId: string, setIndex: number | null, assignedBy?: string) {
    const quiz = await this.quizRepo.findOneBy({ courseId });
    if (!quiz) throw new NotFoundException("รายวิชานี้ยังไม่มีแบบทดสอบ");
    if (setIndex != null) {
      const totalSets = this.countQuestionSets(quiz.questions.length, quiz.questionsPerSet);
      if (totalSets < 2) throw new BadRequestException("แบบทดสอบนี้มีชุดเดียว เลือกชุดไม่ได้");
      if (!Number.isInteger(setIndex) || setIndex < 0 || setIndex >= totalSets) {
        throw new BadRequestException(`ชุดข้อสอบต้องอยู่ระหว่าง 1–${totalSets}`);
      }
    }
    await this.draftRepo.delete({ userId, courseId });
    if (setIndex == null) {
      await this.setAssignmentRepo.delete({ userId, courseId });
      return { userId, courseId, assignedSetIndex: null };
    }
    await this.setAssignmentRepo.upsert({ userId, courseId, setIndex, assignedBy }, ["userId", "courseId"]);
    return { userId, courseId, assignedSetIndex: setIndex };
  }

  // Autosave for one answered question (Section: "บันทึกคำตอบชั่วคราว") — a
  // sparse per-question PATCH rather than resending the whole answers array,
  // so a flaky connection only risks losing the single in-flight keystroke's
  // worth of change, not the entire attempt.
  async saveDraftAnswer(courseId: string, userId: string, questionIndex: number, choiceIndex: number): Promise<{ saved: true }> {
    const draft = await this.draftRepo.findOneBy({ userId, courseId });
    if (!draft) {
      throw new NotFoundException("ยังไม่ได้เริ่มทำแบบทดสอบนี้ — กรุณาเปิดหน้าแบบทดสอบใหม่อีกครั้ง");
    }
    if (await isPdpaExamCourseId(this.courses, courseId)) {
      const quiz = await this.quizRepo.findOneBy({ courseId });
      if (quiz?.timeLimitMinutes && Date.now() - draft.startedAt.getTime() >= quiz.timeLimitMinutes * 60000) {
        throw new BadRequestException("หมดเวลาทำแบบทดสอบ ไม่สามารถแก้ไขคำตอบได้");
      }
    }
    if (questionIndex < 0 || questionIndex >= draft.presentedQuestions.length) {
      throw new BadRequestException("ลำดับคำถามไม่ถูกต้อง");
    }
    await this.draftRepo.update(draft.draftId, { answers: { ...draft.answers, [questionIndex]: choiceIndex } });
    return { saved: true };
  }

  // Explicit "I'm abandoning this attempt" signal (learner closes the quiz
  // modal without submitting) — deletes the in-progress draft so the NEXT
  // startAttempt() draws a genuinely fresh question/choice shuffle instead
  // of resuming the same frozen order forever. Distinct from an accidental
  // page refresh, which never calls this and correctly keeps resuming the
  // same draft (see startAttempt's own comment) — only a deliberate close
  // counts as "start over," not every reload. A no-op (not an error) if no
  // draft exists, since closing right after already submitting is a normal,
  // harmless case to hit this from.
  async abandonDraft(courseId: string, userId: string): Promise<{ ok: true }> {
    // วิชา PDPA (สอบครั้งเดียว): ไม่ลบ draft เมื่อปิดหน้าต่าง เพื่อให้เวลานับต่อจากเดิมและเริ่มใหม่ไม่ได้
    if (await isPdpaExamCourseId(this.courses, courseId)) return { ok: true };
    await this.draftRepo.delete({ userId, courseId });
    return { ok: true };
  }

  /**
   * Scores the submission server-side, records a QuizAttempt (real history
   * for the Retry Loop), and on pass: marks the enrollment passed + issues
   * a Certificate. On fail: marks the enrollment back to in-progress, same
   * as the Retry Loop already did before this feature existed.
   *
   * Scoring is now weighted by each question's `points` (Section 5 of the
   * plan) instead of every question counting equally.
   */
  async getAttemptDetail(attemptId: string) {
    const a = await this.attemptRepo.findOneBy({ quizAttemptId: attemptId });
    if (!a) throw new NotFoundException("ไม่พบการสอบครั้งนี้");
    return {
      quizAttemptId: a.quizAttemptId,
      userId: a.userId,
      courseId: a.courseId,
      score: a.score,
      passed: a.passed,
      attemptedAt: a.attemptedAt,
      tabSwitchCount: a.tabSwitchCount ?? null,
      skillBreakdown: a.skillBreakdown ?? null,
      detailAvailable: !!a.answerDetail,
      items: a.answerDetail ?? [],
    };
  }

  async submit(params: Parameters<QuizService["submitAttempt"]>[0]) {
    if (!(await isPdpaExamCourseId(this.courses, params.courseId))) return this.submitAttempt(params);
    // Serialize the quota check and committed attempt across all backend replicas.
    return this.attemptRepo.manager.transaction(async (manager) => {
      const [lock] = await manager.query("SELECT pg_try_advisory_xact_lock(hashtext($1), hashtext($2)) AS locked", [`pdpa-submit:${params.courseId}`, params.userId]);
      if (!lock?.locked) throw new BadRequestException("กำลังบันทึกผลสอบ กรุณารอสักครู่");
      return this.submitAttempt(params);
    });
  }

  private async submitAttempt(params: {
    userId: string;
    userDisplayName: string;
    courseId: string;
    courseTitle: string;
    enrollmentId: string;
    answers: number[];
    // Which original quiz.questions indices getForLearner() actually
    // presented for this attempt (its questionOrder, unsorted) — needed so
    // a 3-question-set course only gets scored/revealed against the ONE
    // 20-question set the learner actually saw, not all 60 stored
    // questions. Optional + defaults to "every ready question" so older
    // clients that don't send it keep the pre-existing single-set
    // behavior exactly as before.
    presentedIndices?: number[];
    // How many times the learner's tab/window lost focus during this
    // attempt (see frontend visibilitychange listener) — optional/nullable
    // so older clients that don't send it just record null, same "absent
    // means not tracked yet" convention as setIndex/skillBreakdown above.
    tabSwitchCount?: number;
  }): Promise<{
    score: number;
    passed: boolean;
    certificateId?: string;
    // Workflow 29 ขั้นตอน "แสดงสิ่งที่ยังขาด" — set only when passed but no
    // certificateId came back: the learner passed the quiz itself, but the
    // cert is still gated on something else (required practical work,
    // manager approval). Lets the frontend explain WHY, instead of the
    // banner just going quiet with no certificate and no explanation.
    certificatePending?: boolean;
    certificateBlockedReasons?: string[];
    correctAnswers?: number[];
    explanations?: (string | undefined)[];
    skillBreakdown?: { skill: string; subSkill: string; correct: boolean }[];
    quizAttemptId: string;
  }> {
    const quiz = await this.quizRepo.findOneBy({ courseId: params.courseId });
    if (!quiz || quiz.status !== "published") throw new NotFoundException("No quiz configured for this course");

    // Hard stop — closes the same gate getForLearner/startAttempt already
    // refuse to send real questions past; without this, submit() itself
    // was still reachable directly (e.g. replaying a captured request) even
    // though the UI never let a learner reach the form.
    if (!(await this.isLessonGateOpen(quiz, params.userId))) {
      throw new BadRequestException("ต้องเรียนให้ครบทุกบทเรียนก่อนจึงจะทำแบบทดสอบนี้ได้");
    }

    // Enforces `timeLimitMinutes` server-side (Workflow 16 ขั้นตอน 5) — a
    // grace buffer absorbs normal network/submit latency without opening a
    // real loophole (a learner who genuinely ran out of time and stalls a
    // few minutes past the limit still gets rejected). The stale draft is
    // deleted so the NEXT startAttempt() builds a fresh one instead of
    // resuming a draft that's already timed out (drafts are unique per
    // user+course).
    // วิชา PDPA (สอบครั้งเดียว): หมดเวลา = รับคำตอบเท่าที่มี (ข้อว่างนับผิด) เป็น attempt เดียว ห้ามลบ draft
    // แล้วให้เริ่มใหม่ เวลาตัดสินจากนาฬิกา server (draft.startedAt ที่ server ตั้ง) ไม่เชื่อ client
    const pdpaOneTime = await isPdpaExamCourseId(this.courses, params.courseId);
    const pdpaDraft = pdpaOneTime ? await this.draftRepo.findOneBy({ userId: params.userId, courseId: params.courseId }) : null;
    let pdpaTimedOut = false;
    if (quiz.timeLimitMinutes) {
      const draft = pdpaOneTime ? pdpaDraft : await this.draftRepo.findOneBy({ userId: params.userId, courseId: params.courseId });
      if (draft) {
        const elapsedMinutes = (Date.now() - draft.startedAt.getTime()) / 60000;
        const GRACE_MINUTES = 2;
        if (pdpaOneTime) {
          pdpaTimedOut = elapsedMinutes >= quiz.timeLimitMinutes;
        } else if (elapsedMinutes > quiz.timeLimitMinutes + GRACE_MINUTES) {
          await this.draftRepo.delete({ userId: params.userId, courseId: params.courseId });
          throw new BadRequestException("หมดเวลาทำแบบทดสอบ กรุณาเริ่มทำใหม่");
        }
      }
    }

    // Counted SINCE THE LAST RESET (same boundary as the 3-strikes check
    // below), not lifetime-all — otherwise a reset (chapters + this quiz,
    // manual or automatic) would relock the chapters but leave maxAttempts
    // permanently exhausted forever, silently locking the learner out for
    // good. QuizAttempt rows themselves are never deleted (real history for
    // the Manager Dashboard); only the counting WINDOW moves.
    // วิชา PDPA: สอบได้ครั้งเดียวเสมอ (บังคับที่ server แม้ quizzes.maxAttempts ไม่ได้ตั้ง) และต้องตอบครบทุกข้อ
    const effectiveMaxAttempts = pdpaOneTime ? 1 : quiz.maxAttempts;
    if (effectiveMaxAttempts) {
      const attemptsUsed = await this.getAttemptsUsedSinceReset(params.userId, params.courseId);
      if (attemptsUsed >= effectiveMaxAttempts) {
        throw new BadRequestException(
          pdpaOneTime
            ? "แบบทดสอบนี้สอบได้ครั้งเดียวเท่านั้น และคุณได้ส่งคำตอบไปแล้ว"
            : `ใช้สิทธิ์ทำแบบทดสอบครบ ${quiz.maxAttempts} ครั้งแล้วสำหรับรายวิชานี้`
        );
      }
    }
    if (pdpaOneTime) {
      if (!pdpaDraft) throw new BadRequestException("ต้องเริ่มทำแบบทดสอบก่อนส่งคำตอบ");
      const order = pdpaDraft.questionOrder;
      const presented = params.presentedIndices;
      if (presented && (presented.length !== order.length || new Set(presented).size !== order.length || presented.some((i) => !order.includes(i)))) {
        throw new BadRequestException("ชุดคำถามไม่ตรงกับแบบทดสอบที่เริ่มไว้");
      }
      params = { ...params, presentedIndices: order };
      if (pdpaTimedOut) {
        // After the deadline only answers already persisted by the server count.
        const savedAnswers = new Array(quiz.questions.length).fill(-1);
        order.forEach((original, display) => {
          const chosen = pdpaDraft.answers?.[display];
          const originalChoice = pdpaDraft.presentedQuestions[display]?.choiceOrder?.[chosen];
          if (originalChoice !== undefined) savedAnswers[original] = originalChoice;
        });
        params.answers = savedAnswers;
      }
    }
    if (pdpaOneTime && !pdpaTimedOut) {
      const required = quiz.questions
        .map((q, i) => ({ q, i }))
        .filter(({ q, i }) => (!params.presentedIndices || params.presentedIndices.includes(i)) && this.isQuestionReady(q.status));
      const unanswered = required.filter(({ q, i }) => !Number.isInteger(params.answers[i]) || params.answers[i] < 0 || params.answers[i] >= q.choices.length);
      if (unanswered.length > 0) {
        throw new BadRequestException(
          `ต้องตอบให้ครบทุกข้อก่อนส่งแบบทดสอบ (ตอบแล้ว ${required.length - unanswered.length}/${required.length} ข้อ)`
        );
      }
    }

    // Restricted to the presented set (see presentedIndices' comment above)
    // — otherwise a 3-question-set course would score/count against all 60
    // stored questions instead of just the 20 the learner actually answered.
    const presentedSet = params.presentedIndices ? new Set(params.presentedIndices) : null;
    const wasPresented = (i: number) => !presentedSet || presentedSet.has(i);

    // Draft/need_review questions never counted toward the denominator
    // either — otherwise a question the learner was never shown (see
    // getForLearner above) would still silently drag their score down.
    const totalPoints = quiz.questions.reduce(
      (sum, q, i) => (wasPresented(i) && this.isQuestionReady(q.status) ? sum + (q.points ?? 1) : sum),
      0
    );
    const earnedPoints = quiz.questions.reduce(
      (sum, q, i) =>
        wasPresented(i) && this.isQuestionReady(q.status) && params.answers[i] === q.correctIndex ? sum + (q.points ?? 1) : sum,
      0
    );
    const score = totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 100) : 0;

    // Same range this attempt's questions came from — recorded so the NEXT
    // getForLearner() call knows which set to exclude (see
    // pickQuestionSetRange). Derived independently rather than trusting a
    // client-sent index, same reasoning as scoring against presentedIndices.
    const setIndex =
      quiz.questionsPerSet > 0 && params.presentedIndices && params.presentedIndices.length > 0
        ? Math.floor(Math.min(...params.presentedIndices) / quiz.questionsPerSet)
        : null;

    const skillBreakdown = quiz.questions
      .map((q, i) => {
        if (!wasPresented(i) || !this.isQuestionReady(q.status)) return null;
        const tag = this.questionSkillTag(q);
        if (!tag) return null;
        return {
          skill: tag.skill,
          subSkill: tag.subSkill,
          correct: params.answers[i] === q.correctIndex,
          weight: q.weight ?? q.points ?? 1,
        };
      })
      .filter((x): x is { skill: string; subSkill: string; correct: boolean; weight: number } => x !== null);

    let detailNo = 0;
    const answerDetail = quiz.questions.flatMap((q, i) => {
      if (!wasPresented(i) || !this.isQuestionReady(q.status)) return [];
      const picked = params.answers[i];
      return [
        {
          no: ++detailNo,
          questionText: q.questionText,
          choices: q.choices,
          selectedIndex: typeof picked === "number" && picked >= 0 ? picked : null,
          correctIndex: q.correctIndex,
          correct: picked === q.correctIndex,
          points: q.points ?? 1,
        },
      ];
    });

    const savedAttempt = await this.attemptRepo.save({
      userId: params.userId,
      courseId: params.courseId,
      enrollmentId: params.enrollmentId,
      score,
      passed: score >= quiz.passScore,
      tabSwitchCount: params.tabSwitchCount ?? null,
      setIndex,
      skillBreakdown: skillBreakdown.length > 0 ? skillBreakdown : null,
      answerDetail: answerDetail.length > 0 ? answerDetail : null,
    });

    // The in-progress draft (if any — older clients that never called
    // startAttempt won't have one) is now consumed: this submission is the
    // real QuizAttempt record from here on.
    await this.draftRepo.delete({ userId: params.userId, courseId: params.courseId });

    // "Keep best score" means the learner's best-ever attempt is what
    // decides pass/fail and certificate issuance from here on — a later,
    // lower-scoring retake can't take away a pass they already earned.
    let effectiveScore = score;
    if (quiz.keepBestScore) {
      const priorAttempts = await this.attemptRepo.find({
        where: { userId: params.userId, courseId: params.courseId },
      });
      effectiveScore = Math.max(score, ...priorAttempts.map((a) => a.score));
    }
    const passed = effectiveScore >= quiz.passScore;

    // Force-reveal after N attempts (revealAnswersAfterAttempts), on top of
    // whatever showAnswersAfter already does. When revealAnswersOnAutoReset
    // is true (the default), this counts attempts SINCE THE LAST RESET — the
    // same boundary submit()'s maxAttempts check already uses — so pressing
    // "รีเซ็ตบทเรียนของฉัน" naturally makes the reveal disappear again,
    // since the counter drops back to 0. When false, it counts lifetime
    // attempts instead, so a reveal earned once is never taken back.
    let answersRevealed = false;
    if (quiz.revealAnswersAfterAttempts && quiz.revealAnswersAfterAttempts > 0) {
      const attemptsForReveal = quiz.revealAnswersOnAutoReset
        ? await this.getAttemptsUsedSinceReset(params.userId, params.courseId)
        : await this.attemptRepo.count({ where: { userId: params.userId, courseId: params.courseId } });
      answersRevealed = attemptsForReveal >= quiz.revealAnswersAfterAttempts;
    }
    const revealNow = quiz.showAnswersAfter || answersRevealed;

    // Kept as full-length arrays (indexable by original question index, same
    // convention the frontend already relies on via questionOrder) but only
    // the PRESENTED indices get a real value — the other two question sets'
    // answers must never leak through here even though they live in the
    // same stored `quiz.questions` array.
    const correctAnswers = revealNow
      ? quiz.questions.map((q, i) => (wasPresented(i) ? q.correctIndex : undefined))
      : undefined;
    const explanations = revealNow
      ? quiz.questions.map((q, i) => (wasPresented(i) ? q.explanation : undefined))
      : undefined;

    const skillBreakdownOrUndefined = skillBreakdown.length > 0 ? skillBreakdown : undefined;

    if (passed) {
      await this.enrollments.markPassed(params.enrollmentId);
      // Workflow 28 ("การประเมินโดยหัวหน้า") ขั้นตอน 1-2: "พนักงานเรียนจบ
      // หลักสูตร" -> "ระบบแจ้งหัวหน้างาน" — จุดเดียวกับที่ enrollment กลาย
      // เป็น "passed" ทั่วทั้งระบบ, ไม่บล็อค submit() ถ้าแจ้งเตือนพลาด
      // (เช่น หา manager ไม่เจอ) เพราะไม่ใช่เงื่อนไขที่ทำให้สอบผ่าน/ไม่ผ่าน
      this.notifications
        .notifyManagerCourseCompleted(params.userId, params.userDisplayName, params.courseId, params.courseTitle, params.tabSwitchCount)
        .catch(() => undefined);
      // ขั้น "ปฏิบัติจริง": ถ้าวิชานี้มีงานปฏิบัติภาคบังคับที่ยังไม่ผ่าน
      // การสอบผ่าน quiz อย่างเดียวยังไม่พอ — certificate จะออกให้ตอน
      // PracticalService.review() ตรวจงานชิ้นสุดท้ายผ่านแทน (วิชาที่ไม่ได้
      // ตั้งงานปฏิบัติไว้ ไม่กระทบ: ออกทันทีเหมือนเดิมทุกอย่าง)
      const practicalPending = await this.practicals.hasUnpassedRequiredPractical(params.userId, params.courseId);
      // 2026-09 NDPP2000 Workshop relocation regression fix: course 72's
      // certificate ALSO requires the relocated Workshop Lesson (now a real
      // seat-booked session under courseId 115) be completed — see
      // PracticalService.hasIncompleteRelocatedWorkshop's own comment. Every
      // course other than 72 always gets false back here, unaffected.
      const relocatedWorkshopPending = await this.practicals.hasIncompleteRelocatedWorkshop(params.userId, params.courseId);
      // Certificate issuance is now owned by the admin approval queue.
      // Manager assessment remains useful learning evidence, but no longer
      // blocks a passed learner from appearing in that queue.
      if (quiz.issuesCertificate && !practicalPending && !relocatedWorkshopPending) {
        // With keepBestScore, `passed` here reflects the best-EVER attempt,
        // not necessarily this one — so a course already passed once keeps
        // calling submit() "passed" on every later retake, including failing
        // ones. Without this check, every one of those retakes would queue
        // up a duplicate pending-approval row (recordPendingApproval's own
        // dedupe would actually catch that too, but checking for an
        // already-ISSUED cert here first lets a repeat-pass return the real
        // certificateId immediately instead of re-reporting "pending" for a
        // course the learner already has an approved certificate for).
        const existingCerts = await this.certificates.findForUser(params.userId);
        const existing = existingCerts.find((c) => c.courseId === params.courseId);
        if (existing) {
          return { score, passed, certificateId: existing.certificateId, correctAnswers, explanations, skillBreakdown: skillBreakdownOrUndefined, quizAttemptId: savedAttempt.quizAttemptId };
        }
        // 2026-08-26: passing no longer issues a real certificate on the
        // spot — it records eligibility for admin approval instead (see
        // CertificatesService.recordPendingApproval / .approve()). Reuses
        // the existing certificatePending/certificateBlockedReasons
        // response contract (originally built for the practical/manager-
        // approval gates above) so the frontend's already-existing "ยังไม่
        // ได้รับใบประกาศนียบัตร — ..." messaging needs no changes at all.
        await this.certificates.recordPendingApproval(params.userId, params.userDisplayName, params.courseId, params.courseTitle);
        return {
          score,
          passed,
          certificatePending: true,
          certificateBlockedReasons: ["รอแอดมินอนุมัติใบประกาศนียบัตร"],
          correctAnswers,
          explanations,
          skillBreakdown: skillBreakdownOrUndefined,
          quizAttemptId: savedAttempt.quizAttemptId,
        };
      }
      if (quiz.issuesCertificate && (practicalPending || relocatedWorkshopPending)) {
        const certificateBlockedReasons: string[] = [];
        if (practicalPending) certificateBlockedReasons.push("ต้องทำงานปฏิบัติภาคบังคับให้ผ่านก่อนจึงจะได้รับใบประกาศนียบัตร");
        if (relocatedWorkshopPending) certificateBlockedReasons.push("ต้องเข้าร่วม Workshop (NDPP2000) ให้ครบก่อนจึงจะได้รับใบประกาศนียบัตร");
        return {
          score,
          passed,
          certificatePending: true,
          certificateBlockedReasons,
          correctAnswers,
          explanations,
          skillBreakdown: skillBreakdownOrUndefined,
          quizAttemptId: savedAttempt.quizAttemptId,
        };
      }
      return { score, passed, correctAnswers, explanations, skillBreakdown: skillBreakdownOrUndefined, quizAttemptId: savedAttempt.quizAttemptId };
    }

    await this.enrollments.markQuizFailed(params.enrollmentId);

    // The only reset mechanism now is the employee's own "รีเซ็ตบทเรียนของฉัน"
    // button (content.controller.ts's POST /chapters/reset, gated by
    // ContentService.getSelfServiceResetGate) — repeatedly failing the quiz
    // no longer auto-resets chapters on its own; a failed attempt here just
    // stays a failed attempt.
    return { score, passed, correctAnswers, explanations, skillBreakdown: skillBreakdownOrUndefined, quizAttemptId: savedAttempt.quizAttemptId };
  }
}
