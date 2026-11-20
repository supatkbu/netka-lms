import { isPdpaExamCourseId } from "../common/pdpa-exam-course";
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { In, Not, Repository } from "typeorm";
import { randomUUID } from "crypto";
import { Chapter } from "./chapter.entity";
import { CompletionRule, Lesson, LessonType } from "./lesson.entity";
import { ContentFile, ContentStatus, ContentType, ContentVisibility, DocumentType } from "./content-file.entity";
import { ContentAcknowledgment } from "./content-acknowledgment.entity";
import { VideoWatchProgress } from "./video-watch-progress.entity";
import { DocumentReadProgress } from "./document-read-progress.entity";
import { LearningTimeDaily } from "./learning-time-daily.entity";
import { bangkokDateKey, weekStartDateKeyBangkok } from "../common/due-status";
import { ContentFileReviewStatus, ContentFileVersion } from "./content-file-version.entity";
import { ChapterProgress } from "./chapter-progress.entity";
import { LessonProgress } from "./lesson-progress.entity";
import { LearningResetLog } from "./learning-reset-log.entity";
import { MinioStorageClient } from "../common/storage/minio.client";
import { Quiz } from "../quiz/quiz.entity";
import { QuizAttempt } from "../quiz/quiz-attempt.entity";
// Entity-only imports (not TrainingSessionsModule/Service) — see
// content.module.ts's comment on why importing that module here would be
// circular (it pulls in NotificationsModule -> TeamModule -> ContentModule).
import { TrainingSession } from "../training-sessions/training-session.entity";
import { TrainingSessionBooking } from "../training-sessions/training-session-booking.entity";
import { CertificatesService } from "../certificates/certificates.service";
import { CoursesService } from "../courses/courses.module";

// Enforced per contentType even though Nest's FileInterceptor only takes one
// global ceiling (set to the largest of these, 2GB, at the controller) —
// matches the plan's per-type caps instead of one size fits all.
const MAX_SIZE_BY_TYPE: Record<ContentType, number> = {
  Video: 2 * 1024 * 1024 * 1024,
  Document: 100 * 1024 * 1024,
  Slide: 100 * 1024 * 1024,
  Lab: 200 * 1024 * 1024,
  H5P: 200 * 1024 * 1024,
};

// Reading pace used for the Workflow 26 read-progress target below — kept
// equal to the frontend's own READING_CHARS_PER_MINUTE (learning/[id]/
// page.tsx), which uses this same constant purely to render the live
// countdown number while a document is open. This copy is the one that
// actually matters: it drives recordReadProgress's real, persisted
// readPercent/status, which is what gates the "mark lesson complete" button.
const READING_CHARS_PER_MINUTE = 500;

// Workflow 13 ข้อ 3 "ระบบตรวจสอบไฟล์" — เดิม frontend มีแค่ accept="..." บน
// input (แค่ hint ของเบราว์เซอร์ เลี่ยงได้ง่ายถ้ายิง API ตรงๆ) ไม่เคยมีการ
// ตรวจสอบจริงฝั่ง backend เลย รายการนามสกุลเดียวกับ ACCEPTED_EXTENSIONS ใน
// UploadContentStep.tsx — เพิ่มเป็นการตรวจสอบจริงคู่กัน ไม่กระทบไฟล์เดิมที่
// อัปโหลดไปแล้ว (เช็คเฉพาะตอนอัปโหลดใหม่)
const ALLOWED_EXTENSIONS = [".mp4", ".mov", ".pdf", ".pptx", ".docx", ".xlsx", ".png", ".jpg", ".jpeg", ".zip", ".h5p"];

// How long a presigned content download URL (getPresignedDownloadUrl below)
// stays valid before MinIO itself starts rejecting requests against it —
// short enough to limit exposure if a URL leaks (a signed URL is a bearer
// credential for that one object until it expires — no per-request auth
// check happens once it's handed out), long enough that a normal viewing
// session's Range requests (native <video> seeking) don't get cut off
// mid-watch. The frontend also proactively re-requests a fresh URL well
// before this expires for long videos (see learning/[id]/page.tsx) rather
// than relying on this alone to cover arbitrarily long sessions.
const CONTENT_PRESIGNED_URL_TTL_SECONDS = Number(process.env.CONTENT_PRESIGNED_URL_TTL_SECONDS) || 20 * 60;

export interface ByteRange {
  start: number;
  end: number; // inclusive
}

// HTTP Range support for content-file streaming (video seeking/scrubbing).
// Parses a single-range `Range: bytes=...` request header against the
// object's real total size and returns one of:
//   - null       — no Range header, or its syntax doesn't match `bytes=`
//                  at all. Per RFC 7233 §3.1 malformed syntax means the
//                  header is ignored and the request is served as an
//                  ordinary full 200 response, not an error.
//   - "unsatisfiable" — it parsed, but is out of bounds (start beyond the
//                  end of the file, or start > end, or the file is empty).
//                  Caller must respond 416 Range Not Satisfiable.
//   - {start, end} — a concrete, inclusive, 0-indexed byte range clamped
//                  to the object's actual last byte.
// Only single ranges are handled (multipart "bytes=0-10,20-30" isn't —
// no real HTML5 <video> player ever sends more than one range in practice,
// and adding multipart/byteranges response support would be a lot of
// complexity for a case that never actually happens here), but the three
// common single-range forms browsers use are all covered: "start-end",
// "start-" (to EOF), and "-suffixLength" (last N bytes).
export function parseRangeHeader(rangeHeader: string | undefined, totalSize: number): ByteRange | "unsatisfiable" | null {
  if (!rangeHeader) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!match) return null; // malformed -> ignore, serve full file

  const [, startStr, endStr] = match;
  if (startStr === "" && endStr === "") return null; // "bytes=-" — malformed, ignore

  let start: number;
  let end: number;
  if (startStr === "") {
    // Suffix range, e.g. "bytes=-500" -> last 500 bytes of the file.
    if (totalSize <= 0) return "unsatisfiable";
    const suffixLength = Number(endStr);
    start = Math.max(0, totalSize - suffixLength);
    end = totalSize - 1;
  } else {
    start = Number(startStr);
    end = endStr === "" ? totalSize - 1 : Number(endStr);
  }

  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= totalSize) {
    return "unsatisfiable";
  }
  return { start, end: Math.min(end, totalSize - 1) };
}

// Workflow 12 (การอัปโหลดวิดีโอ) — thumbnail/subtitle are small side files
// attached alongside a Video upload, validated the same way as the main
// file but against their own (much smaller) extension/size lists.
const THUMBNAIL_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp"];
const THUMBNAIL_MAX_SIZE = 5 * 1024 * 1024;
const SUBTITLE_EXTENSIONS = [".vtt", ".srt"];
const SUBTITLE_MAX_SIZE = 2 * 1024 * 1024;

export interface UploadContentFileInput {
  lessonId: string;
  fileName: string;
  contentType: ContentType;
  documentType?: DocumentType;
  language: "TH" | "EN" | "TH+EN";
  title: string;
  description?: string;
  characterCount?: number;
  product?: string;
  category?: string;
  level?: "101" | "201" | "301" | "401" | "501";
  targetAudience?: string[];
  tags?: string[];
  version?: string;
  ownerUserId?: string;
  reviewerUserId?: string;
  contentExpiresAt?: string;
  externalLink?: string;
  videoDurationSeconds?: number;
  videoResolution?: string;
  requireSequential?: boolean;
  isFreePreview?: boolean;
  requireReadAcknowledgment?: boolean;
  published?: boolean;
  visibility?: ContentVisibility;
  uploadedBy?: string;
}

@Injectable()
export class ContentService {
  private readonly logger = new Logger(ContentService.name);

  constructor(
    @InjectRepository(Chapter) private chapterRepo: Repository<Chapter>,
    @InjectRepository(Lesson) private lessonRepo: Repository<Lesson>,
    @InjectRepository(ContentFile) private fileRepo: Repository<ContentFile>,
    @InjectRepository(ContentAcknowledgment) private ackRepo: Repository<ContentAcknowledgment>,
    @InjectRepository(VideoWatchProgress) private watchProgressRepo: Repository<VideoWatchProgress>,
    @InjectRepository(DocumentReadProgress) private readProgressRepo: Repository<DocumentReadProgress>,
    @InjectRepository(ContentFileVersion) private versionRepo: Repository<ContentFileVersion>,
    @InjectRepository(ChapterProgress) private progressRepo: Repository<ChapterProgress>,
    @InjectRepository(LessonProgress) private lessonProgressRepo: Repository<LessonProgress>,
    @InjectRepository(LearningTimeDaily) private learningTimeDailyRepo: Repository<LearningTimeDaily>,
    @InjectRepository(LearningResetLog) private resetLogRepo: Repository<LearningResetLog>,
    @InjectRepository(Quiz) private quizRepo: Repository<Quiz>,
    @InjectRepository(QuizAttempt) private quizAttemptRepo: Repository<QuizAttempt>,
    @InjectRepository(TrainingSession) private trainingSessionRepo: Repository<TrainingSession>,
    @InjectRepository(TrainingSessionBooking) private trainingSessionBookingRepo: Repository<TrainingSessionBooking>,
    private storage: MinioStorageClient,
    private certificates: CertificatesService,
    private courses: CoursesService
  ) {}

  private async assertLessonMutable(lessonId: string): Promise<void> {
    const courseId = await this.getCourseIdForLesson(lessonId);
    if (!courseId) throw new NotFoundException("Lesson or owning course not found");
    await this.courses.assertCourseMutable(courseId);
  }

  private async assertContentFileMutable(file: ContentFile): Promise<void> {
    await this.assertLessonMutable(file.lessonId);
  }

  listChapters(courseId: string): Promise<Chapter[]> {
    return this.chapterRepo.find({ where: { courseId }, order: { order: "ASC" } });
  }

  async createChapter(courseId: string, title: string, objective?: string, order?: number): Promise<Chapter> {
    await this.courses.assertCourseMutable(courseId);
    const count = await this.chapterRepo.count({ where: { courseId } });
    return this.chapterRepo.save(this.chapterRepo.create({ courseId, title, objective, order: order ?? count }));
  }

  async updateChapter(chapterId: string, title?: string, objective?: string): Promise<Chapter> {
    const chapter = await this.chapterRepo.findOneByOrFail({ chapterId });
    await this.courses.assertCourseMutable(chapter.courseId);
    if (title !== undefined) chapter.title = title;
    if (objective !== undefined) chapter.objective = objective;
    return this.chapterRepo.save(chapter);
  }

  // Move a Chapter up/down within its Course by swapping `order` with the
  // adjacent sibling — the only reorder mechanism that existed before this
  // was "delete and recreate in the right sequence," since order was
  // otherwise only ever set once, at creation time.
  async moveChapter(chapterId: string, direction: "up" | "down"): Promise<Chapter[]> {
    const chapter = await this.chapterRepo.findOneByOrFail({ chapterId });
    await this.courses.assertCourseMutable(chapter.courseId);
    const siblings = await this.listChapters(chapter.courseId);
    const idx = siblings.findIndex((c) => c.chapterId === chapterId);
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= siblings.length) return siblings;
    const other = siblings[swapIdx];
    [chapter.order, other.order] = [other.order, chapter.order];
    await this.chapterRepo.save([chapter, other]);
    return this.listChapters(chapter.courseId);
  }

  async listLessons(chapterId?: string, courseId?: string): Promise<Lesson[]> {
    // Lesson has no duplicated courseId column. Resolve course filtering
    // through Chapter while retaining the original chapterId contract.
    if (chapterId) {
      if (courseId) {
        const chapter = await this.chapterRepo.findOneBy({ chapterId, courseId });
        if (!chapter) return [];
      }
      return this.lessonRepo.find({ where: { chapterId }, order: { order: "ASC" } });
    }

    if (!courseId) return [];
    const chapters = await this.chapterRepo.find({ where: { courseId }, order: { order: "ASC" } });
    if (chapters.length === 0) return [];

    const chapterOrder = new Map(chapters.map((chapter, index) => [chapter.chapterId, index]));
    const lessons = await this.lessonRepo.find({
      where: { chapterId: In(chapters.map((chapter) => chapter.chapterId)) },
      order: { order: "ASC" },
    });
    return lessons.sort(
      (left, right) =>
        (chapterOrder.get(left.chapterId) ?? Number.MAX_SAFE_INTEGER) -
          (chapterOrder.get(right.chapterId) ?? Number.MAX_SAFE_INTEGER) ||
        left.order - right.order,
    );
  }

  async createLesson(
    chapterId: string,
    title: string,
    type?: LessonType,
    durationMinutes?: number,
    completionRule?: CompletionRule,
    completionThreshold?: number,
    order?: number
  ): Promise<Lesson> {
    const chapter = await this.chapterRepo.findOneBy({ chapterId });
    if (!chapter) throw new NotFoundException("Chapter not found");
    await this.courses.assertCourseMutable(chapter.courseId);
    const count = await this.lessonRepo.count({ where: { chapterId } });
    return this.lessonRepo.save(
      this.lessonRepo.create({
        chapterId,
        title,
        type: type ?? "Video",
        durationMinutes,
        completionRule: completionRule ?? "manual",
        completionThreshold,
        order: order ?? count,
      })
    );
  }

  async updateLesson(
    lessonId: string,
    title?: string,
    type?: LessonType,
    durationMinutes?: number,
    completionRule?: CompletionRule,
    completionThreshold?: number
  ): Promise<Lesson> {
    const lesson = await this.lessonRepo.findOneByOrFail({ lessonId });
    await this.assertLessonMutable(lesson.lessonId);
    if (title !== undefined) lesson.title = title;
    if (type !== undefined) lesson.type = type;
    if (durationMinutes !== undefined) lesson.durationMinutes = durationMinutes;
    if (completionRule !== undefined) lesson.completionRule = completionRule;
    if (completionThreshold !== undefined) lesson.completionThreshold = completionThreshold;
    return this.lessonRepo.save(lesson);
  }

  // Same up/down order-swap pattern as moveChapter, scoped to lessons
  // within the same Chapter.
  async moveLesson(lessonId: string, direction: "up" | "down"): Promise<Lesson[]> {
    const lesson = await this.lessonRepo.findOneByOrFail({ lessonId });
    await this.assertLessonMutable(lesson.lessonId);
    const siblings = await this.listLessons(lesson.chapterId);
    const idx = siblings.findIndex((l) => l.lessonId === lessonId);
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= siblings.length) return siblings;
    const other = siblings[swapIdx];
    [lesson.order, other.order] = [other.order, lesson.order];
    await this.lessonRepo.save([lesson, other]);
    return this.listLessons(lesson.chapterId);
  }

  // includeFacilitatorOnly mirrors listContentFilesForCourse's
  // includeUnpublished convention below: defaults to false so any caller
  // that forgets to pass it stays on the safe (learner-visible-only) side.
  // The controller decides this from the caller's real role — never from
  // client input — same reasoning as includeUnpublished.
  listContentFiles(lessonId: string, includeFacilitatorOnly = false): Promise<ContentFile[]> {
    return this.fileRepo.find({
      where: { lessonId, ...(includeFacilitatorOnly ? {} : { visibility: Not("facilitator_only" as ContentVisibility) }) },
      order: { uploadedAt: "DESC" },
    });
  }

  async getLessonProgress(userId: string, courseId: string): Promise<string[]> {
    const rows = await this.lessonProgressRepo.find({ where: { userId, courseId } });
    return rows.map((r) => r.lessonId);
  }

  // completionRule:"quiz_score" gate — Quiz is one-per-course
  // (Quiz.courseId is unique; Quiz.lessonId is real but only organizational,
  // see quiz.entity.ts's comment), so this only works when a Quiz has been
  // explicitly tagged with THIS lesson's id in the quiz builder. If none is
  // tagged, there's nothing to check against — treated as not-yet-satisfied
  // rather than silently auto-passing.
  private async checkQuizScoreSatisfied(userId: string, lesson: Lesson): Promise<boolean> {
    const quiz = await this.quizRepo.findOneBy({ lessonId: lesson.lessonId });
    if (!quiz) return false;
    const attempts = await this.quizAttemptRepo.find({ where: { userId, courseId: quiz.courseId } });
    if (attempts.length === 0) return false;
    const threshold = lesson.completionThreshold ?? quiz.passScore;
    if (quiz.keepBestScore) {
      return attempts.some((a) => a.score >= threshold);
    }
    const latest = attempts.reduce((a, b) => (a.attemptedAt > b.attemptedAt ? a : b));
    return latest.score >= threshold;
  }

  // completionRule:"session_attendance" gate (ONSITE_TRAINING_SESSION_DESIGN.md
  // §5.4) — mirrors checkQuizScoreSatisfied's entity-only-injection shape
  // above (TrainingSession/TrainingSessionBooking, not the whole
  // TrainingSessionsModule — see this file's/content.module.ts's comments on
  // why that would be circular). "Attended" means a real
  // TrainingSessionBooking on one of THIS lesson's rounds, admin-marked
  // status "attended" — never self-attested.
  private async checkSessionAttendanceSatisfied(userId: string, lessonId: string): Promise<boolean> {
    const sessions = await this.trainingSessionRepo.find({ where: { lessonId } });
    if (sessions.length === 0) return false;
    const attended = await this.trainingSessionBookingRepo.findOne({
      where: { userId, sessionId: In(sessions.map((s) => s.sessionId)), status: "attended" },
    });
    return !!attended;
  }

  // Workflow 26 (การอ่านเอกสาร) "ต้องยืนยันหรือไม่" — cross-cutting gate on
  // top of whichever completionRule the Lesson uses: any ContentFile under
  // it flagged requireReadAcknowledgment must have a real ContentAcknowledgment
  // row from this user first. Previously this flag was only ever checked by
  // the frontend disabling its own "mark complete" button — calling the API
  // directly skipped it entirely, so it wasn't a real gate.
  private async unacknowledgedRequiredFiles(userId: string, lessonId: string): Promise<ContentFile[]> {
    const required = await this.fileRepo.find({ where: { lessonId, requireReadAcknowledgment: true } });
    if (required.length === 0) return [];
    const acks = await this.ackRepo.find({ where: { userId, contentFileId: In(required.map((f) => f.contentFileId)) } });
    const ackedIds = new Set(acks.map((a) => a.contentFileId));
    return required.filter((f) => !ackedIds.has(f.contentFileId));
  }

  // "กำหนด Completion Rule" (Workflow 11), applied for real:
  // - manual / submit_required: learner's own explicit action is enough —
  //   self-attested (there's no file-upload+grading review workflow here
  //   yet, same "captured for real, simplified" disclosure as elsewhere).
  // - watch_percent: caller must report watchPercent >= the Lesson's
  //   completionThreshold (defaults to 90 if the admin didn't set one) —
  //   reused as-is for document read-time percent (see recordReadProgress),
  //   not just video watch time.
  // - quiz_score: delegated to checkQuizScoreSatisfied above.
  // Returns whether the Lesson is now complete (false means "not yet" —
  // not an error — so the frontend can show real progress mid-video without
  // every timeupdate tick being a rejected request) plus, when blocked, a
  // real reason a learner clicking "mark complete" too early can be shown.
  async updateLessonProgress(
    userId: string,
    lessonId: string,
    courseId: string,
    watchPercent?: number
  ): Promise<{ completed: boolean; blockedReason?: string }> {
    const lesson = await this.lessonRepo.findOneByOrFail({ lessonId });
    const existing = await this.lessonProgressRepo.findOneBy({ userId, lessonId });
    if (existing) return { completed: true };

    let satisfied: boolean;
    let blockedReason: string | undefined;
    switch (lesson.completionRule) {
      case "watch_percent":
        satisfied = (watchPercent ?? 0) >= (lesson.completionThreshold ?? 90);
        if (!satisfied) blockedReason = `ต้องดู/อ่านให้ถึง ${lesson.completionThreshold ?? 90}% ก่อน`;
        break;
      case "quiz_score":
        satisfied = await this.checkQuizScoreSatisfied(userId, lesson);
        if (!satisfied) blockedReason = "ต้องทำแบบทดสอบของ Lesson นี้ให้ผ่านเกณฑ์ก่อน";
        break;
      // Onsite Training Sessions (ONSITE_TRAINING_SESSION_DESIGN.md §5.4) —
      // real, admin-marked attendance at a booked session round, not
      // self-attested like manual/submit_required below. hasAttendedRecord
      // checks for a real TrainingSessionBooking on this lessonId with
      // status "attended" (see TrainingSessionsService).
      case "session_attendance":
        satisfied = await this.checkSessionAttendanceSatisfied(userId, lessonId);
        if (!satisfied) blockedReason = "ต้องเข้าร่วมรอบอบรมจริงและถูกเช็คชื่อว่าเข้าร่วมก่อน";
        break;
      case "manual":
      case "submit_required":
      default:
        satisfied = true;
    }

    if (!satisfied) return { completed: false, blockedReason };

    const unacknowledged = await this.unacknowledgedRequiredFiles(userId, lessonId);
    if (unacknowledged.length > 0) {
      return {
        completed: false,
        blockedReason: `ต้องกดยืนยันว่าอ่านเอกสารที่กำหนดก่อน: ${unacknowledged.map((f) => f.title).join(", ")}`,
      };
    }

    await this.lessonProgressRepo.save(this.lessonProgressRepo.create({ userId, lessonId, chapterId: lesson.chapterId, courseId }));
    return { completed: true };
  }

  // Round-2 learner ("เรียนซ้ำ") recognition. A reset wipes lesson_progress /
  // watch / read progress (see resetChapterProgressAndLog) but deliberately
  // keeps QuizAttempt rows and only soft-revokes certificates — so a passed
  // attempt or any certificate row (revoked or not) is the surviving proof
  // that this person finished the course before. A first-round learner has
  // neither, so they never qualify.
  async hasPriorCompletion(userId: string, courseId: string): Promise<boolean> {
    const passedAttempts = await this.quizAttemptRepo.count({ where: { userId, courseId, passed: true } });
    if (passedAttempts > 0) return true;
    return this.certificates.hasEverCertified(userId, courseId);
  }

  // "ทำเครื่องหมายว่าเรียนแล้ว" for round-2 learners: records LessonProgress
  // without re-watching/re-reading. Deliberately does NOT touch
  // VideoWatchProgress (watch stats stay honest) and never skips the course
  // final exam. Rules that are not self-attested (session_attendance,
  // quiz_score) still go through their own real check, which prior attendance
  // / prior attempts already satisfy.
  async markLessonPreviouslyCompleted(
    userId: string,
    lessonId: string,
    courseId: string
  ): Promise<{ completed: boolean; blockedReason?: string }> {
    const lessonCourseId = await this.getCourseIdForLesson(lessonId);
    if (!lessonCourseId || lessonCourseId !== courseId) {
      throw new BadRequestException("Lesson นี้ไม่ได้อยู่ในรายวิชาที่ระบุ");
    }
    if (!(await this.hasPriorCompletion(userId, courseId))) {
      throw new ForbiddenException("ใช้ได้เฉพาะผู้ที่เคยเรียนรายวิชานี้จบและสอบผ่านมาก่อนแล้วเท่านั้น");
    }
    const lesson = await this.lessonRepo.findOneByOrFail({ lessonId });
    if (lesson.completionRule === "session_attendance" || lesson.completionRule === "quiz_score") {
      return this.updateLessonProgress(userId, lessonId, courseId);
    }
    const existing = await this.lessonProgressRepo.findOneBy({ userId, lessonId });
    if (existing) return { completed: true };
    const unacknowledged = await this.unacknowledgedRequiredFiles(userId, lessonId);
    if (unacknowledged.length > 0) {
      return {
        completed: false,
        blockedReason: `ต้องกดยืนยันว่าอ่านเอกสารที่กำหนดก่อน: ${unacknowledged.map((f) => f.title).join(", ")}`,
      };
    }
    await this.lessonProgressRepo.save(this.lessonProgressRepo.create({ userId, lessonId, chapterId: lesson.chapterId, courseId }));
    this.logger.log(`lesson ${lessonId} marked previously-completed (round 2) course=${courseId}`);
    return { completed: true };
  }

  /**
   * Workflow 25 (การติดตามวิดีโอ) ข้อ 3-8 — เรียกเป็นช่วงๆ ระหว่างเล่นวิดีโอ
   * (ทุก ~5 วินาที) และตอนหยุด/ปิดวิดีโอ (ข้อ 6-7) บันทึกตำแหน่งล่าสุดจริง
   * (resume ได้), เวลาที่ดูจริงสะสม (ไม่นับตอน seek ข้าม — deltaWatchedSeconds
   * ฝั่ง client คำนวณเฉพาะตอน video กำลังเล่นจริง), และเปอร์เซ็นต์ ถ้าถึง
   * completionThreshold ของ Lesson นี้ (ข้อ 9 "ถึงเปอร์เซ็นต์ที่กำหนดหรือไม่")
   * จะ mark completed ต่อทันทีผ่าน updateLessonProgress เดิม (reuse ไม่สร้าง
   * กลไก completion คู่ขนาน)
   */
  async recordWatchProgress(params: {
    userId: string;
    lessonId: string;
    courseId: string;
    positionSeconds: number;
    deltaWatchedSeconds: number;
    durationSeconds?: number;
  }): Promise<VideoWatchProgress> {
    const lesson = await this.lessonRepo.findOneByOrFail({ lessonId: params.lessonId });
    const existing = await this.watchProgressRepo.findOneBy({ userId: params.userId, lessonId: params.lessonId });

    // Real bug found 2026-09-02 (courseId 76, "02-1 PDPA"): this Lesson's
    // video has its moov atom placed at the very END of the file (confirmed
    // via ffprobe on the actual stored object — not "faststart") which is a
    // known trigger for browsers reporting HTMLMediaElement.duration as
    // `Infinity` while metadata is still resolving. `params.durationSeconds`
    // used to be trusted blindly here — an `Infinity` (or any other
    // non-finite/non-positive) value sent by a glitchy client tick would get
    // PERSISTED, making watchPercent = furthestPosition/Infinity = 0 and
    // permanently blocking the completion gates that key off
    // watchPercent >= 100, until another tick happened to report a good
    // value (which, for a genuinely broken duration report, might never
    // come). Only accept an incoming durationSeconds that is an actual
    // finite, positive number; otherwise fall back to whatever this row (or
    // the Lesson's own uploaded ContentFile metadata, which is set once at
    // upload time from a real ffprobe/browser read and never overwritten by
    // live playback ticks) already knows to be correct.
    const incomingDuration =
      typeof params.durationSeconds === "number" && Number.isFinite(params.durationSeconds) && params.durationSeconds > 0
        ? params.durationSeconds
        : undefined;
    let durationSeconds = incomingDuration ?? existing?.durationSeconds;
    if (!durationSeconds) {
      const video = await this.fileRepo.findOneBy({ lessonId: params.lessonId, contentType: "Video" as ContentType });
      durationSeconds = video?.videoDurationSeconds ?? undefined;
    }
    // ตำแหน่งไกลสุดที่เคยไปถึง ไม่ใช่แค่ตำแหน่งล่าสุด (เผื่อผู้เรียนถอยกลับ
    // ไปทบทวนช่วงต้น เปอร์เซ็นต์ที่เคยทำได้ต้องไม่ลดลง)
    const furthestPosition = Math.max(params.positionSeconds, existing?.lastPositionSeconds ?? 0);
    const watchPercent = durationSeconds ? Math.min(100, (furthestPosition / durationSeconds) * 100) : existing?.watchPercent ?? 0;
    // กันค่าผิดปกติจากช่วงที่ tab ถูกพักไว้นาน/ inactive tab throttling —
    // ไม่ให้ 1 ครั้งการรายงานเพิ่ม watchedSeconds เกินความเป็นจริง
    const cappedDelta = Math.max(0, Math.min(params.deltaWatchedSeconds, 30));

    const saved = await this.watchProgressRepo.save(
      this.watchProgressRepo.create({
        ...existing,
        userId: params.userId,
        lessonId: params.lessonId,
        courseId: params.courseId,
        durationSeconds,
        lastPositionSeconds: params.positionSeconds,
        watchedSeconds: (existing?.watchedSeconds ?? 0) + cappedDelta,
        watchPercent,
        status: watchPercent >= (lesson.completionThreshold ?? 90) ? "completed" : "in_progress",
      })
    );

    await this.recordLearningTime(params.userId, cappedDelta);

    if (lesson.completionRule === "watch_percent" && watchPercent >= (lesson.completionThreshold ?? 90)) {
      await this.updateLessonProgress(params.userId, params.lessonId, params.courseId, watchPercent);
    }

    return saved;
  }

  getWatchProgress(userId: string, lessonId: string): Promise<VideoWatchProgress | null> {
    return this.watchProgressRepo.findOneBy({ userId, lessonId });
  }

  // Workflow 26 ข้อ "ระบบบันทึกเวลาเปิด" — fires once when the embedded
  // document viewer actually mounts, separate from recordReadProgress's
  // periodic heartbeat below, so "opened" is recorded immediately rather
  // than waiting for the first progress tick (which might never come if the
  // learner closes it right away).
  async recordDocumentOpen(userId: string, contentFileId: string, lessonId: string, courseId: string): Promise<DocumentReadProgress> {
    const existing = await this.readProgressRepo.findOneBy({ userId, contentFileId });
    return this.readProgressRepo.save(
      this.readProgressRepo.create({
        ...existing,
        userId,
        contentFileId,
        lessonId,
        courseId,
        openCount: (existing?.openCount ?? 0) + 1,
      })
    );
  }

  // Workflow 26 ข้อ "บันทึก Progress การอ่าน" — periodic heartbeat while the
  // document viewer is open AND the tab/window is in focus (see
  // DocumentViewer.tsx), same "accumulate only real active time" shape as
  // recordWatchProgress. readPercent is time-based against a target derived
  // from THIS FILE's own characterCount (see READING_CHARS_PER_MINUTE above)
  // — not the Lesson's durationMinutes, which used to be the denominator
  // here. Real report (2026-08-18): durationMinutes is a whole-Lesson
  // estimate (often covering video time too), a poor proxy for how long one
  // specific document takes to read — a short doc on a long Lesson demanded
  // reading time its own content didn't justify, and a long doc on a short
  // Lesson could hit "completed" without genuinely being read. Falls back to
  // the old duration-based target only for files with no characterCount at
  // all (uploads that predate the field) — never a zero target, which would
  // leave readPercent stuck at 0 forever with no way to ever complete.
  async recordReadProgress(params: {
    userId: string;
    contentFileId: string;
    lessonId: string;
    courseId: string;
    deltaSeconds: number;
  }): Promise<DocumentReadProgress> {
    const lesson = await this.lessonRepo.findOneByOrFail({ lessonId: params.lessonId });
    const file = await this.fileRepo.findOneBy({ contentFileId: params.contentFileId });
    const existing = await this.readProgressRepo.findOneBy({ userId: params.userId, contentFileId: params.contentFileId });

    // Same anti-runaway cap as recordWatchProgress's cappedDelta — guards
    // against a single heartbeat inflating readSeconds after a throttled/
    // backgrounded tab wakes up.
    const cappedDelta = Math.max(0, Math.min(params.deltaSeconds, 30));
    const readSeconds = (existing?.readSeconds ?? 0) + cappedDelta;
    const targetSeconds =
      file?.characterCount && file.characterCount > 0
        ? Math.ceil((file.characterCount / READING_CHARS_PER_MINUTE) * 60)
        : (lesson.durationMinutes ?? 0) * 60;
    const readPercent = targetSeconds > 0 ? Math.min(100, (readSeconds / targetSeconds) * 100) : existing?.readPercent ?? 0;

    const saved = await this.readProgressRepo.save(
      this.readProgressRepo.create({
        ...existing,
        userId: params.userId,
        contentFileId: params.contentFileId,
        lessonId: params.lessonId,
        courseId: params.courseId,
        openCount: existing?.openCount ?? 1,
        readSeconds,
        readPercent,
        status: readPercent >= (lesson.completionThreshold ?? 90) ? "completed" : "in_progress",
      })
    );

    await this.recordLearningTime(params.userId, cappedDelta);

    if (lesson.completionRule === "watch_percent" && readPercent >= (lesson.completionThreshold ?? 90)) {
      await this.updateLessonProgress(params.userId, params.lessonId, params.courseId, readPercent);
    }

    return saved;
  }

  getReadProgress(userId: string, contentFileId: string): Promise<DocumentReadProgress | null> {
    return this.readProgressRepo.findOneBy({ userId, contentFileId });
  }

  // Real "ชั่วโมงการเรียน" (Dashboard) — sums actual focused time spent (see
  // recordDocumentOpen's readSeconds beacon + recordWatchProgress's
  // watchedSeconds), not the course's admin-entered estimated duration
  // (CourseMeta.hours), which only ever got counted once an enrollment hit
  // "passed" — showing 0h for anyone still mid-course no matter how long
  // they'd actually spent reading/watching that day.
  private async recordLearningTime(userId: string, seconds: number): Promise<void> {
    if (seconds <= 0) return;
    const learningDate = bangkokDateKey(new Date());
    await this.learningTimeDailyRepo.createQueryBuilder().insert().values({ userId, learningDate, seconds: 0 }).orIgnore().execute();
    await this.learningTimeDailyRepo.increment({ userId, learningDate }, "seconds", seconds);
  }

  async getWeeklyLearningSeconds(userId: string, now = new Date()): Promise<number> {
    const today = bangkokDateKey(now);
    const weekStart = weekStartDateKeyBangkok(now);
    const rows = await this.learningTimeDailyRepo
      .createQueryBuilder("time")
      .where('time."userId" = :userId', { userId })
      .andWhere('time."learningDate" >= :weekStart', { weekStart })
      .andWhere('time."learningDate" <= :today', { today })
      .getMany();
    return rows.reduce((sum, row) => sum + row.seconds, 0);
  }

  async getTotalLearningSeconds(userId: string): Promise<number> {
    const [readRows, watchRows] = await Promise.all([
      this.readProgressRepo.find({ where: { userId } }),
      this.watchProgressRepo.find({ where: { userId } }),
    ]);
    const readSeconds = readRows.reduce((sum, r) => sum + r.readSeconds, 0);
    const watchedSeconds = watchRows.reduce((sum, r) => sum + r.watchedSeconds, 0);
    return readSeconds + watchedSeconds;
  }

  // Real "วิดีโอที่ดูจบแล้ว" (Dashboard) — every Lesson gated on watch_percent
  // (see Lesson.completionRule) across this user's enrolled courses,
  // compared against their actual VideoWatchProgress rows. `total` counts
  // every such Lesson regardless of whether the user has even opened the
  // video yet — matches how the Dashboard's other real counters (learning
  // hours, lesson progress) never hide the denominator just because it's 0.
  async getVideoCompletionStats(userId: string, courseIds: string[]): Promise<{ completed: number; total: number }> {
    if (courseIds.length === 0) return { completed: 0, total: 0 };
    const chapters = await this.chapterRepo.find({ where: { courseId: In(courseIds) } });
    if (chapters.length === 0) return { completed: 0, total: 0 };
    const videoLessons = await this.lessonRepo.find({
      where: { chapterId: In(chapters.map((c) => c.chapterId)), completionRule: "watch_percent" },
    });
    if (videoLessons.length === 0) return { completed: 0, total: 0 };
    const watchRows = await this.watchProgressRepo.find({
      where: { userId, lessonId: In(videoLessons.map((l) => l.lessonId)), status: "completed" },
    });
    return { completed: watchRows.length, total: videoLessons.length };
  }

  // Real completion state for the sequential Lesson Player — chapter N+1
  // stays locked until this user has a row here for chapter N (see
  // getChapterProgress). Idempotent: re-marking an already-completed
  // chapter is a no-op rather than erroring or duplicating.
  //
  // Gated on every Lesson in this Chapter having its own LessonProgress row
  // first — before this, the Chapter's "mark complete" button was the ONLY
  // real gate, so a Lesson's own completionRule (Workflow 11) was captured
  // but never actually enforced by anything.
  async markChapterComplete(userId: string, chapterId: string, courseId: string): Promise<void> {
    const existing = await this.progressRepo.findOneBy({ userId, chapterId });
    if (existing) return;

    const lessons = await this.listLessons(chapterId);
    const done = await this.lessonProgressRepo.find({ where: { userId, lessonId: In(lessons.map((l) => l.lessonId)) } });
    const doneIds = new Set(done.map((d) => d.lessonId));
    const remaining = lessons.filter((l) => !doneIds.has(l.lessonId));
    if (remaining.length > 0) {
      throw new BadRequestException(
        `ยังเรียนไม่ครบทุก Lesson ในบทนี้ (เหลือ ${remaining.length} Lesson: ${remaining.map((l) => l.title).join(", ")})`
      );
    }

    await this.progressRepo.save(this.progressRepo.create({ userId, chapterId, courseId }));
  }

  async getChapterProgress(userId: string, courseId: string): Promise<string[]> {
    const rows = await this.progressRepo.find({ where: { userId, courseId } });
    return rows.map((r) => r.chapterId);
  }

  // Server-side pre-quiz completion gate. Quiz Lessons are assessment
  // gateways, not learning prerequisites: requiring their own LessonProgress
  // row before opening the assessment creates a circular lock.
  // Require every non-Quiz Lesson instead. A course with no Chapters or no
  // learning Lessons has nothing to gate on and is therefore satisfied.
  async areAllChaptersComplete(userId: string, courseId: string): Promise<boolean> {
    const chapters = await this.listChapters(courseId);
    if (chapters.length === 0) return true;
    const lessons = await this.lessonRepo.find({
      where: { chapterId: In(chapters.map((chapter) => chapter.chapterId)) },
    });
    const requiredLessons = lessons.filter((lesson) => lesson.type !== "Quiz");
    if (requiredLessons.length === 0) return true;
    const completed = await this.lessonProgressRepo.find({
      where: { userId, lessonId: In(requiredLessons.map((lesson) => lesson.lessonId)) },
    });
    const completedLessonIds = new Set(completed.map((row) => row.lessonId));
    return requiredLessons.every((lesson) => completedLessonIds.has(lesson.lessonId));
  }

  // Re-locks every chapter for this user in this course and records a real,
  // permanent LearningResetLog row — an append-only history distinct from
  // ChapterProgress's current state, so "how many times has this been
  // reset" survives the reset itself (see getResetHistoryForUsers, used by
  // the Manager Dashboard).
  //
  // Previously this ONLY deleted ChapterProgress — but ChapterProgress is
  // just the per-Chapter "mark complete" marker; the Lesson Player's actual
  // "where should this learner resume" logic (learning/[id]/page.tsx) reads
  // LessonProgress (per-lesson completion) and VideoWatchProgress
  // (per-lesson last-watched-position/percent), neither of which this ever
  // touched. Concretely, that meant a reset learner still had every Lesson
  // marked done and every video still reporting 90%+ watched, so the player
  // picked the LAST lesson as "first not yet done" (found none, fell back to
  // resuming) instead of Lesson 1, and the Dashboard's lesson-completion
  // ratio (inProgressPercents/continueChapterProgress, both computed from
  // the same LessonProgress rows) kept showing the pre-reset percentage —
  // the reset looked like it silently did nothing from the learner's side,
  // even though ChapterProgress and Enrollment were genuinely cleared.
  // DocumentReadProgress is the read-time equivalent of VideoWatchProgress
  // for document Lessons and has the exact same staleness problem, so it's
  // cleared here too. ContentAcknowledgment ("ยืนยันว่าอ่านแล้ว") is
  // deliberately NOT touched — per its own comment it's an append-only
  // compliance record of what this person has actually read, not a
  // progress marker, and stays true regardless of whether their course
  // progress gets reset. QuizAttempt is also deliberately left alone —
  // quiz.service.ts's "attempts since last reset" gate already anchors off
  // getLastResetAt(), not off deleting attempt rows.
  async resetChapterProgressAndLog(
    userId: string,
    courseId: string,
    reason: "quiz_failed_3_attempts" | "manual_admin" | "self_service",
    attemptCountAtReset?: number
  ): Promise<void> {
    await this.progressRepo.delete({ userId, courseId });
    await this.lessonProgressRepo.delete({ userId, courseId });
    await this.watchProgressRepo.delete({ userId, courseId });
    await this.readProgressRepo.delete({ userId, courseId });
    await this.resetLogRepo.save(this.resetLogRepo.create({ userId, courseId, reason, attemptCountAtReset }));
    // Applies to every reset reason, not just manual_admin — the underlying
    // invariant this fixes ("no chapter progress left, but a certificate
    // still verifies as valid for this course") is broken the same way
    // regardless of who triggered the reset. A self-service reset a learner
    // does on their own already-passed course is just as much "not
    // completed anymore" as an admin sending them back to chapter 1. No-ops
    // when there's nothing to revoke (the common case — most resets happen
    // before a certificate was ever issued).
    await this.certificates.revokeForCourseReset(userId, courseId);
  }

  // How many times (userId, courseId) has ever been reset, and when the
  // most recent one happened — the latter anchors QuizService's "attempts
  // since the last reset" count (see quiz.service.ts submit()).
  async getLastResetAt(userId: string, courseId: string): Promise<Date | null> {
    const last = await this.resetLogRepo.findOne({ where: { userId, courseId }, order: { resetAt: "DESC" } });
    return last?.resetAt ?? null;
  }

  // วิชา PDPA เท่านั้น: เวลา reset ล่าสุดที่ทำโดย admin (manual_admin) — การรีเซ็ตแบบอื่น
  // (self_service / quiz_failed_3_attempts) ไม่นับเป็นการล้างสิทธิ์สอบของวิชานี้
  async getLastAdminResetAt(userId: string, courseId: string): Promise<Date | null> {
    const last = await this.resetLogRepo.findOne({ where: { userId, courseId, reason: "manual_admin" }, order: { resetAt: "DESC" } });
    return last?.resetAt ?? null;
  }

  // true เฉพาะวิชา shortname PDPA-EXAM-2569 (ดึงไม่ได้ = false) ใช้ปฏิเสธ self-reset ของวิชานี้
  async isPdpaExamCourse(courseId: string): Promise<boolean> {
    return isPdpaExamCourseId(this.courses as any, courseId);
  }

  // The employee-self-service reset loop: employee can go through
  // SELF_SERVICE_LIMIT resets of their own course progress WITHOUT their
  // manager stepping in, whether they clicked "รีเซ็ตบทเรียนของฉัน" themselves
  // (reason "self_service") OR the automatic 3-strikes quiz-failure reset
  // fired on their behalf (reason "quiz_failed_3_attempts") — both draw down
  // the SAME shared quota, since either way the employee is continuing on
  // their own without a manager. Only a real "manual_admin" reset (manager
  // or admin acting for them) is "someone else's turn" and clears the count
  // back to 0. Previously the auto-reset wasn't counted at all, which meant
  // an employee could fail the quiz 3 times over and over forever and never
  // actually reach the point where their manager had to step in — counts
  // backward from the most recent reset log, stopping at the first
  // "manual_admin" entry, so this is "resets since the last manager reset",
  // not a lifetime total (that's resetCount, shown separately on the
  // Manager Dashboard).
  private static readonly SELF_SERVICE_RESET_LIMIT = 3;

  async getSelfServiceResetGate(userId: string, courseId: string): Promise<{ selfResetsUsed: number; canSelfReset: boolean; limit: number }> {
    const logs = await this.resetLogRepo.find({ where: { userId, courseId }, order: { resetAt: "DESC" } });
    let selfResetsUsed = 0;
    for (const log of logs) {
      if (log.reason === "manual_admin") break;
      selfResetsUsed++;
    }
    return {
      selfResetsUsed,
      canSelfReset: selfResetsUsed < ContentService.SELF_SERVICE_RESET_LIMIT,
      limit: ContentService.SELF_SERVICE_RESET_LIMIT,
    };
  }

  // Bulk version for the Manager Dashboard — every reset log for a set of
  // team members, so TeamService can compute a per-(member, course) reset
  // count without one query per row.
  async getResetLogsForUsers(userIds: string[]): Promise<LearningResetLog[]> {
    if (userIds.length === 0) return [];
    return this.resetLogRepo.find({ where: { userId: In(userIds) } });
  }

  // Flattens courseId -> Chapter -> Lesson -> ContentFile for callers that
  // need "everything uploaded for this course" rather than one lesson at a
  // time (learner-facing lesson page, AI Assistant's real content lookup).
  //
  // includeUnpublished defaults to false — content_files rows can sit in
  // draft/need_review with published=false pending human review (Workflow
  // 30's Content Review step), and must never reach a learner. The one
  // legitimate exception is that same Content Review step (admin-only),
  // which needs to see draft content in order to review it — the controller
  // decides includeUnpublished based on the caller's role, never off client
  // input, so a learner can't just pass a flag to see unpublished content.
  // includeFacilitatorOnly — same "controller decides from real role, never
  // from client input" rule as includeUnpublished right next to it. A
  // facilitator_only row (Facilitator Guide debrief/model-answer material,
  // see ContentFile.visibility) must never reach a plain enrolled learner's
  // response even if it's published=true, so this is a genuinely separate
  // gate rather than folded into includeUnpublished.
  async listContentFilesForCourse(
    courseId: string,
    includeUnpublished = false,
    includeFacilitatorOnly = false
  ): Promise<ContentFile[]> {
    const chapters = await this.chapterRepo.find({ where: { courseId } });
    const lessons = await this.lessonRepo.find({ where: { chapterId: In(chapters.map((c) => c.chapterId)) } });
    if (lessons.length === 0) return [];
    return this.fileRepo.find({
      where: {
        lessonId: In(lessons.map((l) => l.lessonId)),
        ...(includeUnpublished ? {} : { published: true }),
        ...(includeFacilitatorOnly ? {} : { visibility: Not("facilitator_only" as ContentVisibility) }),
      },
    });
  }

  async findOne(contentFileId: string): Promise<ContentFile> {
    const file = await this.fileRepo.findOneBy({ contentFileId });
    if (!file) throw new NotFoundException("Content file not found");
    return file;
  }

  // Resolves a Lesson up to its owning Course (lesson -> chapter -> course)
  // — needed anywhere that only has a lessonId/contentFileId but must check
  // enrollment, which is keyed by courseId.
  async getCourseIdForLesson(lessonId: string): Promise<string | null> {
    const lesson = await this.lessonRepo.findOneBy({ lessonId });
    if (!lesson) return null;
    const chapter = await this.chapterRepo.findOneBy({ chapterId: lesson.chapterId });
    return chapter?.courseId ?? null;
  }

  // A content item is either an uploaded file OR an external link — never
  // neither (Section 2's "แนบ Link ภายนอก" button is an alternative to the
  // dropzone, not an addition to it). thumbnailFile/subtitleFile are only
  // ever meaningful alongside an uploaded Video file (Workflow 12) — silently
  // ignored otherwise rather than erroring, since a Document/Slide/etc.
  // upload simply won't send them.
  async upload(
    input: UploadContentFileInput,
    file?: Express.Multer.File,
    thumbnailFile?: Express.Multer.File,
    subtitleFile?: Express.Multer.File
  ): Promise<ContentFile> {
    await this.assertLessonMutable(input.lessonId);
    if (!file && !input.externalLink) {
      throw new BadRequestException("ต้องอัปโหลดไฟล์หรือแนบลิงก์ภายนอกอย่างใดอย่างหนึ่ง");
    }

    let storageKey: string | undefined;
    let status: ContentStatus = "ready";

    if (file) {
      const ext = file.originalname.slice(file.originalname.lastIndexOf(".")).toLowerCase();
      if (!ALLOWED_EXTENSIONS.includes(ext)) {
        throw new BadRequestException(
          `ไฟล์นามสกุล "${ext}" ไม่รองรับ — รองรับเฉพาะ ${ALLOWED_EXTENSIONS.join(", ")}`
        );
      }
      const maxSize = MAX_SIZE_BY_TYPE[input.contentType];
      if (file.size > maxSize) {
        throw new BadRequestException(
          `ไฟล์ประเภท ${input.contentType} ต้องมีขนาดไม่เกิน ${Math.round(maxSize / (1024 * 1024))} MB`
        );
      }
      storageKey = `${input.lessonId}/${randomUUID()}-${file.originalname}`;
      try {
        await this.storage.upload(storageKey, file.buffer, file.mimetype);
      } catch (err) {
        status = "error";
      }
    }

    let thumbnailStorageKey: string | undefined;
    let thumbnailMimeType: string | undefined;
    if (file && thumbnailFile) {
      const ext = thumbnailFile.originalname.slice(thumbnailFile.originalname.lastIndexOf(".")).toLowerCase();
      if (!THUMBNAIL_EXTENSIONS.includes(ext)) {
        throw new BadRequestException(`ไฟล์ Thumbnail ต้องเป็นรูปภาพ (${THUMBNAIL_EXTENSIONS.join(", ")})`);
      }
      if (thumbnailFile.size > THUMBNAIL_MAX_SIZE) {
        throw new BadRequestException(`ไฟล์ Thumbnail ต้องมีขนาดไม่เกิน ${Math.round(THUMBNAIL_MAX_SIZE / (1024 * 1024))} MB`);
      }
      thumbnailStorageKey = `${input.lessonId}/thumb-${randomUUID()}-${thumbnailFile.originalname}`;
      await this.storage.upload(thumbnailStorageKey, thumbnailFile.buffer, thumbnailFile.mimetype);
      thumbnailMimeType = thumbnailFile.mimetype;
    }

    let subtitleStorageKey: string | undefined;
    if (file && subtitleFile) {
      const ext = subtitleFile.originalname.slice(subtitleFile.originalname.lastIndexOf(".")).toLowerCase();
      if (!SUBTITLE_EXTENSIONS.includes(ext)) {
        throw new BadRequestException(`ไฟล์ Subtitle ต้องเป็น ${SUBTITLE_EXTENSIONS.join(" หรือ ")}`);
      }
      if (subtitleFile.size > SUBTITLE_MAX_SIZE) {
        throw new BadRequestException(`ไฟล์ Subtitle ต้องมีขนาดไม่เกิน ${Math.round(SUBTITLE_MAX_SIZE / (1024 * 1024))} MB`);
      }
      subtitleStorageKey = `${input.lessonId}/sub-${randomUUID()}-${subtitleFile.originalname}`;
      await this.storage.upload(subtitleStorageKey, subtitleFile.buffer, subtitleFile.mimetype);
    }

    const saved = await this.fileRepo.save(
      this.fileRepo.create({
        lessonId: input.lessonId,
        fileName: file?.originalname ?? input.fileName,
        contentType: input.contentType,
        documentType: input.documentType,
        language: input.language,
        title: input.title,
        description: input.description,
        characterCount: input.characterCount,
        product: input.product,
        category: input.category,
        level: input.level,
        targetAudience: input.targetAudience,
        tags: input.tags,
        version: input.version || "v1.0",
        ownerUserId: input.ownerUserId,
        reviewerUserId: input.reviewerUserId,
        contentExpiresAt: input.contentExpiresAt,
        storageKey,
        fileSizeBytes: file?.size,
        mimeType: file?.mimetype,
        externalLink: file ? undefined : input.externalLink,
        status,
        videoDurationSeconds: input.contentType === "Video" ? input.videoDurationSeconds : undefined,
        videoResolution: input.contentType === "Video" ? input.videoResolution : undefined,
        thumbnailStorageKey,
        thumbnailMimeType,
        subtitleStorageKey,
        subtitleFileName: subtitleFile?.originalname,
        requireSequential: input.requireSequential ?? false,
        isFreePreview: input.isFreePreview ?? false,
        requireReadAcknowledgment: input.requireReadAcknowledgment ?? false,
        published: input.published ?? true,
        visibility: input.visibility ?? "learner",
        uploadedBy: input.uploadedBy,
      })
    );

    // Give every uploaded (non-external-link) file a version-1 row from day
    // one, so File History (Workflow 14) never has to backfill this one.
    if (saved.storageKey) {
      await this.versionRepo.save(
        this.versionRepo.create({
          contentFileId: saved.contentFileId,
          versionNumber: saved.version,
          fileName: saved.fileName,
          storageKey: saved.storageKey,
          fileSizeBytes: saved.fileSizeBytes,
          mimeType: saved.mimeType,
          isCurrent: true,
          reviewStatus: "passed",
          uploadedBy: saved.uploadedBy,
        })
      );
    }

    return saved;
  }

  // Files uploaded before Workflow 14 existed have no ContentFileVersion
  // rows at all — this lazily seeds one from the file's current (pre-
  // versioning) state the first time its history is touched, so history/
  // promote logic always has a "current" row to work from.
  private async ensureInitialVersion(file: ContentFile): Promise<void> {
    if (!file.storageKey) return;
    const count = await this.versionRepo.count({ where: { contentFileId: file.contentFileId } });
    if (count > 0) return;
    await this.assertContentFileMutable(file);
    await this.versionRepo.save(
      this.versionRepo.create({
        contentFileId: file.contentFileId,
        versionNumber: file.version,
        fileName: file.fileName,
        storageKey: file.storageKey,
        fileSizeBytes: file.fileSizeBytes,
        mimeType: file.mimeType,
        isCurrent: true,
        reviewStatus: "passed",
        uploadedBy: file.uploadedBy,
      })
    );
  }

  // Step 2-5 & 7 of Workflow 14: upload a new version alongside the current
  // one (old bytes are never touched/deleted) as a pending row awaiting
  // review — nothing about the parent ContentFile (what's actually served)
  // changes until promoteVersion() is called.
  async createVersion(
    contentFileId: string,
    file: Express.Multer.File,
    versionNumber: string,
    changeSummary: string | undefined,
    uploadedBy: string | undefined
  ): Promise<ContentFileVersion> {
    const existing = await this.findOne(contentFileId);
    await this.assertContentFileMutable(existing);
    const maxSize = MAX_SIZE_BY_TYPE[existing.contentType];
    if (file.size > maxSize) {
      throw new BadRequestException(
        `ไฟล์ประเภท ${existing.contentType} ต้องมีขนาดไม่เกิน ${Math.round(maxSize / (1024 * 1024))} MB`
      );
    }
    await this.ensureInitialVersion(existing);

    const newKey = `${existing.lessonId}/${randomUUID()}-${file.originalname}`;
    await this.storage.upload(newKey, file.buffer, file.mimetype);

    return this.versionRepo.save(
      this.versionRepo.create({
        contentFileId,
        versionNumber,
        changeSummary,
        fileName: file.originalname,
        storageKey: newKey,
        fileSizeBytes: file.size,
        mimeType: file.mimetype,
        isCurrent: false,
        reviewStatus: "pending",
        uploadedBy,
      })
    );
  }

  // Step 6: full version history for a file, newest first.
  async listVersions(contentFileId: string): Promise<ContentFileVersion[]> {
    const file = await this.findOne(contentFileId);
    await this.ensureInitialVersion(file);
    return this.versionRepo.find({ where: { contentFileId }, order: { createdAt: "DESC" } });
  }

  // Step 8: approve/reject a pending version. Does not itself change what's
  // served — see promoteVersion() for that (Step 9), a deliberate separate
  // action.
  async reviewVersion(
    versionId: string,
    reviewStatus: ContentFileReviewStatus,
    reviewComment: string | undefined,
    reviewedBy: string | undefined
  ): Promise<ContentFileVersion> {
    const version = await this.versionRepo.findOneBy({ versionId });
    if (!version) throw new NotFoundException("Content file version not found");
    await this.assertContentFileMutable(await this.findOne(version.contentFileId));
    await this.versionRepo.update(versionId, {
      reviewStatus,
      reviewComment,
      reviewedBy,
      reviewedAt: new Date(),
    });
    return this.versionRepo.findOneBy({ versionId }) as Promise<ContentFileVersion>;
  }

  // Step 9: make an approved version the one actually served. Flips the
  // isCurrent flag from whichever version holds it today to this one and
  // mirrors its file fields onto the parent ContentFile — the previously
  // current version's row (and its bytes in storage) is kept untouched as
  // history, never deleted.
  async promoteVersion(versionId: string): Promise<ContentFile> {
    const version = await this.versionRepo.findOneBy({ versionId });
    if (!version) throw new NotFoundException("Content file version not found");
    await this.assertContentFileMutable(await this.findOne(version.contentFileId));
    if (version.reviewStatus !== "passed") {
      throw new BadRequestException("ต้องอนุมัติ (passed) เวอร์ชันนี้ก่อนจึงจะกำหนดเป็น Current Version ได้");
    }
    if (version.isCurrent) return this.findOne(version.contentFileId);

    const previousCurrent = await this.versionRepo.findOneBy({ contentFileId: version.contentFileId, isCurrent: true });
    if (previousCurrent) {
      await this.versionRepo.update(previousCurrent.versionId, { isCurrent: false, supersededAt: new Date() });
    }
    await this.versionRepo.update(versionId, { isCurrent: true });

    await this.fileRepo.update(version.contentFileId, {
      fileName: version.fileName,
      storageKey: version.storageKey,
      fileSizeBytes: version.fileSizeBytes,
      mimeType: version.mimeType,
      version: version.versionNumber,
      externalLink: undefined,
      status: "ready",
    });
    return this.findOne(version.contentFileId);
  }

  async updateStatus(contentFileId: string, status: ContentStatus): Promise<ContentFile> {
    await this.assertContentFileMutable(await this.findOne(contentFileId));
    await this.fileRepo.update(contentFileId, { status });
    return this.findOne(contentFileId);
  }

  async remove(contentFileId: string): Promise<void> {
    const file = await this.findOne(contentFileId);
    await this.assertContentFileMutable(file);
    if (file.storageKey) await this.storage.remove(file.storageKey);
    if (file.thumbnailStorageKey) await this.storage.remove(file.thumbnailStorageKey);
    if (file.subtitleStorageKey) await this.storage.remove(file.subtitleStorageKey);
    await this.fileRepo.delete(contentFileId);
  }

  // rangeHeader is the raw incoming `Range` request header value (or
  // undefined) — parsed against the object's real MinIO size below. Video
  // seeking/scrubbing in the <video> player depends on this endpoint
  // actually honoring Range: without it every seek re-downloads and
  // re-plays from byte 0 until the whole file has streamed once.
  async getDownloadStream(contentFileId: string, rangeHeader?: string) {
    const file = await this.findOne(contentFileId);
    if (!file.storageKey) throw new BadRequestException("This content item has no stored file (external link only)");

    const totalSize = await this.storage.statSize(file.storageKey);
    const range = parseRangeHeader(rangeHeader, totalSize);

    if (range === "unsatisfiable") {
      return { file, totalSize, range: null as ByteRange | null, unsatisfiable: true as const, stream: null as unknown as NodeJS.ReadableStream };
    }

    const stream = range
      ? await this.storage.getPartialStream(file.storageKey, range.start, range.end - range.start + 1)
      : await this.storage.getStream(file.storageKey);

    return { file, totalSize, range, unsatisfiable: false as const, stream };
  }

  // Architecture fix (2026-08): video was being piped through this Node
  // process for every concurrent viewer (getDownloadStream above) — fine
  // for small documents, but doesn't scale for large video files (memory +
  // single event loop shared with every other API request on this
  // process). This returns a short-lived, signed URL straight to MinIO
  // instead — the browser's <video> element then talks to MinIO directly,
  // which natively supports HTTP Range (real seeking, no full re-download
  // per scrub) without this backend in the byte path at all. Access
  // control happens HERE, once, at generation time (see
  // ContentController.presignedUrl calling assertContentAccess before this)
  // — unlike getDownloadStream, there's no per-byte-request access check
  // once the URL is handed out, so the expiry window is what limits
  // exposure if a URL leaks. Default TTL is minutes, not hours, but
  // configurable — see CONTENT_PRESIGNED_URL_TTL_SECONDS's own comment.
  async getPresignedDownloadUrl(contentFileId: string): Promise<{ url: string; expiresInSeconds: number; file: ContentFile }> {
    const file = await this.findOne(contentFileId);
    if (!file.storageKey) throw new BadRequestException("This content item has no stored file (external link only)");

    const expiresInSeconds = CONTENT_PRESIGNED_URL_TTL_SECONDS;
    const url = await this.storage.getPresignedUrl(file.storageKey, expiresInSeconds, {
      "response-content-type": file.mimeType || "application/octet-stream",
      "response-content-disposition": `inline; filename="${file.fileName}"`,
    });
    return { url, expiresInSeconds, file };
  }

  // Workflow 12 ("แสดงตัวอย่างวิดีโอ" + thumbnail display elsewhere e.g. course
  // catalog) — same pattern as getDownloadStream, just against the
  // thumbnail's own storageKey instead of the main file's.
  async getThumbnailStream(contentFileId: string) {
    const file = await this.findOne(contentFileId);
    if (!file.thumbnailStorageKey) throw new BadRequestException("This content item has no thumbnail");
    const stream = await this.storage.getStream(file.thumbnailStorageKey);
    return { file, stream };
  }

  async getSubtitleStream(contentFileId: string) {
    const file = await this.findOne(contentFileId);
    if (!file.subtitleStorageKey) throw new BadRequestException("This content item has no subtitle");
    const stream = await this.storage.getStream(file.subtitleStorageKey);
    return { file, stream };
  }

  // Workflow 13 ข้อ 11 "Publish เอกสาร" — เปิด/ปิดการเผยแพร่รายเอกสาร แยกจาก
  // ContentFile.status (ready/need_review/error ที่บอกสถานะไฟล์ ไม่ใช่การ
  // เผยแพร่)
  async setPublished(contentFileId: string, published: boolean): Promise<ContentFile> {
    await this.assertContentFileMutable(await this.findOne(contentFileId));
    await this.fileRepo.update(contentFileId, { published });
    return this.findOne(contentFileId);
  }

  // Real access-control gate (2026-09-25, see ContentFile.visibility and
  // ContentController.assertContentAccess) — lets an admin flip an
  // ALREADY-uploaded row between "learner" and "facilitator_only" (e.g. a
  // Facilitator Guide document that was uploaded before this field existed,
  // or one that needs correcting), same shape as setPublished right above.
  async setVisibility(contentFileId: string, visibility: ContentVisibility): Promise<ContentFile> {
    await this.assertContentFileMutable(await this.findOne(contentFileId));
    await this.fileRepo.update(contentFileId, { visibility });
    return this.findOne(contentFileId);
  }

  // Workflow 13 ข้อ 8 — ผู้เรียนกดยืนยันว่าอ่านเอกสารนี้แล้ว บันทึกจริงแบบ
  // ถาวร (idempotent: กดซ้ำไม่สร้างแถวใหม่ ใช้ unique index กันซ้ำ)
  async acknowledge(contentFileId: string, userId: string): Promise<ContentAcknowledgment> {
    const existing = await this.ackRepo.findOneBy({ contentFileId, userId });
    if (existing) return existing;
    return this.ackRepo.save(this.ackRepo.create({ contentFileId, userId }));
  }

  getAcknowledgment(contentFileId: string, userId: string): Promise<ContentAcknowledgment | null> {
    return this.ackRepo.findOneBy({ contentFileId, userId });
  }
}
