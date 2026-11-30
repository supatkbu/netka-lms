import { Body, Controller, ForbiddenException, Get, Param, Patch, Post, Put, Query, Req } from "@nestjs/common";
import { IsArray, IsBoolean, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Min, ValidateNested } from "class-validator";
import { Type } from "class-transformer";
import { QuizService } from "./quiz.service";
import { Roles } from "../auth/roles.guard";
import { EnrollmentsService } from "../enrollments/enrollments.service";
import { DepartmentService } from "../department/department.service";

const DEPARTMENT_RESTRICTED_EXAM_COURSE_IDS = new Set(["157", "158"]);
const EXAM_ALLOWED_DEPARTMENTS = new Set(["Solution", "Sales&Business"]);

const QUESTION_TYPES = ["Multiple Choice", "True/False", "Scenario"];
const DIFFICULTIES = ["easy", "medium", "hard"];
const QUESTION_STATUSES = ["draft", "ready", "need_review"];
const EXAM_TYPES = ["Quiz", "Final Exam", "Pre-test", "Post-test"];
const LANGUAGES = ["TH", "EN", "TH+EN"];
const LEVELS = ["101", "201", "301", "401", "501"];

class QuestionDto {
  @IsString()
  @IsNotEmpty()
  questionText: string;

  @IsArray()
  @IsString({ each: true })
  choices: string[];

  @IsInt()
  correctIndex: number;

  @IsOptional() @IsIn(QUESTION_TYPES) questionType?: string;
  @IsOptional() @IsNumber() points?: number;
  @IsOptional() @IsIn(DIFFICULTIES) difficulty?: string;
  @IsOptional() @IsString() skill?: string;
  @IsOptional() @IsNumber() weight?: number;
  @IsOptional() @IsArray() @IsString({ each: true }) tags?: string[];
  @IsOptional() @IsString() explanation?: string;
  @IsOptional() @IsIn(QUESTION_STATUSES) status?: string;
  @IsOptional() @IsString() sourceQuestionId?: string;
}

class QuizEventDto {
  @IsString()
  @IsNotEmpty()
  type: string;

  @IsOptional()
  @IsInt()
  questionNo?: number;

  @IsOptional()
  @IsBoolean()
  counted?: boolean;

  @IsOptional()
  @IsString()
  detail?: string;

  @IsOptional()
  @IsNumber()
  at?: number;
}

class RecordQuizEventsDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsOptional()
  @IsString()
  draftId?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuizEventDto)
  events: QuizEventDto[];
}

class UpsertQuizDto {
  @IsOptional()
  @IsNumber()
  passScore?: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuestionDto)
  questions: QuestionDto[];

  @IsOptional() @IsString() chapterId?: string;
  @IsOptional() @IsString() lessonId?: string;
  @IsOptional() @IsIn(EXAM_TYPES) examType?: string;
  @IsOptional() @IsIn(LANGUAGES) language?: string;
  @IsOptional() @IsString() title?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() product?: string;
  @IsOptional() @IsIn(LEVELS) level?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) targetAudience?: string[];
  @IsOptional() @IsString() version?: string;
  @IsOptional() @IsString() reviewerUserId?: string;

  @IsOptional() @IsBoolean() randomizeQuestions?: boolean;
  @IsOptional() @IsBoolean() shuffleChoices?: boolean;
  @IsOptional() @IsInt() timeLimitMinutes?: number;
  @IsOptional() @IsInt() maxAttempts?: number;
  @IsOptional() @IsBoolean() showAnswersAfter?: boolean;
  @IsOptional() @IsBoolean() showScoreImmediately?: boolean;
  @IsOptional() @IsBoolean() keepBestScore?: boolean;
  @IsOptional() @IsBoolean() requireLessonComplete?: boolean;
  @IsOptional() @IsBoolean() preventBacktrack?: boolean;
  @IsOptional() @IsIn(["off", "light", "full"]) protectionLevel?: "off" | "light" | "full";
  // null = ล้างค่า (ไม่จำกัดเวลาต่อข้อ); ไม่ส่ง = คงค่าเดิม
  @IsOptional() @IsInt() @Min(5) secondsPerQuestion?: number | null;
  @IsOptional() @IsBoolean() isScenarioBased?: boolean;
  @IsOptional() @IsBoolean() issuesCertificate?: boolean;
  @IsOptional() @IsBoolean() requireManagerApproval?: boolean;
  @IsOptional() @IsInt() revealAnswersAfterAttempts?: number;
  @IsOptional() @IsInt() questionsPerSet?: number;
}

class SubmitQuizDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsString()
  @IsNotEmpty()
  userDisplayName: string;

  @IsString()
  @IsNotEmpty()
  courseTitle: string;

  @IsString()
  @IsNotEmpty()
  enrollmentId: string;

  @IsArray()
  @IsInt({ each: true })
  answers: number[];

  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  presentedIndices?: number[];

  @IsOptional()
  @IsInt()
  tabSwitchCount?: number;
}

class StartQuizDto {
  @IsString()
  @IsNotEmpty()
  userId: string;
}

class AbandonQuizDto {
  @IsString()
  @IsNotEmpty()
  userId: string;
}

class SaveDraftAnswerDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsInt()
  questionIndex: number;

  @IsInt()
  choiceIndex: number;
}

class SetAssignmentDto {
  // null/omitted = clear the pin (back to the random set draw).
  @IsOptional()
  @IsInt()
  @Min(0)
  setIndex?: number | null;
}

class CorrectAttemptDto {
  @IsOptional()
  @IsNumber()
  score?: number;

  @IsOptional()
  @IsBoolean()
  passed?: boolean;
}

// Best score per course for a user — separate top-level route since it's
// not scoped to one course (unlike everything else in this controller).
@Controller("quiz-attempts")
export class QuizAttemptsController {
  constructor(private readonly service: QuizService) {}

  // Previously no ownership check — any logged-in user could pass ANY
  // userId and read that user's best score per course. Self-or-admin only
  // (not admin-only like the two admin correction routes below) since a
  // learner legitimately needs to see their own scores.
  @Get(":userId/scores")
  getScores(@Param("userId") userId: string, @Req() req: any) {
    const isAdmin = req.user?.roles?.includes("admin");
    if (!isAdmin && req.user?.sub !== userId) {
      throw new ForbiddenException("ดูคะแนนของผู้อื่นไม่ได้");
    }
    return this.service.getBestScoresForUser(userId);
  }

  // Admin correction tooling — real attempt history for one user+course so
  // an admin can pick which attempt to correct.
  @Get()
  @Roles("admin")
  getAttempts(@Query("userId") userId: string, @Query("courseId") courseId: string) {
    return this.service.getAttemptsForUserCourse(userId, courseId);
  }

  @Get(":attemptId/detail")
  @Roles("admin")
  getAttemptDetail(@Param("attemptId") attemptId: string) {
    return this.service.getAttemptDetail(attemptId);
  }

  @Patch(":attemptId")
  @Roles("admin")
  correctAttempt(@Param("attemptId") attemptId: string, @Body() dto: CorrectAttemptDto) {
    return this.service.correctAttempt(attemptId, dto);
  }
}

// GET   /courses/:id/quiz            — learner fetches questions (answers stripped)
// POST  /courses/:id/quiz            — admin authors/replaces the quiz
// PATCH /courses/:id/quiz/publish    — admin publishes the quiz (Workflow 16 ขั้นตอน 12)
// PATCH /courses/:id/quiz/unpublish  — admin reverts the quiz to draft
// POST  /courses/:id/quiz/start      — learner starts/resumes an in-progress attempt
// PATCH /courses/:id/quiz/draft      — learner autosaves one answer
// POST  /courses/:id/quiz/abandon    — learner closed without submitting, discards the draft
// POST  /courses/:id/quiz/submit     — learner submits answers, scored server-side
@Controller("courses/:id/quiz")
export class QuizController {
  constructor(
    private readonly service: QuizService,
    private readonly enrollments: EnrollmentsService,
    private readonly departments: DepartmentService
  ) {}

  // Deployment-scoped lock: stable course IDs survive shortname changes.
  // Enforce against authenticated roles, not the userId supplied in a request.
  private assertExamAvailability(req: any, courseId: string): void {
    const locked = (process.env.QUIZ_ADMIN_ONLY_COURSE_IDS ?? "").split(",").map((id) => id.trim()).filter(Boolean);
    const isAdmin = Array.isArray(req.user?.roles) && req.user.roles.includes("admin");
    if (locked.includes(courseId) && !isAdmin) {
      throw new ForbiddenException("แบบทดสอบนี้เปิดให้เฉพาะผู้ดูแลระบบ (admin) เท่านั้น");
    }
  }

  // Shared ownership+enrollment gate for every learner-facing route below:
  // a caller may only act as themselves (unless admin), and — unless
  // admin — must actually be enrolled in the course. Previously none of
  // these routes checked either, so any logged-in user could pass ANY
  // userId in the query/body and view or submit answers on someone else's
  // behalf, including for a course they were never enrolled in themselves.
  private async assertLearnerAccess(req: any, userId: string, courseId: string): Promise<void> {
    this.assertExamAvailability(req, courseId);
    const isAdmin = req.user?.roles?.includes("admin");
    if (userId !== req.user?.sub && !isAdmin) {
      throw new ForbiddenException("ทำแบบทดสอบแทนผู้อื่นไม่ได้");
    }
    if (!isAdmin && !(await this.enrollments.isEnrolled(userId, courseId))) {
      throw new ForbiddenException("ต้องลงทะเบียนเรียนรายวิชานี้ก่อนทำแบบทดสอบ");
    }
    if (!isAdmin && DEPARTMENT_RESTRICTED_EXAM_COURSE_IDS.has(courseId)) {
      const membership = await this.departments.getUserDepartment(userId);
      if (!membership || !EXAM_ALLOWED_DEPARTMENTS.has(membership.department)) {
        throw new ForbiddenException("แบบทดสอบนี้เปิดให้เฉพาะพนักงานแผนก Solution (SO) และ Sales&Business (Presales) เท่านั้น");
      }
    }
  }

  @Get()
  async getForLearner(@Param("id") courseId: string, @Query("userId") userId: string | undefined, @Req() req: any) {
    this.assertExamAvailability(req, courseId);
    if (userId) await this.assertLearnerAccess(req, userId, courseId);
    return this.service.getForLearner(courseId, userId);
  }

  // Admin-only: the full quiz row including each question's correctIndex —
  // getForLearner() above strips that deliberately, so editing an existing
  // exam set (Question Builder step) needs its own endpoint rather than
  // reusing the learner one.
  @Get("admin")
  @Roles("admin")
  getForAdmin(@Param("id") courseId: string) {
    return this.service.getForCourse(courseId);
  }

  @Post()
  @Roles("admin")
  upsert(@Param("id") courseId: string, @Body() dto: UpsertQuizDto, @Req() req: any) {
    return this.service.upsertForCourse(courseId, dto.passScore ?? 80, dto.questions as any, {
      chapterId: dto.chapterId,
      lessonId: dto.lessonId,
      examType: dto.examType as any,
      language: dto.language as any,
      title: dto.title,
      description: dto.description,
      product: dto.product,
      level: dto.level as any,
      targetAudience: dto.targetAudience,
      version: dto.version,
      ownerUserId: req.user?.sub,
      reviewerUserId: dto.reviewerUserId,
      randomizeQuestions: dto.randomizeQuestions,
      shuffleChoices: dto.shuffleChoices,
      timeLimitMinutes: dto.timeLimitMinutes,
      maxAttempts: dto.maxAttempts,
      showAnswersAfter: dto.showAnswersAfter,
      showScoreImmediately: dto.showScoreImmediately,
      keepBestScore: dto.keepBestScore,
      requireLessonComplete: dto.requireLessonComplete,
      preventBacktrack: dto.preventBacktrack,
      isScenarioBased: dto.isScenarioBased,
      issuesCertificate: dto.issuesCertificate,
      requireManagerApproval: dto.requireManagerApproval,
      revealAnswersAfterAttempts: dto.revealAnswersAfterAttempts,
      questionsPerSet: dto.questionsPerSet,
      protectionLevel: dto.protectionLevel,
      secondsPerQuestion: dto.secondsPerQuestion,
    });
  }

  @Patch("publish")
  @Roles("admin")
  publish(@Param("id") courseId: string) {
    return this.service.setPublishStatus(courseId, "published");
  }

  @Patch("unpublish")
  @Roles("admin")
  unpublish(@Param("id") courseId: string) {
    return this.service.setPublishStatus(courseId, "draft");
  }

  // Admin pins which question set (e.g. NET501 form A/B/C) a learner gets.
  @Get("sets")
  @Roles("admin")
  getSetAssignments(@Param("id") courseId: string) {
    return this.service.getSetAssignments(courseId);
  }

  @Put("sets/:userId")
  @Roles("admin")
  setSetAssignment(@Param("id") courseId: string, @Param("userId") userId: string, @Body() dto: SetAssignmentDto, @Req() req: any) {
    return this.service.setSetAssignment(courseId, userId, dto.setIndex ?? null, req.user?.sub);
  }

  @Post("start")
  async start(@Param("id") courseId: string, @Body() dto: StartQuizDto, @Req() req: any) {
    await this.assertLearnerAccess(req, dto.userId, courseId);
    return this.service.startAttempt(courseId, dto.userId);
  }

  @Patch("draft")
  async saveDraft(@Param("id") courseId: string, @Body() dto: SaveDraftAnswerDto, @Req() req: any) {
    await this.assertLearnerAccess(req, dto.userId, courseId);
    return this.service.saveDraftAnswer(courseId, dto.userId, dto.questionIndex, dto.choiceIndex);
  }

  // Learner closed the quiz modal without submitting — discards the
  // in-progress draft so the next open draws a fresh shuffle instead of
  // resuming the same frozen question order (see QuizService.abandonDraft).
  @Post("abandon")
  async abandon(@Param("id") courseId: string, @Body() dto: AbandonQuizDto, @Req() req: any) {
    await this.assertLearnerAccess(req, dto.userId, courseId);
    return this.service.abandonDraft(courseId, dto.userId);
  }

  // เบราว์เซอร์รายงานเหตุการณ์ระหว่างทำข้อสอบเป็นชุด (ไม่มีผลต่อคะแนน)
  @Post("events")
  async recordEvents(@Param("id") courseId: string, @Body() dto: RecordQuizEventsDto, @Req() req: any) {
    await this.assertLearnerAccess(req, dto.userId, courseId);
    return this.service.recordEvents(courseId, dto.userId, dto.draftId, dto.events ?? []);
  }

  // แอดมินดูเหตุการณ์ของวิชา (กรองตามผู้สอบด้วย ?userId=)
  @Get("events")
  @Roles("admin")
  listEvents(@Param("id") courseId: string, @Query("userId") userId?: string) {
    return this.service.listEvents(courseId, userId);
  }

  @Post("submit")
  async submit(@Param("id") courseId: string, @Body() dto: SubmitQuizDto, @Req() req: any) {
    await this.assertLearnerAccess(req, dto.userId, courseId);
    return this.service.submit({
      userId: dto.userId,
      userDisplayName: dto.userDisplayName,
      courseId,
      courseTitle: dto.courseTitle,
      enrollmentId: dto.enrollmentId,
      answers: dto.answers,
      presentedIndices: dto.presentedIndices,
      tabSwitchCount: dto.tabSwitchCount,
    });
  }
}
