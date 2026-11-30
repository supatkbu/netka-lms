"use client";

import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useEffectiveUserId } from "@/lib/useEffectiveUserId";
import { useParams } from "next/navigation";
import { renderAsync as renderDocxAsync } from "docx-preview";
import { marked } from "marked";
import {
  Award, ClipboardCheck, CheckCircle2, Download, FileText, Lock, Play, RefreshCw, RotateCcw,
  TrendingUp, AlertTriangle, X, ChevronDown, ChevronRight, ChevronLeft, SkipBack, SkipForward,
  Target, Sparkles, NotebookPen, Clock, ArrowRight, BookOpen, Calendar,
} from "lucide-react";
import { api, Chapter, ContentFile, Course, DocumentReadProgress, Enrollment, Lesson, QuizProtectionEvent, QuizQuestion, ResetGate, SkillBreakdownEntry, VideoWatchProgress } from "@/lib/api";
import { LoopBanner } from "@/components/ui/LoopBanner";
import { KnowledgeCheckPanel } from "@/components/learning/KnowledgeCheckPanel";
import { ExamProtection } from "@/components/learning/ExamProtection";
import { ExamProgress } from "@/components/learning/ExamProgress";
import { TrainingSessionPicker } from "@/components/learning/TrainingSessionPicker";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { ThaiDateInput } from "@/components/ui/ThaiDateInput";
import {
  VIDEO_REQUIREMENT_TEXT,
  getNextNavState,
  isVideoGateSatisfied,
  isVideoWatched,
  pickExamHostLessonId,
} from "@/lib/lessonGating";
import { isPdpaExamCourse } from "@/lib/pdpaExamCourse";
import { getLearningPageMode } from "@/lib/learningPageMode";
import {
  PDPA_EXAM_ALREADY_TAKEN_NOTICE,
  PDPA_EXAM_ONE_TIME_NOTICE,
  PDPA_EXAM_OVERVIEW,
  canSubmitExam,
  isOneTimeExamUsed,
  unansweredQuestionNumbers,
} from "@/lib/pdpaExamUi";

// Browsers have no built-in inline renderer for Office formats — pointing an
// <iframe> at a blob: URL for one of these just triggers a download instead
// of displaying anything (this is what "กดแล้วมันก็เป็นการ download" was:
// the file was a .docx). PDF is the only office-adjacent format every
// browser renders natively in an iframe, so it keeps that path; Word docs
// get rendered client-side via docx-preview instead (see docViewerBlob
// below); anything else (PPTX/XLSX) has no in-browser preview here, so the
// popup shows an honest "download to open" fallback rather than a blank frame.
const WORD_MIME_TYPES = [
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document", // .docx
  "application/msword", // legacy .doc
];
const PDF_MIME = "application/pdf";
// Content-pipeline-authored lesson files (see the "lms-content-author"
// agent's lesson.md output) land here as plain Markdown — same "no in-browser
// preview" gap as Word docs used to be, just for a different format. Rendered
// client-side via `marked` into the same Word-document-like typography as
// docx-preview (see .markdown-preview in globals.css), not left as a
// download-only fallback.
const MARKDOWN_MIME_TYPES = ["text/markdown", "text/x-markdown"];

// Small SVG watch-progress ring for the video header — purely presentational
// (reads `percent`, draws an arc), no tracking logic of its own. Rotated -90deg
// so the arc starts at 12 o'clock like every other progress-ring convention.
function ProgressRing({
  percent,
  size = 40,
  strokeWidth = 4,
  trackColor = "rgb(var(--c-okbg))",
  color = "rgb(var(--c-ok))",
}: {
  percent: number;
  size?: number;
  strokeWidth?: number;
  trackColor?: string;
  color?: string;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const offset = circumference - (clamped / 100) * circumference;
  return (
    <svg width={size} height={size} className="shrink-0" style={{ transform: "rotate(-90deg)" }}>
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={trackColor} strokeWidth={strokeWidth} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        strokeLinecap="round"
        style={{ transition: "stroke-dashoffset 0.3s ease" }}
      />
    </svg>
  );
}

export default function LearningPage() {
  const params = useParams<{ id: string }>();
  const { data: session } = useSession();
  const { userId, selectedEmployee } = useEffectiveUserId();
  const { confirm, confirmDialog } = useConfirm();
  const effectiveDisplayName = selectedEmployee?.userDisplayName ?? session?.user?.name ?? "";

  const [course, setCourse] = useState<Course | null>(null);
  const [allCourses, setAllCourses] = useState<Course[]>([]);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [contentFiles, setContentFiles] = useState<ContentFile[]>([]);
  // Real report ("วีดีโอไม่ขึ้นที่ user admin test คนเดียวเท่านั้น") — the
  // content-files-by-course fetch below had a bare .catch(() => []), same
  // silent-swallow shape as the presigned-URL bug documented below, just one
  // level higher up the chain: if THIS call fails (a transient 401/500 — one
  // real trigger is a Keycloak token that's mid-refresh for a session that's
  // sat open a while, more likely on an admin account used for occasional
  // spot-checks than on a freshly-logged-in daily one), primaryVideo silently
  // ends up undefined and renders the exact same "ยังไม่มีวิดีโอ..." placeholder
  // as a lesson that genuinely has none — indistinguishable from this actually
  // failing. contentFilesError makes that failure visible instead.
  const [contentFilesError, setContentFilesError] = useState<string | null>(null);
  const [contentReloadToken, setContentReloadToken] = useState(0);
  // Workflow 13 ข้อ 8 — เอกสารไหนที่ผู้เรียนคนนี้เคยกดยืนยันว่าอ่านแล้ว
  const [acknowledgedFileIds, setAcknowledgedFileIds] = useState<Set<string>>(new Set());
  const [acknowledging, setAcknowledging] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  // Real bug report follow-up ("วิดีโอบทเรียนแรกไม่ขึ้นเลยแม้ hard refresh") —
  // the presigned-URL fetch below used to have no .catch() at all, and while
  // it was in flight (or had silently failed) the render logic showed the
  // EXACT SAME "ยังไม่มีวิดีโอบทเรียนอัปโหลดสำหรับบทนี้" placeholder as when a
  // Lesson genuinely has no video — indistinguishable from "still loading" or
  // "failed", so any transient failure (a real one hit in production earlier
  // today — see minio.client.ts's getBucketRegionAsync/region comment) looked
  // exactly like the video never existed, forever, with a hard refresh
  // retrying the same failing call and looking just as broken. These two
  // states make loading/failure visible instead of silent.
  const [videoUrlLoading, setVideoUrlLoading] = useState(false);
  const [videoUrlError, setVideoUrlError] = useState<string | null>(null);
  // Bumped by the "ลองใหม่" button in the failed-video state below to
  // re-trigger the presigned-URL effect without a full page reload (the
  // effect's own dependency array already reacts to this).
  const [videoRetryToken, setVideoRetryToken] = useState(0);
  const [openingFileId, setOpeningFileId] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  // Surfaces the "courses.get/courses.list/enrollments.mine rejected" case
  // below — previously those three had no .catch() (unlike every sibling
  // promise in the same Promise.all), so a transient failure (e.g. a Moodle
  // WS write error — seen for real in backend logs) rejected the whole
  // load silently: course stayed null forever with no loading/error guard,
  // so the learner just saw a blank page after enrolling with zero
  // indication anything had gone wrong.
  const [loadError, setLoadError] = useState<string | null>(null);

  // Workflow 26 (การอ่านเอกสาร) — Document/Slide files open in an embedded
  // viewer (not window.open) so this page's JS can actually see "opened" and
  // "still open + focused", same reason VideoWatchProgress needs an in-page
  // <video> instead of an external tab. docViewerFileRef mirrors docViewerFile
  // synchronously so flush logic never reads a stale closure.
  const [docViewerFile, setDocViewerFile] = useState<ContentFile | null>(null);
  const [docViewerUrl, setDocViewerUrl] = useState<string | null>(null);
  const docViewerFileRef = useRef<ContentFile | null>(null);
  // Real report (2026-08-18): the "manual" completionRule button (271/318
  // lessons use it) had zero verification at all — clickable the instant a
  // Lesson opened, whether or not its video/document had ever been touched.
  // This tracks each lesson's Document/Slide read-progress (see
  // DocumentReadProgress — status flips "completed" once readSeconds crosses
  // the Lesson's durationMinutes-derived target, same backend calc that
  // already drives watch_percent's threshold) so the manual button can be
  // gated on it exactly like watch_percent already gates on watchProgress
  // below. Keyed by contentFileId since a Lesson can have more than one.
  const [docReadProgress, setDocReadProgress] = useState<Record<string, DocumentReadProgress | null>>({});
  // Set only for Word docs (see WORD_MIME_TYPES) — presence of this blob is
  // what tells the modal to render via docx-preview instead of an iframe.
  const [docViewerBlob, setDocViewerBlob] = useState<Blob | null>(null);
  // Set only for Markdown files (see MARKDOWN_MIME_TYPES) — already-converted
  // HTML string, not raw markdown, so the render path below is a plain
  // dangerouslySetInnerHTML with no re-parsing on every render.
  const [docViewerMarkdownHtml, setDocViewerMarkdownHtml] = useState<string | null>(null);
  const docxContainerRef = useRef<HTMLDivElement>(null);
  const docAccumulatedRef = useRef(0);
  const docLastBeaconAtRef = useRef(0);

  // Sequential Lesson Player state — chapters, which lesson belongs to
  // which chapter (to group contentFiles per chapter), and which chapters
  // this user has actually marked complete (real, see ChapterProgress).
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [lessonChapterMap, setLessonChapterMap] = useState<Record<string, string>>({});
  const [completedChapterIds, setCompletedChapterIds] = useState<string[]>([]);
  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(null);
  const [markingComplete, setMarkingComplete] = useState(false);
  const [chapterCompleteError, setChapterCompleteError] = useState<string | null>(null);

  // Workflow 11's Completion Rule, applied per-Lesson (one level below the
  // Chapter list on the left) — allLessons is every Lesson across every
  // Chapter of this course, fetched once up front (same request that
  // already builds lessonChapterMap below), so switching chapters doesn't
  // need its own network round-trip.
  const [allLessons, setAllLessons] = useState<Lesson[]>([]);
  const [completedLessonIds, setCompletedLessonIds] = useState<string[]>([]);
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [markingLessonComplete, setMarkingLessonComplete] = useState(false);
  // Round-2 learners (passed/certified this course before, then reset): may
  // mark lessons as already learned instead of re-watching. Server decides.
  const [canSkipLessons, setCanSkipLessons] = useState(false);
  const [lessonActionError, setLessonActionError] = useState<string | null>(null);
  const [quiz, setQuiz] = useState<{
    title?: string;
    passScore: number;
    timeLimitMinutes?: number;
    maxAttempts?: number;
    attemptsUsed?: number;
    showScoreImmediately: boolean;
    isScenarioBased: boolean;
    requireLessonComplete: boolean;
    protectionLevel?: "off" | "light" | "full";
    secondsPerQuestion?: number;
    questionOrder: number[];
    questions: QuizQuestion[];
    draftId?: string;
  } | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // Quiz-modal UX guards: confirm before submit / before abandoning an attempt,
  // and surface (instead of swallowing) a failed draft-answer autosave.
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const [draftSaveFailed, setDraftSaveFailed] = useState(false);
  const [result, setResult] = useState<{
    score: number;
    passed: boolean;
    certificateId?: string;
    // Workflow 29 (การออก Certificate) ขั้นตอน "แสดงสิ่งที่ยังขาด"
    certificatePending?: boolean;
    certificateBlockedReasons?: string[];
    correctAnswers?: number[];
    explanations?: (string | undefined)[];
    skillBreakdown?: SkillBreakdownEntry[];
    quizAttemptId?: string;
  } | null>(null);

  // Counts down from quiz.timeLimitMinutes once the quiz modal is opened;
  // null means either no limit was set or the modal isn't open, so no timer
  // UI shows at all. Deliberately NOT started on page load (see the load
  // effect's comment) — only handleOpenQuiz below arms it, so the countdown
  // and its auto-submit-at-zero effect are only ever live while the quiz UI
  // that lets someone actually answer is visibly on screen.
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  // Soft anti-cheat signal — counts how many times this browser tab/window
  // lost focus while the quiz modal was open and unsubmitted (e.g. switching
  // to ChatGPT in another tab to look up an answer). Recorded and shown to
  // the learner transparently, not used to block/fail the attempt — a real
  // person can legitimately alt-tab once for an unrelated reason, so this is
  // a review signal for a manager/admin, not an automatic penalty.
  const [tabSwitchCount, setTabSwitchCount] = useState(0);
  // Light exam protection (watermark + copy block + event log). Events are
  // buffered here and sent in small batches; they are a review signal only and
  // never change the score. Never active for the PDPA exam course.
  const protectionEventsRef = useRef<QuizProtectionEvent[]>([]);
  // "full" level only: the question shown now (one at a time, no way back).
  const [currentQ, setCurrentQ] = useState(0);
  // Popup shown once the whole course's Lessons are done (Workflow: "แบบ
  // ทดสอบจะแสดงผลหลังจากพนักงานได้เรียนเนื้อหาบทสุดท้ายไปแล้ว") — separate
  // from the doc-viewer popup above, same modal-overlay pattern.
  const [quizModalOpen, setQuizModalOpen] = useState(false);

  const [openingCert, setOpeningCert] = useState(false);
  const [certError, setCertError] = useState<string | null>(null);

  // Real self-service reset loop: the learner can reset their own progress
  // for THIS course up to resetGate.limit times in a row; once used up, the
  // gate blocks further self-resets until their manager performs one (see
  // content.controller.ts's resetChapterProgress + getSelfServiceResetGate).
  const [resetGate, setResetGate] = useState<ResetGate | null>(null);
  const [selfResetting, setSelfResetting] = useState(false);
  const [selfResetError, setSelfResetError] = useState<string | null>(null);

  // "กำหนดวันครบกำหนดของใบรับรอง" widget (top of the sidebar) — a
  // learner-owned planning date on THIS enrollment (see
  // enrollment.entity.ts's examTargetDate), not a real enforced deadline.
  // Saves immediately on change, same "no separate save button" pattern as
  // the personal notes textarea above.
  const [examDateSaving, setExamDateSaving] = useState(false);
  const [examDateError, setExamDateError] = useState<string | null>(null);
  const handleExamTargetDateChange = async (value: string) => {
    if (!enrollment) return;
    setExamDateSaving(true);
    setExamDateError(null);
    try {
      const updated = await api.enrollments.updateExamTargetDate(enrollment.enrollmentId, value || null);
      setEnrollment(updated);
    } catch (err: any) {
      setExamDateError(err.message);
    } finally {
      setExamDateSaving(false);
    }
  };

  // Content-area redesign — purely presentational state, none of it feeds
  // any progress/completion logic above. activeTab just switches which
  // panel renders under the video (defaults back to "overview" whenever the
  // learner moves to a different Lesson, same as the doc-read tracking state
  // resetting per-Lesson elsewhere in this file). playbackRate drives the
  // lightweight custom speed/skip toolbar next to the native <video controls>
  // — it never touches watch-percent tracking, which stays keyed off
  // currentTime/duration exactly as before regardless of speed.
  const [activeTab, setActiveTab] = useState<"overview" | "docs" | "notes">("overview");
  const [playbackRate, setPlaybackRate] = useState(1);
  useEffect(() => {
    setActiveTab("overview");
    setPlaybackRate(1);
    if (videoElRef.current) videoElRef.current.playbackRate = 1;
  }, [selectedLessonId]);

  // Personal notes — deliberately localStorage-only, not a backend endpoint:
  // there's no "lesson notes" table/API in this system, and the ask was
  // explicit not to invent one just for this. Scoped per user+lesson so
  // switching Lessons (or accounts, on a shared machine) never shows the
  // wrong note. Best-effort only — clearing browser storage loses it, same
  // tradeoff as any localStorage-backed feature.
  const [noteText, setNoteText] = useState("");
  const noteStorageKey = (lessonId: string) => `netka:lesson-notes:${userId ?? "anon"}:${lessonId}`;
  useEffect(() => {
    if (!selectedLessonId || typeof window === "undefined") {
      setNoteText("");
      return;
    }
    setNoteText(window.localStorage.getItem(noteStorageKey(selectedLessonId)) ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLessonId, userId]);
  const handleNoteChange = (value: string) => {
    setNoteText(value);
    if (!selectedLessonId || typeof window === "undefined") return;
    window.localStorage.setItem(noteStorageKey(selectedLessonId), value);
  };

  // Scrolled to top on submit (see submitQuiz) so the result banner and
  // per-question explanations — both rendered at/near the top of this
  // scrollable pane — are actually visible instead of leaving the learner
  // wherever they scrolled to while answering the last question.
  const scrollRef = useRef<HTMLDivElement>(null);
  // Separate from scrollRef above (that one's the main pane, still needed by
  // submitQuiz's scroll-to-top) — the quiz modal is its own scroll container.
  const quizModalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!userId) return;
    setLoadError(null);
    setContentFilesError(null);
    let filesFailed = false;
    Promise.all([
      // These three previously had no .catch() — a transient failure (e.g.
      // Moodle briefly erroring on core_course_get_courses, which happens
      // for real: see moodle.client.ts's "Moodle WS error") rejected the
      // whole Promise.all below, so `course` never got set and nothing
      // after this ran. There was no loading/error guard on `course` before
      // the main render either, so the learner landed on what looked like a
      // blank page right after enrolling, with no error shown anywhere —
      // this is the fix for that "กดลงทะเบียนแล้วไม่ขึ้นว่าลงทะเบียน" report.
      api.courses.get(params.id, userId).catch(() => null),
      api.courses.list(userId).catch(() => []),
      api.enrollments.mine(userId).catch(() => []),
      // Previously uncaught, unlike every sibling call in this Promise.all —
      // a real 403 (e.g. this enrollment record isn't in sync yet) rejected
      // the WHOLE Promise.all, silently blocking chapters/content-files/
      // everything else on this page from ever loading, not just the quiz
      // section. Falls back to null, same as "no quiz configured for this
      // course" already does — the rest of the page (which doesn't need a
      // quiz to render) keeps working either way.
      // Read metadata only; openQuiz() creates a draft after an explicit click.
      // Page visits must never consume/start an assessment attempt.
      api.quiz.forLearner(params.id, userId).catch(() => null),
      api.content.listFilesForCourse(params.id, userId).catch((err) => {
        filesFailed = true;
        console.error("listFilesForCourse failed", err);
        return [];
      }),
      api.content.listChapters(params.id).catch(() => []),
      api.content.getChapterProgress(userId, params.id).catch(() => [] as string[]),
      api.content.getLessonProgress(userId, params.id).catch(() => [] as string[]),
    ]).then(async ([c, courses, enrollments, q, files, chapterList, progress, lessonProgress]) => {
      if (!c) {
        setLoadError("ไม่สามารถโหลดข้อมูลรายวิชาได้ อาจเกิดจากระบบ Moodle ขัดข้องชั่วคราว กรุณาลองใหม่อีกครั้ง");
        return;
      }
      setCourse(c);
      setAllCourses(courses);
      setEnrollment(enrollments.find((e) => e.courseId === params.id) ?? null);
      setQuiz(q);
      setContentFiles(files);
      if (filesFailed) {
        setContentFilesError("โหลดรายการเอกสาร/วิดีโอของบทเรียนไม่สำเร็จ อาจเกิดจากปัญหาชั่วคราวของระบบหรือ session หมดอายุ");
      }
      const needAck = files.filter((f) => f.requireReadAcknowledgment);
      if (needAck.length > 0) {
        Promise.all(needAck.map((f) => api.content.getAcknowledgment(f.contentFileId).catch(() => null))).then(
          (results) => {
            const ackedIds = needAck.filter((_, i) => !!results[i]).map((f) => f.contentFileId);
            setAcknowledgedFileIds(new Set(ackedIds));
          }
        );
      }
      if (q) {
        // q.answers already reflects anything autosaved from a prior
        // session (start() resumes the same in-progress draft rather than
        // reshuffling a fresh one), so a refresh never loses picks already
        // made.
        setAnswers([]);
        // Not starting the countdown here (was: setSecondsLeft(...)) — the
        // quiz-taking UI that used to display it and let a learner answer
        // was removed from this page, but the auto-submit effect below still
        // fired the moment secondsLeft ticked down. With nothing on screen
        // to answer, that silently burned one of the learner's 3 quiz
        // attempts on every page load, invisibly. Leaving secondsLeft null
        // keeps that effect permanently inert.
      }

      const sorted = [...chapterList].sort((a, b) => a.order - b.order);
      setChapters(sorted);
      setCompletedChapterIds(progress);
      setCompletedLessonIds(lessonProgress);

      const lessonsPerChapter = await Promise.all(sorted.map((ch) => api.content.listLessons(ch.chapterId)));
      const map: Record<string, string> = {};
      const flatLessons: Lesson[] = [];
      sorted.forEach((ch, i) =>
        lessonsPerChapter[i].forEach((l) => {
          map[l.lessonId] = ch.chapterId;
          flatLessons.push(l);
        })
      );
      setLessonChapterMap(map);
      setAllLessons(flatLessons);

      // Default to the first chapter that's unlocked and not yet done —
      // real, computed from real completion state, not hardcoded to chapter 1.
      const firstOpen = sorted.find((ch, i) => {
        const locked = i > 0 && !progress.includes(sorted[i - 1].chapterId);
        return !locked && !progress.includes(ch.chapterId);
      });
      const openChapterId = firstOpen?.chapterId ?? sorted[0]?.chapterId ?? null;
      setSelectedChapterId(openChapterId);
      const lessonsInOpenChapter = flatLessons.filter((l) => l.chapterId === openChapterId).sort((a, b) => a.order - b.order);
      const firstOpenLesson = lessonsInOpenChapter.find((l) => !lessonProgress.includes(l.lessonId));
      setSelectedLessonId(firstOpenLesson?.lessonId ?? lessonsInOpenChapter[0]?.lessonId ?? null);
    });
  }, [userId, params.id, contentReloadToken]);

  // Re-derive the selected Lesson whenever the learner switches Chapter in
  // the left nav — same "first not-yet-done" default as the initial load.
  useEffect(() => {
    if (!selectedChapterId) return;
    const inChapter = allLessons.filter((l) => l.chapterId === selectedChapterId).sort((a, b) => a.order - b.order);
    if (inChapter.length === 0) {
      setSelectedLessonId(null);
      return;
    }
    if (inChapter.some((l) => l.lessonId === selectedLessonId)) return;
    const firstOpen = inChapter.find((l) => !completedLessonIds.includes(l.lessonId));
    setSelectedLessonId(firstOpen?.lessonId ?? inChapter[0].lessonId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedChapterId, allLessons]);

  useEffect(() => {
    if (!userId) return;
    api.content.getResetStatus(userId, params.id).then(setResetGate);
  }, [userId, params.id]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    api.content
      .getSkipEligibility(userId, params.id)
      .then((r) => !cancelled && setCanSkipLessons(!!r?.eligible))
      .catch(() => !cancelled && setCanSkipLessons(false));
    return () => {
      cancelled = true;
    };
  }, [userId, params.id, contentReloadToken]);

  const isChapterLocked = (index: number) => index > 0 && !completedChapterIds.includes(chapters[index - 1].chapterId);
  const allChaptersComplete = chapters.length > 0 && chapters.every((ch) => completedChapterIds.includes(ch.chapterId));

  // A Quiz Lesson is the assessment gateway, not its own prerequisite.
  const quizPrerequisiteLessons = allLessons.filter((lesson) => lesson.type !== "Quiz");
  const quizOnlyCourse = getLearningPageMode(allLessons) === "exam-first";
  // Quiz-only courses have no learning prerequisite; missing/empty lesson data
  // fails closed in getLearningPageMode and keeps the normal course flow.
  const quizPrerequisitesComplete =
    (quizPrerequisiteLessons.length > 0 &&
      quizPrerequisiteLessons.every((lesson) => completedLessonIds.includes(lesson.lessonId))) ||
    quizOnlyCourse;
  // วิชาแบบทดสอบ PDPA เท่านั้น: สอบครั้งเดียว + ตอบครบทุกข้อ (วิชาอื่นเป็น false ทุกจุดที่ใช้)
  const pdpaExam = isPdpaExamCourse(course);

  // Real bug report follow-up: the end-of-course exam panel below used to
  // just not render at all while !allChaptersComplete — no message, nothing,
  // a silent gap where the exam "should" be. This is what fills that gap:
  // exactly which Chapter(s)/Lesson(s) are still incomplete, computed purely
  // from state already loaded for the sidebar (chapters/completedChapterIds/
  // allLessons/completedLessonIds) — no new API call or backend field needed.
  const incompleteChapterLessons = chapters
    .filter((ch) => !completedChapterIds.includes(ch.chapterId))
    .map((ch) => ({
      chapter: ch,
      lessons: allLessons
        .filter((l) => l.chapterId === ch.chapterId && l.type !== "Quiz" && !completedLessonIds.includes(l.lessonId))
        .sort((a, b) => a.order - b.order),
    }));

  const lessonsInChapter = allLessons.filter((l) => l.chapterId === selectedChapterId).sort((a, b) => a.order - b.order);

  // The exam panel lives on the course's Quiz lesson, or on the last lesson
  // when the course has a published exam but no Quiz-type lesson.
  const lessonsInCourseOrder = chapters.flatMap((ch) =>
    allLessons.filter((l) => l.chapterId === ch.chapterId).sort((a, b) => a.order - b.order)
  );
  const examHostLessonId = pickExamHostLessonId(lessonsInCourseOrder);

  // Workflow 24 ข้อ "ปลดล็อก Lesson ถัดไป" — a Lesson stays locked only when
  // the PREVIOUS Lesson in this Chapter both (a) isn't done yet and (b) has
  // at least one ContentFile with requireSequential set — that flag existed
  // on ContentFile already (see UploadContentStep.tsx's admin toggle) but
  // nothing ever read it before, so every course defaulted to every Lesson
  // in a Chapter being freely jumpable regardless of order. Defaulting to
  // false (the entity's own default) means existing courses that never set
  // it keep behaving exactly as before — this only locks a Lesson when an
  // admin actually opted a prior one into sequential viewing.
  // นโยบาย 2026-08-31: ล็อก Lesson ถัดไปเสมอจนกว่า Lesson ก่อนหน้าจะ complete
  // จริง (วิดีโอครบ 100% — ดู handleVideoTimeUpdate ด้านล่าง) ทุกหมวดทุกบท —
  // เดิมพึ่ง requireSequential ที่ admin ต้องเปิดเองต่อ ContentFile (default
  // false ทุกคอร์สที่ไม่เคยตั้งค่านี้ — แปลว่าที่ผ่านมา sidebar นี้แทบไม่เคย
  // ล็อกจากการดูวิดีโอไม่ครบเลย ทั้งที่ปุ่ม "บทเรียนถัดไป" ถูกล็อกแล้วก็ตาม
  // เป็นช่องโหว่ให้ข้าม Lesson ผ่าน sidebar แทนได้) จึงตัดเงื่อนไข
  // requireSequential ออก
  const isLessonLocked = (index: number) => {
    if (index === 0) return false;
    const prev = lessonsInChapter[index - 1];
    return !completedLessonIds.includes(prev.lessonId);
  };
  const selectedLesson = lessonsInChapter.find((l) => l.lessonId === selectedLessonId) ?? null;
  const allLessonsInChapterComplete = lessonsInChapter.length === 0 || lessonsInChapter.every((l) => completedLessonIds.includes(l.lessonId));
  // Content shown in the main pane is now scoped to the SELECTED LESSON
  // (was the whole chapter before Workflow 11's per-Lesson structure existed).
  const chapterFiles = contentFiles.filter((f) => f.lessonId === selectedLessonId);

  // Prev/Next Lesson navigation footer — reuses the exact same lock rules
  // as the sidebar (isLessonLocked/isChapterLocked) so this can never jump
  // the learner into content the sidebar itself would refuse to open.
  // Deliberately scoped to "next Lesson in this Chapter, then first Lesson
  // of the next Chapter" rather than a flattened whole-course sequence —
  // crossing a Chapter boundary already has its own real gate (the Chapter
  // must be marked complete first), so this must respect that too, not
  // just Lesson-level locking.
  const selectedChapterObj = chapters.find((c) => c.chapterId === selectedChapterId) ?? null;
  const selectedChapterIndex = chapters.findIndex((c) => c.chapterId === selectedChapterId);
  const currentLessonIndex = lessonsInChapter.findIndex((l) => l.lessonId === selectedLessonId);
  const prevLessonInChapter = currentLessonIndex > 0 ? lessonsInChapter[currentLessonIndex - 1] : null;
  const isLastLessonOfChapter = currentLessonIndex >= 0 && currentLessonIndex === lessonsInChapter.length - 1;
  const nextLessonInChapter =
    currentLessonIndex >= 0 && currentLessonIndex < lessonsInChapter.length - 1
      ? lessonsInChapter[currentLessonIndex + 1]
      : null;
  // "ล็อกตามลำดับ" เดิม (Workflow 24) แค่ล็อกเมื่อ Lesson ก่อนหน้ามีไฟล์ที่ตั้ง
  // requireSequential ไว้เท่านั้น (default false ทุกคอร์สที่ไม่เคยตั้งค่านี้) —
  // ยังไม่พอสำหรับ policy "ต้องดูวิดีโอครบ 100% ก่อนไปบทถัดไป ทุกหมวดทุกบท"
  // (2026-08-31) จึงรวมกับเงื่อนไขวิดีโอ 100% ของ Lesson ปัจจุบันแยกต่างหาก
  // ด้านล่าง (นิยามหลัง primaryVideo/watchProgress พร้อมใช้งาน) เสมอ ไม่ขึ้นกับ
  // requireSequential เลย
  const nextChapter = selectedChapterIndex >= 0 ? chapters[selectedChapterIndex + 1] : null;

  // Skip ±10s / playback speed — a light custom toolbar next to the native
  // <video controls>, acting directly on the same videoElRef the real
  // watch-percent tracking (handleVideoTimeUpdate/handleVideoProgressTick)
  // already reads currentTime/duration from. Neither of these touches that
  // tracking: seeking still goes through the existing onTimeUpdate handler
  // (a >2s jump is already excluded from "watched seconds" there), and
  // playbackRate has no effect on currentTime/duration at all.
  const seekBy = (deltaSeconds: number) => {
    const video = videoElRef.current;
    if (!video || !isFinite(video.duration)) return;
    const target = Math.min(Math.max(0, video.currentTime + deltaSeconds), video.duration);
    // ปุ่ม skip +10s ก็ห้ามข้ามเกินจุดที่เคยดูจริงเช่นกัน (เว้นแต่ดูจบแล้ว) —
    // ย้อนกลับ (deltaSeconds ติดลบ) ยังทำได้อิสระเสมอ
    const capped =
      deltaSeconds > 0 && watchProgress?.status !== "completed" ? Math.min(target, maxReachedTimeRef.current) : target;
    video.currentTime = capped;
  };
  const changeSpeed = (rate: number) => {
    setPlaybackRate(rate);
    if (videoElRef.current) videoElRef.current.playbackRate = rate;
  };

  // Full reload afterward rather than patching individual pieces of state —
  // a self-reset touches chapters, quiz attempts-used, AND enrollment
  // status all at once, and re-fetching every one of those correctly is
  // exactly what the page's own initial load effects already do.
  const handleSelfReset = async () => {
    if (!userId) return;
    const ok = await confirm({
      title: "รีเซ็ตบทเรียนของฉัน?",
      message: "ความคืบหน้าและสิทธิ์ทำแบบทดสอบของรายวิชานี้จะถูกล้าง คุณต้องเริ่มเรียนใหม่ตั้งแต่บทที่ 1 และทำย้อนกลับไม่ได้",
      confirmLabel: "รีเซ็ตบทเรียน",
      cancelLabel: "ไม่รีเซ็ต",
      destructive: true,
    });
    if (!ok) return;
    setSelfResetting(true);
    setSelfResetError(null);
    try {
      await api.content.resetChapterProgress(userId, params.id);
      window.location.reload();
    } catch (err: any) {
      setSelfResetError(err.message);
      setSelfResetting(false);
    }
  };

  const handleAcknowledge = async (contentFileId: string) => {
    setAcknowledging(contentFileId);
    try {
      await api.content.acknowledge(contentFileId);
      setAcknowledgedFileIds((cur) => new Set(cur).add(contentFileId));
    } finally {
      setAcknowledging(null);
    }
  };

  const handleMarkChapterComplete = async () => {
    if (!userId || !selectedChapterId) return;
    setMarkingComplete(true);
    setChapterCompleteError(null);
    try {
      await api.content.markChapterComplete(selectedChapterId, userId, params.id);
      const progress = await api.content.getChapterProgress(userId, params.id);
      setCompletedChapterIds(progress);
      const idx = chapters.findIndex((c) => c.chapterId === selectedChapterId);
      const next = chapters[idx + 1];
      if (next) setSelectedChapterId(next.chapterId);
    } catch (err: any) {
      // Real gate now (see content.service.ts's markChapterComplete) — every
      // Lesson in this Chapter needs its own LessonProgress row first, per
      // that Lesson's own completionRule (Workflow 11), not just this one
      // Chapter-level button.
      setChapterCompleteError(err.message);
    } finally {
      setMarkingComplete(false);
    }
  };

  // completionRule "manual" / "submit_required" (Workflow 11) — the
  // learner's own explicit action is enough to satisfy either rule; see
  // content.service.ts's updateLessonProgress for why both are
  // self-attested here rather than needing a real grading/review step.
  const handleMarkLessonComplete = async () => {
    if (!userId || !selectedLessonId) return;
    setMarkingLessonComplete(true);
    setLessonActionError(null);
    try {
      const res = await api.content.updateLessonProgress(selectedLessonId, userId, params.id);
      const progress = await api.content.getLessonProgress(userId, params.id);
      setCompletedLessonIds(progress);
      // The server answers 200 + completed:false (with a reason) when a gate
      // such as a required-document acknowledgment is still open — this used
      // to be swallowed, so the button looked dead.
      if (!res.completed) {
        setLessonActionError(res.blockedReason ?? "ยังทำเครื่องหมายว่าเรียนจบไม่ได้");
        return;
      }
      const idx = lessonsInChapter.findIndex((l) => l.lessonId === selectedLessonId);
      const next = lessonsInChapter[idx + 1];
      if (next) setSelectedLessonId(next.lessonId);
    } catch (err: any) {
      setLessonActionError(err?.message ?? "บันทึกไม่สำเร็จ");
    } finally {
      setMarkingLessonComplete(false);
    }
  };

  // Round-2 "ทำเครื่องหมายว่าเรียนแล้ว" — server re-checks that this learner
  // passed/was certified in this course before (see ContentService.hasPriorCompletion).
  // Stays on the lesson so the learner can press "บทเรียนถัดไป" themselves.
  const handleMarkPreviouslyCompleted = async () => {
    if (!userId || !selectedLessonId) return;
    setMarkingLessonComplete(true);
    setLessonActionError(null);
    try {
      const res = await api.content.markLessonPreviouslyCompleted(selectedLessonId, userId, params.id);
      if (!res.completed) {
        setLessonActionError(res.blockedReason ?? "ยังทำเครื่องหมายว่าเรียนแล้วไม่ได้");
        return;
      }
      setCompletedLessonIds((ids) => (ids.includes(selectedLessonId) ? ids : [...ids, selectedLessonId]));
    } catch (err: any) {
      setLessonActionError(err?.message ?? "บันทึกไม่สำเร็จ");
    } finally {
      setMarkingLessonComplete(false);
    }
  };

  // Completes the current lesson without moving the learner (auto path used
  // once the video has really been watched to the end).
  const autoCompleteFiredRef = useRef<string | null>(null);
  const completeLessonInPlace = async (lessonId: string) => {
    if (!userId || autoCompleteFiredRef.current === lessonId) return;
    autoCompleteFiredRef.current = lessonId;
    try {
      const res = await api.content.updateLessonProgress(lessonId, userId, params.id);
      if (res.completed) {
        setCompletedLessonIds((ids) => (ids.includes(lessonId) ? ids : [...ids, lessonId]));
      } else {
        autoCompleteFiredRef.current = null;
        setLessonActionError(res.blockedReason ?? null);
      }
    } catch {
      autoCompleteFiredRef.current = null;
    }
  };

  // completionRule "watch_percent" — fires once per crossing of the
  // threshold (the `firedRef` guard on the caller side keeps a fast
  // <video> timeupdate loop from POSTing repeatedly once already complete).
  const handleVideoWatchProgress = async (percent: number) => {
    if (!userId || !selectedLessonId) return;
    const lessonId = selectedLessonId;
    const res = await api.content.updateLessonProgress(lessonId, userId, params.id, percent);
    if (res.completed) {
      setCompletedLessonIds((ids) => (ids.includes(lessonId) ? ids : [...ids, lessonId]));
    } else {
      // Let the next tick/flush retry instead of staying stuck behind the
      // fired-once guard, and tell the learner why (e.g. required document
      // acknowledgment still open).
      watchCompleteFiredRef.current = null;
      setLessonActionError(res.blockedReason ?? null);
    }
  };

  // The main video area shows the SELECTED CHAPTER's first real
  // uploaded/linked Video file — an external link is used directly; an
  // uploaded file needs a real authenticated blob fetch first (same
  // pattern as openCertificate below), since a plain <video src> can't
  // attach the Bearer token the backend's global guard requires.
  const primaryVideo = chapterFiles.find((f) => f.contentType === "Video");
  const otherFiles = chapterFiles.filter((f) => f !== primaryVideo);
  // Document/Slide are the only two types openContentFile routes through the
  // tracked embedded viewer (see its own comment) — Lab/H5P open in a new tab
  // with no read-tracking, so they're deliberately excluded from this gate.
  const lessonDocs = chapterFiles.filter((f) => f.contentType === "Document" || f.contentType === "Slide");

  // Guards the watch_percent POST to firing once per Lesson, not on every
  // <video> timeupdate tick (several per second) once the threshold's
  // already been crossed.
  const watchCompleteFiredRef = useRef<string | null>(null);
  useEffect(() => {
    watchCompleteFiredRef.current = null;
  }, [selectedLessonId]);

  const handleVideoTimeUpdate = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    if (!selectedLesson || selectedLesson.completionRule !== "watch_percent") return;
    if (!selectedLessonId || completedLessonIds.includes(selectedLessonId)) return;
    if (watchCompleteFiredRef.current === selectedLessonId) return;
    const video = e.currentTarget;
    if (!video.duration) return;
    const percent = (trustedPosition(video.currentTime) / video.duration) * 100;
    // นโยบาย 2026-08-31: ต้องดูวิดีโอครบ 100% ก่อนปลดล็อกบทเรียน/บทถัดไป
    // ทุกหมวดทุกบทเรียน — เดิมใช้ selectedLesson.completionThreshold (ค่า
    // เริ่มต้น 90%) ซึ่งไม่สอดคล้องกับ policy "ต้องดูให้ครบตามนาที" ที่ตั้งไว้
    // กับตัวกันลากข้ามวิดีโอ (ดู maxReachedTimeRef/clampVideoSeek ด้านบน) —
    // ตั้งใจไม่ใช้ completionThreshold จาก DB อีกต่อไปที่นี่ เพื่อให้ทุก Lesson
    // บังคับ 100% เหมือนกันหมด ไม่ขึ้นกับค่าที่เคยตั้งไว้ต่อบทเรียน
    const threshold = 100;
    if (percent >= threshold) {
      watchCompleteFiredRef.current = selectedLessonId;
      handleVideoWatchProgress(percent);
    }
  };

  // Workflow 25 (การติดตามวิดีโอ) — ตำแหน่งล่าสุด/เวลาที่ดูจริงสะสม แยกจาก
  // handleVideoTimeUpdate ข้างบน (ซึ่งมีหน้าที่แค่เช็ค completion threshold
  // ครั้งเดียว) ตัวนี้รายงานเป็นช่วงๆ ทุก ~5 วินาทีระหว่างเล่น + ตอนหยุด/ปิด
  // เพื่อให้ resume ตำแหน่งเดิมได้จริงเวลากลับมาเปิดซ้ำ
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const lastPositionRef = useRef(0);
  const accumulatedWatchedRef = useRef(0);
  const lastBeaconAtRef = useRef(0);
  // ห้ามลากวิดีโอข้ามไปข้างหน้าเกินจุดที่เคยดูจริงแล้ว (นโยบาย: ต้องดูให้ครบ
  // ตามนาที ห้ามลากข้าม) — เก็บจุดไกลที่สุดที่ "เล่นจริง" ไปถึงแล้ว ใช้ตรึง
  // ทั้ง native scrubber (onSeeking ของ <video>) และปุ่ม skip +10s ด้านล่าง
  // ลากถอยหลัง/กรอกลับยังทำได้ปกติ ไม่ได้ถูกจำกัด
  const maxReachedTimeRef = useRef(0);
  const [watchProgress, setWatchProgress] = useState<VideoWatchProgress | null>(null);
  const resumedLessonRef = useRef<string | null>(null);
  // Responses can arrive late: the flush fired when leaving lesson A resolves
  // while lesson B is already selected, and two flushes can resolve out of
  // order. Only accept a response for the lesson on screen, and never let it
  // lower the percent already known — otherwise lesson B inherited A's
  // "100% watched" (video gate bypass) or a late 97% hid a real 100%.
  const selectedLessonIdRef = useRef<string | null>(null);
  selectedLessonIdRef.current = selectedLessonId;
  const acceptWatchProgress = (p: VideoWatchProgress | null) => {
    if (p && p.lessonId !== selectedLessonIdRef.current) return;
    setWatchProgress((prev) => (p && prev && prev.lessonId === p.lessonId && prev.watchPercent > p.watchPercent ? prev : p));
  };

  // Real bug found 2026-09-02: scrubbing straight to the end of the video
  // (either a fast far seek that clampVideoSeek's onSeeking/onSeeked race
  // doesn't win, or pausing then seeking to the end, which fires a real
  // "ended" event) let the completion check and every position-flush call
  // read the raw seeked-to position instead of the real furthest-watched
  // point — reporting 100% watched without ever actually playing the
  // video. maxReachedTimeRef only advances on genuine small (<2s) forward
  // playback steps (see handleVideoProgressTick below), so clamping every
  // reported position to it closes the hole regardless of which handler
  // fires first. Once watchPercent has legitimately reached 100, no
  // further clamping is applied — free scrubbing afterward is fine.
  const trustedPosition = (raw: number) =>
    (watchProgress?.watchPercent ?? 0) >= 100 ? raw : Math.min(raw, maxReachedTimeRef.current);

  useEffect(() => {
    // Lesson เปลี่ยน — รีเซ็ต tracker ในตัว แล้วโหลดความคืบหน้าเดิม (ถ้ามี)
    // สำหรับ resume ตำแหน่งล่าสุดตอน metadata โหลดเสร็จ (onLoadedMetadata)
    lastPositionRef.current = 0;
    accumulatedWatchedRef.current = 0;
    lastBeaconAtRef.current = 0;
    maxReachedTimeRef.current = 0;
    resumedLessonRef.current = null;
    setWatchProgress(null);
    if (!userId || !selectedLessonId) return;
    const video = videoElRef.current;
    api.content.getWatchProgress(selectedLessonId, userId, params.id).then(acceptWatchProgress);

    // ออกจาก Lesson นี้ (สลับบท/ออกจากหน้า) — flush ตำแหน่งล่าสุดที่ค้างอยู่
    // ก่อนสลับ (best-effort, ครอบคลุมการนำทางปกติภายในแอป ไม่ครอบคลุม
    // ปิดแท็บ/รีเฟรชตรงๆ ซึ่งต้องใช้ navigator.sendBeacon ที่แนบ auth
    // header ไม่ได้ในสถาปัตยกรรมนี้)
    return () => {
      if (video && accumulatedWatchedRef.current > 0) {
        flushWatchProgress(trustedPosition(video.currentTime), video.duration || undefined);
      }
      // สลับ Lesson ระหว่างเอกสารเปิดค้างอยู่ — flush เวลาอ่านที่สะสมไว้แล้ว
      // ปิด viewer (Workflow 26 ใช้ contentFileId/lessonId ของ Lesson เดิม
      // เท่านั้น ค้างไว้ต่อจะบันทึกผิด Lesson)
      if (docViewerFileRef.current) {
        flushReadProgress();
        docViewerFileRef.current = null;
        setDocViewerFile(null);
        setDocViewerBlob(null);
        setDocViewerUrl((url) => {
          if (url) URL.revokeObjectURL(url);
          return null;
        });
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLessonId, userId, params.id]);

  // Same "load existing progress when the Lesson changes" shape as
  // watchProgress's own effect just above, one fetch per Document/Slide file
  // instead of one video — this is what lets the manual-completion gate below
  // recognize a document already fully read in a PAST session (not just live
  // within this page load) without making the learner re-open it.
  useEffect(() => {
    setDocReadProgress({});
    if (!userId || !selectedLessonId || lessonDocs.length === 0) return;
    Promise.all(
      lessonDocs.map((f) =>
        api.content
          .getReadProgress(f.contentFileId, userId, params.id)
          .then((p) => [f.contentFileId, p] as const)
          .catch(() => [f.contentFileId, null] as const)
      )
    ).then((entries) => setDocReadProgress(Object.fromEntries(entries)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLessonId, userId, params.id]);

  // Real gate for the "manual" completionRule button below (271/318 lessons
  // — every OTHER rule already has its own real gate: watch_percent
  // auto-completes off watchProgress, submit_required/session_attendance
  // have their own distinct flows). Vacuously satisfied when this Lesson has
  // no video/no document at all, so Workshop-adjacent manual Lessons with
  // neither keep working exactly as before — this only tightens the 144/271
  // manual Lessons that actually have a document (and, if content ever grows
  // to attach a video to a manual Lesson too — none do today — that as well).
  const manualVideoSatisfied = !primaryVideo || isVideoWatched(watchProgress?.watchPercent);
  // Only gate a doc's read-progress when it's the lesson's real standalone
  // content (no paired video) or an admin explicitly flagged it as
  // requireReadAcknowledgment — a doc that merely mirrors an already-watched
  // video's script shouldn't force a separate 30-minute re-read on top.
  const gatedDocs = lessonDocs.filter((f) => !primaryVideo || f.requireReadAcknowledgment);
  const manualDocsSatisfied = gatedDocs.every((f) => docReadProgress[f.contentFileId]?.status === "completed");
  const manualCompletionReady = manualVideoSatisfied && manualDocsSatisfied;

  // Once the video has genuinely been watched to the end, complete the lesson
  // right away so "บทเรียนถัดไป" appears without a refresh or a second pass:
  // - watch_percent: the server already completed it when the progress beacon
  //   crossed the threshold, but this page's completedLessonIds never learned
  //   about it (only reload or a second playback synced it).
  // - manual + video (the bulk of lessons): nothing else is left to confirm.
  useEffect(() => {
    if (!selectedLesson || !selectedLessonId || !primaryVideo) return;
    if (completedLessonIds.includes(selectedLessonId)) return;
    if (!watchProgress || watchProgress.lessonId !== selectedLessonId || !isVideoWatched(watchProgress.watchPercent)) return;
    if (
      selectedLesson.completionRule === "watch_percent" ||
      (selectedLesson.completionRule === "manual" && manualCompletionReady)
    ) {
      completeLessonInPlace(selectedLessonId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watchProgress, selectedLessonId, completedLessonIds, manualCompletionReady]);

  // นโยบาย 2026-08-31: ปุ่ม "บทเรียนถัดไป"/"ไปบทถัดไป" ต้องล็อกเมื่อวิดีโอ
  // ของ Lesson ปัจจุบันยังดูไม่ครบ 100% เสมอ ทุกหมวดทุกบทเรียน — ใช้
  // watchPercent ตรงๆ ไม่พึ่ง watchProgress.status (ซึ่งฝั่ง backend อาจตัดสิน
  // "completed" ด้วย threshold ของตัวเองที่ไม่ใช่ 100% ก็ได้) และไม่พึ่ง
  // isLessonLocked/requireSequential เดิม (ค่า default false ทุกคอร์สที่ไม่
  // เคยตั้ง flag นี้ไว้ — แปลว่าที่ผ่านมาปุ่มนี้แทบไม่เคยถูกล็อกจากวิดีโอเลย)
  const currentLessonCompleted = !!selectedLessonId && completedLessonIds.includes(selectedLessonId);
  const currentLessonVideoDone = isVideoGateSatisfied({
    hasVideo: !!primaryVideo,
    watchPercent: watchProgress?.watchPercent,
    lessonCompleted: currentLessonCompleted,
    canSkip: canSkipLessons,
  });
  const { nextLessonLocked, nextChapterLocked, nextChapterNeedsMarking } = getNextNavState({
    lessonCompleted: currentLessonCompleted,
    videoGateOk: currentLessonVideoDone,
    allLessonsInChapterComplete,
    chapterCompleted: !!selectedChapterId && completedChapterIds.includes(selectedChapterId),
    canSkip: canSkipLessons,
  });

  const flushWatchProgress = (position: number, duration?: number) => {
    if (!userId || !selectedLessonId || !primaryVideo) return;
    const delta = accumulatedWatchedRef.current;
    accumulatedWatchedRef.current = 0;
    lastBeaconAtRef.current = Date.now();
    if (delta <= 0 && position === lastPositionRef.current) return;
    api.content
      .recordWatchProgress(selectedLessonId, userId, params.id, position, delta, duration)
      .then(acceptWatchProgress)
      .catch(() => {});
  };

  // Workflow 26 (การอ่านเอกสาร) "บันทึก Progress การอ่าน" — periodic beacon,
  // same shape as flushWatchProgress above. deltaSeconds is capped at 30s by
  // the backend (see ContentService.recordReadProgress) so a throttled
  // background tab waking up can't inflate readSeconds in one report.
  const flushReadProgress = () => {
    const file = docViewerFileRef.current;
    const delta = docAccumulatedRef.current;
    docAccumulatedRef.current = 0;
    docLastBeaconAtRef.current = Date.now();
    if (!file || !userId || !selectedLessonId || delta <= 0) return;
    // Feeds the manual-completion gate below live — without this, finishing
    // the required reading time only unlocked the "mark complete" button
    // after a full page reload (the next getReadProgress fetch), not the
    // moment the countdown actually hit zero.
    api.content
      .recordReadProgress(file.contentFileId, userId, selectedLessonId, params.id, delta)
      .then((p) => setDocReadProgress((prev) => ({ ...prev, [file.contentFileId]: p })))
      .catch(() => {});
  };

  const closeDocViewer = () => {
    flushReadProgress();
    docViewerFileRef.current = null;
    setDocViewerFile(null);
    setDocViewerBlob(null);
    setDocViewerMarkdownHtml(null);
    setDocViewerUrl((url) => {
      if (url) URL.revokeObjectURL(url);
      return null;
    });
  };

  // สะสมเวลาที่แท็บอยู่ในโฟกัสจริงทุกวินาทีระหว่างเปิด viewer ค้างไว้ (ไม่นับ
  // ตอนสลับแท็บ/ย่อหน้าต่างไปทำอย่างอื่น เหมือน readSeconds ของ
  // VideoWatchProgress) ส่งขึ้น server ทุก ~5 วินาที
  useEffect(() => {
    if (!docViewerFile) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible" && document.hasFocus()) {
        docAccumulatedRef.current += 1;
      }
      if (Date.now() - docLastBeaconAtRef.current >= 5000) {
        flushReadProgress();
      }
    }, 1000);
    return () => {
      clearInterval(id);
      flushReadProgress();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docViewerFile]);

  // Renders a Word doc client-side into docxContainerRef once the modal
  // (and thus the container div) has actually mounted — docViewerBlob is
  // only ever set together with docViewerFile, so by the time this effect
  // runs post-commit, the ref is populated. Clears any previous render
  // first so switching between two Word docs back-to-back doesn't stack
  // output from both.
  useEffect(() => {
    if (!docViewerBlob || !docxContainerRef.current) return;
    docxContainerRef.current.innerHTML = "";
    renderDocxAsync(docViewerBlob, docxContainerRef.current).catch(() => {
      setFileError("ไม่สามารถแสดงเอกสาร Word นี้ในหน้าเว็บได้ กรุณากดดาวน์โหลดแทน");
    });
  }, [docViewerBlob]);

  const handleVideoProgressTick = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const video = e.currentTarget;
    const step = video.currentTime - lastPositionRef.current;
    // ก้าวหน้าเล็กน้อยแบบต่อเนื่อง = กำลังเล่นจริง (ไม่ใช่ seek กระโดดข้าม) —
    // seek ไปข้างหน้า/ถอยหลังไม่นับเป็นเวลาที่ดูจริง
    if (step > 0 && step < 2) accumulatedWatchedRef.current += step;
    // ต้องเช็ค step < 2 เหมือนบรรทัดบน — ไม่งั้นตอนกด/ลาก seek ไปข้างหน้า
    // (jump ใหญ่) เส้นนี้จะขยับ "จุดไกลสุดที่ดูแล้ว" ตามไปทันทีในติ๊กถัดไป
    // ก่อนที่ onSeeking/onSeeked จะทันดีดกลับ ทำให้ตรึงไม่อยู่จริง (พบจริง
    // 2026-08-31 — คลิก progress bar แล้วยังข้ามไปได้ทั้งที่มี guard อยู่แล้ว)
    if (step > 0 && step < 2 && video.currentTime > maxReachedTimeRef.current) maxReachedTimeRef.current = video.currentTime;
    lastPositionRef.current = video.currentTime;
    if (Date.now() - lastBeaconAtRef.current >= 5000) {
      flushWatchProgress(trustedPosition(video.currentTime), video.duration || undefined);
    }
  };

  // ตรึงไม่ให้ลาก scrubber ไปข้างหน้าเกินจุดที่เคยดูจริง — ดูจบแล้ว (completed)
  // ปลดล็อกให้ลากได้อิสระ เพราะพิสูจน์แล้วว่าดูครบตามเกณฑ์
  //
  // ทำไมต้องมีทั้ง onSeeking และ onSeeked: กด "คลิก" ที่ตำแหน่งเดียวบน
  // progress bar (ต่างจาก "ลาก" ต่อเนื่อง) ยังหลุดผ่านไปได้จริง — ยืนยันแล้ว
  // 2026-08-31 ว่า set currentTime ซ้ำระหว่าง event "seeking" (ตอนเบราว์เซอร์
  // กำลัง seek อยู่) ไม่น่าเชื่อถือพอในบางเบราว์เซอร์/บาง fast-seek path เมื่อ
  // เป้าหมายอยู่ไกล (คลิกทีเดียวกระโดดข้าม vs. ลากที่ค่อยๆขยับทีละนิด) —
  // "seeked" (ยิงหลังเบราว์เซอร์ seek เสร็จสมบูรณ์แล้ว) เชื่อถือได้กว่า จึงตรึง
  // ซ้ำอีกชั้นตรงนั้นด้วย เผื่อ onSeeking เพียงอย่างเดียวไม่ทัน
  const clampVideoSeek = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const video = e.currentTarget;
    if (watchProgress?.status === "completed") return;
    if (video.currentTime > maxReachedTimeRef.current + 0.5) {
      video.currentTime = maxReachedTimeRef.current;
    }
  };

  const handleVideoLoadedMetadata = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const video = e.currentTarget;
    if (
      watchProgress &&
      watchProgress.status !== "completed" &&
      watchProgress.lastPositionSeconds > 0 &&
      resumedLessonRef.current !== selectedLessonId
    ) {
      video.currentTime = watchProgress.lastPositionSeconds;
      lastPositionRef.current = watchProgress.lastPositionSeconds;
      maxReachedTimeRef.current = Math.max(maxReachedTimeRef.current, watchProgress.lastPositionSeconds);
      resumedLessonRef.current = selectedLessonId;
    }
  };

  const handleVideoPauseOrEnd = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    // "ended" fires not only on a genuine finish, but also whenever a seek
    // (e.g. dragging the scrubber straight to the end while paused) lands
    // currentTime exactly on duration — trustedPosition rejects that unless
    // maxReachedTimeRef (real continuous playback) actually got there too.
    const video = e.currentTarget;
    flushWatchProgress(trustedPosition(video.currentTime), video.duration || undefined);
  };

  // Real gap found investigating "วิดีโอไม่ขึ้นเลย, empty dark box, ไม่มี
  // loading/error ใดๆ" (2026-08-18 follow-up on the videoUrlError state
  // added earlier) — that earlier fix only covers the PRESIGNED-URL FETCH
  // failing. Once that fetch succeeds and videoUrl is set, control passes
  // entirely to the native <video> element with zero error handling below
  // it: if the browser then fails to actually load bytes from that URL
  // (MinIO transiently unreachable, the URL's host:port unreachable from
  // THIS particular browser/network — see MINIO_PUBLIC_ENDPOINT's
  // docker-compose comment, an expired-mid-fetch presigned URL, a
  // corrupted/unsupported file, an ad-blocker/extension interfering...),
  // the <video> tag just fails silently: no onError handler existed here
  // at all, so this failure mode looked EXACTLY like the "no video exists"
  // placeholder used to (the original bug report), just one layer deeper
  // than the fetch-level fix already covers. MediaError codes 1-4 (see MDN
  // HTMLMediaElement.error) map to network/decode/support failures, none
  // of which retrying the SAME URL fixes — routes into the same
  // videoUrlError UI (with its "ลองใหม่" button) as a fetch failure would,
  // which re-requests a FRESH presigned URL rather than retrying the dead
  // one.
  const handleVideoError = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const mediaError = e.currentTarget.error;
    const reasons: Record<number, string> = {
      1: "การโหลดวิดีโอถูกยกเลิก",
      2: "เครือข่ายขัดข้องระหว่างโหลดวิดีโอ",
      3: "ไฟล์วิดีโอเสียหายหรือถอดรหัสไม่ได้",
      4: "รูปแบบไฟล์วิดีโอนี้เบราว์เซอร์ไม่รองรับ หรือลิงก์วิดีโอใช้งานไม่ได้",
    };
    setVideoUrl(null);
    setVideoUrlLoading(false);
    setVideoUrlError(
      (mediaError ? reasons[mediaError.code] : undefined) ?? "เล่นวิดีโอไม่สำเร็จ กรุณาลองใหม่อีกครั้ง"
    );
  };

  // Architecture fix (2026-08) — was api.content.download() (fetch the
  // ENTIRE file into a Blob, then URL.createObjectURL it) before this: that
  // meant every video fully downloaded through this backend's Node process
  // before a single frame could play, and "seeking" only ever moved within
  // bytes already sitting in browser memory — the backend's own Range
  // support (ContentService.getDownloadStream) was never actually being
  // exercised by real playback at all. A presigned MinIO URL set directly
  // as <video src> lets the browser's native media engine issue real Range
  // GET requests straight to MinIO — instant start, real seeking, and this
  // backend is out of the byte-streaming path entirely for video.
  useEffect(() => {
    // New Lesson selected (or none) — drop whatever URL/error belonged to
    // the PREVIOUS Lesson's video immediately, rather than leaving it
    // rendered (with a mismatched title) until the new one resolves.
    setVideoUrl(null);
    setVideoUrlError(null);
    setVideoUrlLoading(false);
    if (!primaryVideo) return;
    if (primaryVideo.externalLink) {
      setVideoUrl(primaryVideo.externalLink);
      return;
    }
    let cancelled = false;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    setVideoUrlLoading(true);

    // isRefresh distinguishes the FIRST load of this Lesson's video (no
    // video showing yet — a failure here must be surfaced, see the
    // videoUrlError-driven UI branch below) from a background refresh of an
    // already-playing video's about-to-expire URL (a failure here should
    // NOT rip a working <video> out from under someone mid-watch just
    // because one refresh attempt failed — retry quietly instead).
    const loadPresignedUrl = (isRefresh: boolean) => {
      api.content
        .getPresignedUrl(primaryVideo.contentFileId)
        .then(({ url, expiresInSeconds }) => {
          if (cancelled) return;
          // Preserve playback position/state across a mid-session URL
          // refresh below — swapping <video src> otherwise resets
          // currentTime to 0 and pauses. (handleVideoLoadedMetadata's own
          // "resume from server position" logic only fires once per lesson
          // via resumedLessonRef, so it won't fight with this on a refresh.)
          const video = videoElRef.current;
          const resumeAt = video && video.currentTime > 0 ? video.currentTime : null;
          const wasPlaying = !!video && !video.paused && !video.ended;
          setVideoUrl(url);
          setVideoUrlError(null);
          setVideoUrlLoading(false);
          if (video && resumeAt !== null) {
            const onLoaded = () => {
              video.currentTime = resumeAt;
              if (wasPlaying) video.play().catch(() => undefined);
              video.removeEventListener("loadedmetadata", onLoaded);
            };
            video.addEventListener("loadedmetadata", onLoaded);
          }
          // Presigned URLs expire (backend default 20 min, see
          // CONTENT_PRESIGNED_URL_TTL_SECONDS) — refresh with time to spare
          // (70% of the TTL) rather than waiting for MinIO to actually start
          // rejecting requests, so a training video longer than the TTL
          // doesn't break mid-watch.
          refreshTimer = setTimeout(() => loadPresignedUrl(true), expiresInSeconds * 0.7 * 1000);
        })
        .catch((err: any) => {
          if (cancelled) return;
          setVideoUrlLoading(false);
          if (isRefresh) {
            // Already had a working URL playing — don't blank the player
            // over a transient refresh failure, just try again shortly.
            refreshTimer = setTimeout(() => loadPresignedUrl(true), 30_000);
          } else {
            // Nothing has ever loaded for this Lesson yet — this is the
            // case that used to fail completely silently (see the state
            // declarations above): no error, no retry, just the same
            // "ยังไม่มีวิดีโอ..." placeholder as genuinely having no video.
            setVideoUrlError(err?.message || "โหลดวิดีโอไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
          }
        });
    };
    loadPresignedUrl(false);

    return () => {
      cancelled = true;
      if (refreshTimer) clearTimeout(refreshTimer);
    };
  }, [primaryVideo, videoRetryToken]);

  const openContentFile = async (file: ContentFile) => {
    if (file.externalLink) {
      window.open(file.externalLink, "_blank");
      return;
    }
    setFileError(null);
    setOpeningFileId(file.contentFileId);
    try {
      const blob = await api.content.download(file.contentFileId);
      const blobUrl = URL.createObjectURL(blob);
      // Workflow 26 (การอ่านเอกสาร) — Document/Slide เปิดใน embedded viewer
      // แทน window.open เพื่อให้ track เวลาเปิด/เวลาอ่านได้จริง (ดูคอมเมนต์ที่
      // docViewerFileRef ด้านบน) ไฟล์ประเภทอื่น (เช่น Lab) ยังเปิดแท็บใหม่
      // เหมือนเดิมเพราะไม่มี read-tracking ผูกอยู่
      if (file.contentType === "Document" || file.contentType === "Slide") {
        docViewerFileRef.current = file;
        docAccumulatedRef.current = 0;
        docLastBeaconAtRef.current = Date.now();
        setDocViewerFile(file);
        setDocViewerUrl(blobUrl);
        setDocViewerBlob(file.mimeType && WORD_MIME_TYPES.includes(file.mimeType) ? blob : null);
        setDocViewerMarkdownHtml(
          file.mimeType && MARKDOWN_MIME_TYPES.includes(file.mimeType) ? await marked.parse(await blob.text()) : null
        );
        if (userId && selectedLessonId) {
          api.content.recordDocumentOpen(file.contentFileId, userId, selectedLessonId, params.id).catch(() => {});
        }
      } else {
        window.open(blobUrl, "_blank");
        setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
      }
    } catch (err: any) {
      setFileError(err.message);
    } finally {
      setOpeningFileId(null);
    }
  };

  // Real countdown, not decorative — reaching 0 auto-submits whatever's
  // answered so far, same as a proctored exam timing out.
  useEffect(() => {
    if (secondsLeft === null || result) return;
    if (secondsLeft <= 0) {
      submitQuiz();
      return;
    }
    const t = setTimeout(() => setSecondsLeft((s) => (s === null ? null : s - 1)), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft, result]);

  // Armed only while the quiz is actually open and being answered (not
  // during the result view). visibilitychange alone (not also window
  // "blur") — switching tabs fires BOTH events in most browsers, since the
  // previously-active tab's window loses focus too, so listening to both
  // double-counted every real switch. visibilitychange is the correct,
  // standard signal for "the user went somewhere else" (tab switch,
  // minimize, switch app) on its own.
  useEffect(() => {
    if (!quizModalOpen || result) return;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") setTabSwitchCount((n) => n + 1);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [quizModalOpen, result]);

  const protectionActive =
    quizModalOpen && !result && !!quiz && !pdpaExam && (quiz.protectionLevel === "light" || quiz.protectionLevel === "full");
  // One question at a time, no going back — only when the quiz is set to "full".
  const fullMode = protectionActive && quiz?.protectionLevel === "full";
  const questionStartRef = useRef(Date.now());
  useEffect(() => {
    questionStartRef.current = Date.now();
  }, [currentQ, fullMode]);

  // ไปข้อถัดไปในโหมดเข้มงวด พร้อมบันทึกเวลาที่ใช้ในข้อนั้น (ใช้เป็นข้อมูลให้ผู้ตรวจเท่านั้น ไม่มีผลต่อคะแนน)
  // หมดเวลา: บันทึกว่าหมดเวลา แล้วข้ามไป (ข้อสุดท้ายหมดเวลา = ส่งคำตอบอัตโนมัติ)
  const advanceQuestion = (timedOut: boolean, elapsedOverride?: number) => {
    const secs = elapsedOverride ?? (Date.now() - questionStartRef.current) / 1000;
    const events = protectionEventsRef.current;
    if (events.length < 200) events.push({ type: "question_time", questionNo: currentQ + 1, counted: false, detail: `${secs.toFixed(1)} วินาที`, at: Date.now() });
    if (timedOut && events.length < 200) events.push({ type: "question_timeout", questionNo: currentQ + 1, counted: false, detail: "หมดเวลาข้อนี้", at: Date.now() });
    if (quiz && currentQ < quiz.questions.length - 1) {
      setCurrentQ((c) => c + 1);
      quizModalRef.current?.scrollTo({ top: 0 });
    } else if (timedOut) {
      submitQuiz();
    }
  };

  useEffect(() => {
    if (!protectionActive || !userId) return;
    const draftId = quiz?.draftId;
    const flush = () => {
      const batch = protectionEventsRef.current.splice(0);
      if (!batch.length) return;
      api.quiz.recordEvents(params.id, { userId, draftId, events: batch }).catch(() => {});
    };
    const t = setInterval(flush, 20000);
    return () => {
      clearInterval(t);
      flush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [protectionActive, userId, params.id, quiz?.draftId]);

  const nextUnlockedCourse = allCourses.find((c) => c.prerequisiteCourseId === params.id);

  const submitQuiz = async () => {
    // Previously a silent no-op whenever `enrollment` was missing (e.g. this
    // user was never actually enrolled in this course) — clicking "ส่งคำตอบ"
    // did visibly nothing at all, with no error and nothing in the console,
    // which is indistinguishable from the button being broken.
    if (!course || !quiz) return;
    if (!enrollment) {
      setSubmitError("ไม่พบการลงทะเบียนเรียนรายวิชานี้ของคุณ — กรุณาลงทะเบียนรายวิชานี้ก่อนทำแบบทดสอบ");
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      // getForLearner may have shuffled both question order (questionOrder)
      // and, per question, choice order (choiceOrder) for display —
      // answers must be translated back through BOTH before submit() (which
      // scores against the quiz's stored, unshuffled order): first the
      // selected choice's displayed position back to its original choice
      // index, then that value placed at the question's original index.
      // questionOrder holds indices into the FULL stored question pool (up
      // to 59 for a 60-question, 3-set course) — sizing this array to just
      // answers.length (the PRESENTED count, e.g. 20) would leave sparse
      // holes past index 19 whenever a non-first set gets picked, which
      // JSON.stringify turns into `null` and fails the backend's
      // "each value in answers must be an integer" validation.
      const orderedAnswers = new Array(Math.max(0, ...quiz.questionOrder) + 1).fill(-1);
      quiz.questionOrder.forEach((originalQuestionIndex, displayIndex) => {
        const selectedDisplayChoice = answers[displayIndex];
        if (selectedDisplayChoice == null || selectedDisplayChoice < 0) return;
        const originalChoiceIndex = quiz.questions[displayIndex].choiceOrder[selectedDisplayChoice];
        orderedAnswers[originalQuestionIndex] = originalChoiceIndex;
      });

      const res = await api.quiz.submit(params.id, {
        userId: userId!,
        userDisplayName: effectiveDisplayName,
        courseTitle: course.title,
        enrollmentId: enrollment.enrollmentId,
        answers: orderedAnswers,
        presentedIndices: quiz.questionOrder,
        tabSwitchCount,
      });
      setResult(res);
      setSecondsLeft(null);
      scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
      quizModalRef.current?.scrollTo({ top: 0, behavior: "smooth" });

      // completionRule "quiz_score" (Workflow 11) — this course's quiz may
      // be tagged (Quiz.lessonId) against one or more Lessons; re-check all
      // of them now that a fresh QuizAttempt exists. Harmless no-op for any
      // Lesson not actually linked to this quiz (checkQuizScoreSatisfied
      // just returns false, not an error).
      const quizScoreLessons = allLessons.filter((l) => l.completionRule === "quiz_score");
      if (quizScoreLessons.length > 0 && userId) {
        await Promise.all(quizScoreLessons.map((l) => api.content.updateLessonProgress(l.lessonId, userId, params.id)));
        const progress = await api.content.getLessonProgress(userId, params.id);
        setCompletedLessonIds(progress);
      }

      // Passing the exam finishes the Quiz lesson that hosts it (rule "manual"
      // — nothing else to confirm), so its "next" button / the chapter gate
      // open immediately instead of needing a separate confirm click.
      const hostLesson = allLessons.find((l) => l.lessonId === examHostLessonId);
      if (res.passed && hostLesson && hostLesson.type === "Quiz" && hostLesson.completionRule === "manual") {
        completeLessonInPlace(hostLesson.lessonId);
      }

      // Refresh attemptsUsed so the "ใช้สิทธิ์ทำแบบทดสอบครบแล้ว" message
      // (below) shows up as soon as this submission was actually the last
      // one allowed — without this, quiz.attemptsUsed stays stale at its
      // pre-submission value.
      if (userId) {
        setQuiz((prev) => (prev ? { ...prev, attemptsUsed: (prev.attemptsUsed ?? 0) + 1 } : prev));
      }
    } catch (err: any) {
      setSubmitError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  // Opens the quiz popup and — only now, with the timer actually visible on
  // screen — arms the countdown. Also used for "ทำแบบทดสอบอีกครั้ง" (retake):
  // re-calling start() gets a freshly shuffled question/choice order and
  // resumes/creates the right draft server-side, same as the very first open.
  const handleOpenQuiz = async () => {
    if (!userId) return;
    setSubmitError(null);
    setResult(null);
    const q = await api.quiz.start(params.id, userId);
    if (!q) return;
    setQuiz(q);
    setAnswers(q.answers);
    const firstOpen = q.answers.findIndex((a: number) => a == null || a < 0);
    setCurrentQ(firstOpen < 0 ? Math.max(0, q.questions.length - 1) : firstOpen);
    // ปัดเป็นวินาทีเต็ม: backend ใหม่ส่งเวลาที่เหลือจริง (ทศนิยมนาที) ให้วิชา PDPA ที่กลับมาทำต่อ; วิชาอื่นเป็นจำนวนเต็มเหมือนเดิม
    setSecondsLeft(q.timeLimitMinutes ? Math.ceil(q.timeLimitMinutes * 60) : null);
    setTabSwitchCount(0);
    setQuizModalOpen(true);
    // "full" level: go fullscreen right away from the click that started the
    // exam (the browser only allows it right after a user action). If it is
    // refused, ExamProtection shows its own "enter fullscreen" gate instead.
    if (q.protectionLevel === "full" && !pdpaExam) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  };

  const handleAnswerSelect = (displayIndex: number, choiceIndex: number) => {
    setAnswers((prev) => {
      const next = [...prev];
      next[displayIndex] = choiceIndex;
      return next;
    });
    if (userId) {
      api.quiz
        .saveDraftAnswer(params.id, userId, displayIndex, choiceIndex)
        .then(() => setDraftSaveFailed(false))
        .catch(() => setDraftSaveFailed(true));
    }
  };

  // Close button: a finished attempt closes straight away; an in-progress one
  // asks first, since closing abandons the attempt (see closeQuizModal).
  const requestCloseQuizModal = () => {
    if (result) closeQuizModal();
    else setConfirmCloseOpen(true);
  };

  const closeQuizModal = () => {
    // Closing mid-attempt (no result yet) = "I'm abandoning this attempt" —
    // discards the in-progress draft server-side so the next open draws a
    // fresh shuffle instead of resuming the same frozen question order.
    // Closing AFTER seeing a result is a no-op on the backend (submit()
    // already deleted that draft), so no need to gate this call on it, but
    // skipping it there avoids a pointless request.
    if (!result && userId) api.quiz.abandon(params.id, userId).catch(() => {});
    setQuizModalOpen(false);
    setSecondsLeft(null);
    setConfirmSubmitOpen(false);
    setConfirmCloseOpen(false);
    setDraftSaveFailed(false);
  };

  // Same fix as certificates/page.tsx: every API route requires a Bearer
  // token (backend's global KeycloakGuard), which a plain <a href
  // target="_blank"> can't attach — that's what made this 401. Fetching the
  // PDF as an authenticated blob and opening THAT url keeps auth intact.
  const openCertificate = async (certificateId: string) => {
    setCertError(null);
    setOpeningCert(true);
    try {
      const blob = await api.certificates.downloadPdf(certificateId);
      const blobUrl = URL.createObjectURL(blob);
      window.open(blobUrl, "_blank");
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    } catch (err: any) {
      setCertError(err.message);
    } finally {
      setOpeningCert(false);
    }
  };

  if (loadError) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 p-10 text-center" style={{ height: "100%" }}>
        <AlertTriangle size={28} className="text-red-500" />
        <div className="text-[13px] font-semibold text-ink">{loadError}</div>
        <button
          onClick={() => window.location.reload()}
          className="rounded-lg px-4 py-2 bg-teal text-white text-[12.5px] font-semibold"
        >
          ลองใหม่อีกครั้ง
        </button>
      </div>
    );
  }

  return (
    <div className="flex overflow-x-auto" style={{ height: "100%" }}>
      <div ref={scrollRef} className="flex-1 min-w-[480px] p-8 overflow-y-auto">
        <div className="text-[11px] text-amber font-bold">{course?.code ?? params.id}</div>

        {resetGate && !pdpaExam && (
          <LoopBanner tone={resetGate.canSelfReset ? "amber" : "red"} icon={RefreshCw}>
            <span className="flex flex-1 min-w-0 items-center justify-between gap-3 flex-wrap font-normal">
              <span>
                {resetGate.canSelfReset
                  ? `รีเซ็ตบทเรียนรายวิชานี้ได้เอง (เหลือ ${resetGate.limit - resetGate.selfResetsUsed} จาก ${resetGate.limit} ครั้ง)`
                  : `ใช้สิทธิ์รีเซ็ตด้วยตัวเองครบ ${resetGate.selfResetsUsed}/${resetGate.limit} ครั้งแล้ว ปุ่มจึงถูกปิดตามกติกา กรุณาติดต่อผู้ดูแลระบบ LMS ที่มีบทบาท Admin โดย Admin ต้องไปที่เมนู “Admin → รีเซ็ตรายวิชาที่เรียน” เลือกชื่อคุณและรายวิชานี้ แล้วกด “Admin รีเซ็ตและคืนสิทธิ์ 3 ครั้ง”`}
              </span>
              <button
                onClick={handleSelfReset}
                disabled={!resetGate.canSelfReset || selfResetting}
                title={!resetGate.canSelfReset ? "ครบสิทธิ์รีเซ็ตด้วยตัวเองแล้ว ต้องให้ผู้ดูแลระบบ LMS ที่มีบทบาท Admin รีเซ็ตให้" : undefined}
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 bg-red text-white text-[12px] font-semibold disabled:opacity-40 disabled:bg-gray-300 shrink-0"
              >
                <RefreshCw size={13} /> {selfResetting ? "กำลังรีเซ็ต..." : resetGate.canSelfReset ? "รีเซ็ตบทเรียนของฉัน" : `ครบสิทธิ์ ${resetGate.selfResetsUsed}/${resetGate.limit}`}
              </button>
            </span>
          </LoopBanner>
        )}
        {selfResetError && <div className="text-[12px] text-red mb-4">รีเซ็ตไม่สำเร็จ: {selfResetError}</div>}

        {!quizOnlyCourse && chapters.length > 0 && selectedChapterId && (
          <div className="mb-3">
            <div className="flex items-center justify-between mb-2">
              <div className="text-[14px] font-semibold text-ink">{selectedChapterObj?.title}</div>
              {completedChapterIds.includes(selectedChapterId) ? (
                <span className="flex items-center gap-1 text-[12px] font-semibold text-teal">
                  <CheckCircle2 size={14} /> เรียนจบบทนี้แล้ว
                </span>
              ) : (
                <button
                  onClick={handleMarkChapterComplete}
                  disabled={markingComplete || !allLessonsInChapterComplete}
                  title={!allLessonsInChapterComplete ? "ต้องเรียนให้ครบทุก Lesson ในบทนี้ก่อน" : undefined}
                  className="rounded-lg px-3 py-1.5 bg-teal text-white text-[12px] font-bold disabled:opacity-50"
                >
                  {markingComplete ? "กำลังบันทึก..." : "ทำเครื่องหมายว่าเรียนจบบทนี้"}
                </button>
              )}
            </div>
            {/* Lesson-level heading — the block above is the CHAPTER title and
                never changes as you click between Lessons within it, which on
                its own reads as "clicking a Lesson did nothing" even though
                chapterFiles below IS correctly re-filtered per selectedLessonId.
                This makes the actual selection visible. Meta badges (position/
                duration) are new, purely derived from data already on screen
                (lessonsInChapter/selectedLesson.durationMinutes) — no new fetch. */}
            {selectedLesson && (
              <div className="flex items-center gap-2 mb-2 flex-wrap">
                <span className="text-[13.5px] font-bold text-ink">{selectedLesson.title}</span>
                {currentLessonIndex >= 0 && (
                  <span className="flex items-center gap-1 text-[10.5px] font-semibold text-muted bg-gray-100 rounded-full px-2 py-0.5">
                    <TrendingUp size={11} /> บทเรียนที่ {currentLessonIndex + 1} จาก {lessonsInChapter.length}
                  </span>
                )}
                {selectedLesson.durationMinutes ? (
                  <span className="flex items-center gap-1 text-[10.5px] font-semibold text-muted bg-gray-100 rounded-full px-2 py-0.5">
                    <Clock size={11} /> {selectedLesson.durationMinutes} นาที
                  </span>
                ) : null}
                {completedLessonIds.includes(selectedLesson.lessonId) && (
                  <span className="flex items-center gap-1 text-[10.5px] font-semibold text-teal bg-tealbg rounded-full px-2 py-0.5">
                    <CheckCircle2 size={11} /> เรียนจบแล้ว
                  </span>
                )}
              </div>
            )}
            {chapterCompleteError && <div className="text-[11.5px] text-red mb-2">{chapterCompleteError}</div>}

            {/* Per-Lesson completion action — driven by that Lesson's own
                completionRule (Workflow 11), not just the Chapter button above. */}
            {selectedLesson &&
              !completedLessonIds.includes(selectedLesson.lessonId) &&
              !(
                selectedLesson.completionRule === "manual" &&
                !manualCompletionReady &&
                manualDocsSatisfied &&
                !canSkipLessons
              ) && (
              <div className="rounded-xl border border-dashed border-gray-300 px-3 py-2.5 mb-3 flex items-center justify-between gap-3">
                {/* Quiz-type lesson (hosts the course exam): never self-attested —
                    it is completed automatically only when the exam is passed
                    (see submitQuiz -> completeLessonInPlace). If the
                    learner has not passed yet, offer no "mark complete" button;
                    the start/retake buttons live in the exam panel below. */}
                {selectedLesson.type === "Quiz" && (
                  <span className="text-[11.5px] text-muted">
                    Lesson นี้จะถือว่าเรียนจบอัตโนมัติเมื่อสอบผ่านตามเกณฑ์ หากยังไม่ผ่านให้กด "เริ่มทำแบบทดสอบ" หรือ "ทำแบบทดสอบอีกครั้ง" ด้านล่าง
                  </span>
                )}
                {selectedLesson.type !== "Quiz" && selectedLesson.completionRule === "manual" && manualCompletionReady && (
                  <>
                    <span className="text-[11.5px] text-muted">Lesson นี้ต้องกดยืนยันด้วยตัวเองว่าเรียนจบแล้ว</span>
                    <button
                      onClick={handleMarkLessonComplete}
                      disabled={markingLessonComplete}
                      className="rounded-lg px-3 py-1.5 bg-primary text-primary-fg text-[11.5px] font-bold disabled:opacity-50 shrink-0"
                    >
                      {markingLessonComplete ? "กำลังบันทึก..." : "ทำเครื่องหมายว่าเรียนจบ Lesson นี้"}
                    </button>
                  </>
                )}
                {selectedLesson.completionRule === "manual" && !manualCompletionReady && (
                  // Real gap fixed 2026-08-18: this button used to be
                  // unconditionally clickable the instant a Lesson opened,
                  // whether or not its video/document had ever been touched.
                  // Video requirement is stated once, in the banner above the player.
                  <span className="text-[11.5px] text-muted">
                    {!manualDocsSatisfied ? "ต้องเปิดอ่านเอกสารประกอบให้ครบเวลาก่อน ปุ่มยืนยันว่าเรียนจบจะปรากฏขึ้นเอง" : ""}
                  </span>
                )}
                {selectedLesson.completionRule === "submit_required" && (
                  <>
                    <span className="text-[11.5px] text-muted">Lesson นี้ต้องส่งงาน/แลปก่อนจึงจะถือว่าเรียนจบ</span>
                    <button
                      onClick={handleMarkLessonComplete}
                      disabled={markingLessonComplete}
                      className="rounded-lg px-3 py-1.5 bg-primary text-primary-fg text-[11.5px] font-bold disabled:opacity-50 shrink-0"
                    >
                      {markingLessonComplete ? "กำลังบันทึก..." : "ยืนยันว่าส่งงานแล้ว"}
                    </button>
                  </>
                )}
                {selectedLesson.completionRule === "watch_percent" && (
                  <span className="text-[11.5px] text-muted">ระบบจะทำเครื่องหมายว่าเรียนจบให้อัตโนมัติ</span>
                )}
                {selectedLesson.completionRule === "quiz_score" && (
                  <span className="text-[11.5px] text-muted">
                    Lesson นี้จะถือว่าเรียนจบอัตโนมัติเมื่อทำแบบทดสอบท้ายรายวิชาผ่านตามเกณฑ์ที่กำหนด
                  </span>
                )}
                {/* Onsite Training Sessions (ONSITE_TRAINING_SESSION_DESIGN.md
                    §5.4) — no self-attest button here at all, unlike manual/
                    submit_required above: completion is entirely in the
                    admin's hands (mark attended after the real session date),
                    not something the learner can click their way past. */}
                {selectedLesson.completionRule === "session_attendance" && (
                  <span className="text-[11.5px] text-muted">
                    Lesson นี้ต้องเข้าร่วมรอบอบรมจริงและถูก Admin เช็คชื่อว่าเข้าร่วมแล้ว ระบบจะทำเครื่องหมายว่าเรียนจบให้อัตโนมัติหลังเช็คชื่อ
                  </span>
                )}
                {/* Round 2: only shown to learners the server recognises as having
                    passed/been certified in this course before. */}
                {canSkipLessons && selectedLesson.type !== "Quiz" && (
                  <button
                    onClick={handleMarkPreviouslyCompleted}
                    disabled={markingLessonComplete}
                    title="คุณเคยเรียนรายวิชานี้จบและสอบผ่านมาแล้ว จึงข้ามบทเรียนนี้ได้โดยไม่ต้องดูซ้ำ"
                    className="rounded-lg px-3 py-1.5 border border-teal text-teal text-[11.5px] font-bold disabled:opacity-50 shrink-0 ml-auto"
                  >
                    {markingLessonComplete ? "กำลังบันทึก..." : "ทำเครื่องหมายว่าเรียนแล้ว"}
                  </button>
                )}
              </div>
            )}
            {lessonActionError && (
              <div role="alert" className="text-[11.5px] text-red mb-2">
                {lessonActionError}
              </div>
            )}
          </div>
        )}

        {/* completionRule "watch_percent" — real bug report: learners had no
            idea WHY the end-of-chapter exam never showed up, because the only
            explanation of the rule lived in the small muted line inside the
            dashed box above (easy to miss, and never mentioned the exam
            consequence at all). This is a separate, louder, amber "pay
            attention" banner (same bg-amberbg/text-amber pattern used for
            other must-notice callouts, e.g. PublishCourseStep.tsx) placed
            directly above the video player itself so it's impossible to miss
            while actually watching. Hidden once this Lesson is already
            complete (nothing left to warn about) — same gating as the box
            above. Deliberately keyed off completionRule, not the course/lesson
            title, so this covers every course that uses watch_percent, not
            just NDPP100. */}
        {/* The one and only statement of the video requirement. Shown for every
            lesson that has a video the learner has not finished yet (was: only
            watch_percent lessons, plus several longer duplicate hints). */}
        {selectedLesson && primaryVideo && !currentLessonVideoDone && (
          <div className="rounded-xl bg-amberbg px-3.5 py-2.5 mb-3 flex items-start gap-2.5">
            <AlertTriangle size={16} className="text-muted shrink-0 mt-0.5" />
            <span className="text-[12px] text-ink leading-relaxed">{VIDEO_REQUIREMENT_TEXT}</span>
          </div>
        )}

        {/* Onsite Training Sessions (ONSITE_TRAINING_SESSION_DESIGN.md §7.2)
            — takes priority over the normal video/placeholder area below:
            a Workshop lesson gated on real session attendance has nothing
            to "watch", it has rounds to book. */}
        {selectedLesson && selectedLesson.type === "Workshop" && selectedLesson.completionRule === "session_attendance" ? (
          <TrainingSessionPicker lessonId={selectedLesson.lessonId} />
        ) : primaryVideo && videoUrl ? (
          <div className="rounded-2xl overflow-hidden mb-4 shadow-sm" style={{ background: "#0B1220" }}>
            <video
              ref={videoElRef}
              controls
              src={videoUrl}
              onTimeUpdate={(e) => {
                // Tracker update MUST run first: the completion check reads
                // maxReachedTimeRef, and the final timeupdate of a first-time
                // viewer (currentTime === duration) was otherwise compared
                // against the previous tick's stale maximum, so the first full
                // watch never reached 100% and a second pass was needed.
                handleVideoProgressTick(e);
                handleVideoTimeUpdate(e);
              }}
              onLoadedMetadata={handleVideoLoadedMetadata}
              onSeeking={clampVideoSeek}
              onSeeked={clampVideoSeek}
              onPause={handleVideoPauseOrEnd}
              onEnded={handleVideoPauseOrEnd}
              onError={handleVideoError}
              style={{ width: "100%", height: 320, background: "#000" }}
            />
            {/* Light custom toolbar — skip ±10s / playback speed. Acts only on
                the <video> element directly (currentTime/playbackRate); the
                real watch-percent tracking above (onTimeUpdate handlers) reads
                the same element so nothing here bypasses it. */}
            <div className="px-4 py-2 flex items-center gap-3 border-t border-white/10 flex-wrap">
              <div className="flex items-center gap-1">
                <button
                  onClick={() => seekBy(-10)}
                  title="ถอยหลัง 10 วินาที"
                  className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-white/80 hover:bg-white/10"
                >
                  <SkipBack size={13} /> 10 วิ
                </button>
                <button
                  onClick={() => seekBy(10)}
                  title="ข้ามไปข้างหน้า 10 วินาที"
                  className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-white/80 hover:bg-white/10"
                >
                  10 วิ <SkipForward size={13} />
                </button>
              </div>
              <div className="flex items-center gap-1 border-l border-white/10 pl-3">
                {[0.75, 1, 1.25, 1.5, 2].map((rate) => (
                  <button
                    key={rate}
                    onClick={() => changeSpeed(rate)}
                    className={`rounded-lg px-2 py-1 text-[11px] font-semibold ${
                      playbackRate === rate ? "bg-teal text-white" : "text-white/70 hover:bg-white/10"
                    }`}
                  >
                    {rate}x
                  </button>
                ))}
              </div>
            </div>
            <div className="px-4 py-2.5 border-t border-white/10">
              <div className="flex items-center justify-between gap-3 mb-1.5">
                <span className="text-[12px] text-white/90 font-semibold truncate">{primaryVideo.title}</span>
                {watchProgress && (
                  <span
                    title="ความคืบหน้ารายวิชานับเมื่อดูจบบทเรียน ไม่นับตามเปอร์เซ็นต์ที่ดูระหว่างทาง"
                    className={`flex items-center gap-1 text-[11px] font-semibold shrink-0 ${
                      watchProgress.status === "completed" ? "text-teal" : "text-white/60"
                    }`}
                  >
                    {watchProgress.status === "completed" ? (
                      <>
                        <CheckCircle2 size={12} /> ดูจบแล้ว
                      </>
                    ) : (
                      `ดูแล้ว ${Math.round(watchProgress.watchPercent)}%`
                    )}
                  </span>
                )}
              </div>
              {/* Slim progress bar — same watchProgress.watchPercent the plain-text
                  version above used to show alone, just with a visual bar added. */}
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-ink transition-all duration-300"
                  style={{ width: `${Math.max(0, Math.min(100, watchProgress?.watchPercent ?? 0))}%` }}
                />
              </div>
            </div>
          </div>
        ) : primaryVideo && videoUrlLoading ? (
          // A real video exists (primaryVideo is set) but its presigned URL
          // hasn't come back yet — this used to render the exact same
          // "ยังไม่มีวิดีโอ..." box below as genuinely having no video at all,
          // which is what made the real bug report ("วิดีโอบทเรียนแรกไม่ขึ้น
          // เลยแม้ hard refresh") indistinguishable from an actual missing
          // file. This spinner is the honest "still loading" state.
          <div className="rounded-2xl flex flex-col items-center justify-center gap-2 mb-4" style={{ background: "#0B1220", height: 320 }}>
            <RefreshCw size={22} className="text-white/70 animate-spin" />
            <span className="text-[11.5px] text-white/60">กำลังโหลดวิดีโอ...</span>
          </div>
        ) : primaryVideo && videoUrlError ? (
          // The presigned-URL fetch actually failed (e.g. the region/
          // getBucketRegionAsync regression fixed in minio.client.ts earlier
          // today) — previously silent (no .catch() at all), leaving
          // videoUrl null forever with no way for the learner to tell
          // "broken" from "no video was ever here". Now visible, with a
          // scoped retry that doesn't require a full page reload.
          <div className="rounded-2xl flex flex-col items-center justify-center gap-2 mb-4 px-6 text-center" style={{ background: "#0B1220", height: 320 }}>
            <AlertTriangle size={22} className="text-muted" />
            <span className="text-[12px] text-white/80 font-semibold">โหลดวิดีโอไม่สำเร็จ</span>
            <span className="text-[11px] text-white/50">{videoUrlError}</span>
            <button
              onClick={() => setVideoRetryToken((n) => n + 1)}
              className="mt-1 flex items-center gap-1.5 rounded-lg px-3 py-1.5 bg-white/10 text-white text-[11.5px] font-semibold hover:bg-white/20"
            >
              <RefreshCw size={13} /> ลองใหม่
            </button>
          </div>
        ) : !primaryVideo && contentFilesError && selectedLesson && selectedLesson.type !== "Workshop" && selectedLesson.type !== "Quiz" ? (
          // One level up from the videoUrlError case above: the
          // content-files-by-course call itself failed, so primaryVideo never
          // got set at all — without this branch that's indistinguishable
          // from "this lesson genuinely has no video" (the placeholder right
          // below), which is exactly the "วิดีโอไม่ขึ้น" report this account hit.
          <div className="rounded-2xl flex flex-col items-center justify-center gap-2 mb-4 px-6 text-center" style={{ background: "#0B1220", height: 320 }}>
            <AlertTriangle size={22} className="text-muted" />
            <span className="text-[12px] text-white/80 font-semibold">โหลดข้อมูลบทเรียนไม่สำเร็จ</span>
            <span className="text-[11px] text-white/50">{contentFilesError}</span>
            <button
              onClick={() => setContentReloadToken((n) => n + 1)}
              className="mt-1 flex items-center gap-1.5 rounded-lg px-3 py-1.5 bg-white/10 text-white text-[11.5px] font-semibold hover:bg-white/20"
            >
              <RefreshCw size={13} /> ลองใหม่
            </button>
          </div>
        ) : selectedLesson && selectedLesson.type !== "Workshop" && selectedLesson.type !== "Quiz" ? (
          // Workshop/Quiz lessons are never expected to have a lecture video
          // (Workshop is a written exercise, Quiz is a checkpoint that pulls
          // from the question bank) — showing "ยังไม่มีวิดีโอ..." there reads
          // as a missing-content bug rather than the intentional absence it
          // is, so this placeholder only renders for lesson types that
          // genuinely might get a video later.
          <div className="rounded-2xl flex flex-col items-center justify-center gap-2 mb-4" style={{ background: "#0B1220", height: 320 }}>
            <div className="rounded-full flex items-center justify-center bg-white/10" style={{ width: 56, height: 56 }}>
              <Play size={22} color="#fff" fill="#fff" />
            </div>
            <span className="text-[11.5px] text-white/60">ยังไม่มีวิดีโอบทเรียนอัปโหลดสำหรับบทนี้</span>
          </div>
        ) : null}

        {/* Tab bar — replaces the previously always-visible, always-empty-
            looking-if-no-docs "เอกสารประกอบการเรียน" card with three panels:
            overview (objective/description, drawn from real Chapter.objective
            / ContentFile.description — nothing invented if neither is set),
            the original document list (moved here verbatim, same acknowledge
            flow), and a localStorage-only personal notes pad. */}
        {selectedLesson && (
          <div className="rounded-2xl border border-gray-200 mb-4 overflow-hidden">
            <div className="flex border-b border-gray-100">
              {(
                quizOnlyCourse
                  ? ([{ key: "overview", label: "ภาพรวมแบบทดสอบ", icon: ClipboardCheck }] as const)
                  : ([
                      { key: "overview", label: "ภาพรวม", icon: BookOpen },
                      { key: "docs", label: `เอกสารประกอบ${otherFiles.length > 0 ? ` (${otherFiles.length})` : ""}`, icon: FileText },
                      { key: "notes", label: "โน้ตของฉัน", icon: NotebookPen },
                    ] as const)
              ).map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`flex items-center gap-1.5 px-4 py-2.5 text-[12.5px] font-semibold border-b-2 -mb-px ${
                    activeTab === tab.key
                      ? "border-teal text-teal"
                      : "border-transparent text-muted hover:text-ink"
                  }`}
                >
                  <tab.icon size={14} /> {tab.label}
                </button>
              ))}
            </div>

            <div className="p-5">
              {activeTab === "overview" && (
                <div className="flex flex-col gap-4">
                  {pdpaExam && (
                    <div className="rounded-xl bg-tealbg px-4 py-3" data-testid="pdpa-exam-overview">
                      <div className="text-[14px] font-bold text-ink">{PDPA_EXAM_OVERVIEW.title}</div>
                      <div className="text-[12.5px] text-muted mb-2">{PDPA_EXAM_OVERVIEW.subtitle}</div>
                      <dl className="grid grid-cols-[170px_1fr] gap-x-3 gap-y-1.5 text-[12.5px] text-ink">
                        {PDPA_EXAM_OVERVIEW.rows.map((r) => (
                          <div key={r.label} className="contents">
                            <dt className="font-bold text-teal">{r.label}</dt>
                            <dd>{r.value}</dd>
                          </div>
                        ))}
                      </dl>
                      <ul className="mt-2 flex flex-col gap-1">
                        {PDPA_EXAM_OVERVIEW.notes.map((n) => (
                          <li key={n} className="text-[12.5px] font-semibold text-red">{n}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {quizOnlyCourse && !pdpaExam && quiz && (
                    <div className="rounded-xl bg-tealbg px-4 py-3" data-testid="quiz-only-exam-overview">
                      <div className="text-[14px] font-bold text-ink">{quiz.title ?? course?.title ?? "แบบทดสอบ"}</div>
                      <div className="text-[12.5px] text-muted mb-2">พร้อมเริ่มทำแบบทดสอบได้ทันที โดยไม่มีบทเรียนก่อนสอบ</div>
                      <dl className="grid grid-cols-[170px_1fr] gap-x-3 gap-y-1.5 text-[12.5px] text-ink">
                        <div className="contents"><dt className="font-bold text-teal">จำนวนข้อ</dt><dd>{quiz.questions.length} ข้อ</dd></div>
                        <div className="contents"><dt className="font-bold text-teal">เวลาทำแบบทดสอบ</dt><dd>{quiz.timeLimitMinutes ? `${quiz.timeLimitMinutes} นาที` : "ไม่จำกัดเวลา"}</dd></div>
                        <div className="contents"><dt className="font-bold text-teal">เกณฑ์ผ่าน</dt><dd>{quiz.passScore}%</dd></div>
                        <div className="contents"><dt className="font-bold text-teal">จำนวนครั้ง</dt><dd>{quiz.maxAttempts ? `${quiz.maxAttempts} ครั้ง` : "ทำซ้ำได้"}</dd></div>
                      </dl>
                    </div>
                  )}
                  {selectedChapterObj?.objective && (
                    <div className="rounded-xl bg-tealbg px-4 py-3">
                      <div className="flex items-center gap-1.5 text-[12px] font-bold text-teal mb-1.5">
                        <Target size={14} /> วัตถุประสงค์ของบทนี้
                      </div>
                      <p className="text-[12.5px] text-ink leading-relaxed">{selectedChapterObj.objective}</p>
                    </div>
                  )}
                  {primaryVideo?.description && (
                    <div>
                      <div className="flex items-center gap-1.5 text-[12px] font-bold text-ink mb-2">
                        <Sparkles size={14} className="text-muted" /> สิ่งสำคัญในบทนี้
                      </div>
                      <ul className="flex flex-col gap-1.5">
                        {primaryVideo.description
                          .split("\n")
                          .map((line) => line.trim())
                          .filter(Boolean)
                          .map((line, i) => (
                            <li key={i} className="flex items-start gap-2 text-[12.5px] text-ink">
                              <CheckCircle2 size={13} className="text-teal shrink-0 mt-0.5" />
                              <span>{line}</span>
                            </li>
                          ))}
                      </ul>
                    </div>
                  )}
                  {!quizOnlyCourse && !pdpaExam && !selectedChapterObj?.objective && !primaryVideo?.description && (
                    <p className="text-[12.5px] text-muted">ยังไม่มีคำอธิบายเพิ่มเติมสำหรับบทเรียนนี้</p>
                  )}
                </div>
              )}

              {activeTab === "docs" && (
                <div className="flex flex-col gap-2">
                  {otherFiles.length === 0 ? (
                    <p className="text-[12.5px] text-muted">ยังไม่มีเอกสารประกอบสำหรับบทเรียนนี้</p>
                  ) : (
                    otherFiles.map((f) => {
                      const needsAck = f.requireReadAcknowledgment;
                      const acked = acknowledgedFileIds.has(f.contentFileId);
                      return (
                        <div key={f.contentFileId} className="rounded-lg border border-gray-100 px-3 py-2">
                          <button
                            onClick={() => openContentFile(f)}
                            disabled={openingFileId === f.contentFileId}
                            className="flex items-center justify-between w-full text-left disabled:opacity-50"
                          >
                            <span className="flex flex-col min-w-0">
                              <span className="flex items-center gap-2 text-[12.5px] text-ink">
                                <FileText size={14} className="text-teal shrink-0" /> {f.title}
                              </span>
                              {f.description && (
                                <span className="text-[11px] text-muted mt-0.5 ml-[22px] truncate">{f.description}</span>
                              )}
                            </span>
                            <Download size={14} className="text-muted shrink-0" />
                          </button>
                          {needsAck && (
                            <div className="mt-2 pt-2 border-t border-gray-50 flex items-center justify-between">
                              <span className="text-[11px] text-muted">ต้องยืนยันว่าอ่านเอกสารนี้แล้ว</span>
                              {acked ? (
                                <span className="flex items-center gap-1 text-[11px] font-semibold text-teal">
                                  <CheckCircle2 size={12} /> ยืนยันแล้ว
                                </span>
                              ) : (
                                <button
                                  onClick={() => handleAcknowledge(f.contentFileId)}
                                  disabled={acknowledging === f.contentFileId}
                                  className="rounded-lg px-2.5 py-1 bg-primary text-primary-fg text-[11px] font-semibold disabled:opacity-50"
                                >
                                  {acknowledging === f.contentFileId ? "กำลังบันทึก..." : "ยืนยันว่าอ่านแล้ว"}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                  {fileError && <div className="text-[11.5px] text-red mt-2">เปิดไฟล์ไม่สำเร็จ: {fileError}</div>}
                </div>
              )}

              {activeTab === "notes" && (
                <div className="flex flex-col gap-2">
                  <textarea
                    value={noteText}
                    onChange={(e) => handleNoteChange(e.target.value)}
                    placeholder="จดบันทึกส่วนตัวระหว่างเรียนบทนี้..."
                    rows={6}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-[12.5px] text-ink resize-y focus:outline-none focus:ring-2 focus:ring-teal/30 focus:border-teal"
                  />
                  <span className="text-[10.5px] text-muted">
                    โน้ตนี้บันทึกไว้เฉพาะในเบราว์เซอร์นี้เท่านั้น (ไม่ซิงก์ข้ามอุปกรณ์)
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Knowledge Check — สั้นๆ ระหว่างเนื้อหา (ไม่ใช่ท้ายบท/ท้ายรายวิชาแบบ
            Quiz/Exam ด้านล่าง) แสดงต่อจากเนื้อหาหลักของ Lesson ที่กำลังดูอยู่
            เสมอเมื่อมีข้อมูลจริง (ไม่ผูกกับ allChaptersComplete/completion
            เหมือนแบบทดสอบท้ายรายวิชา) — self-check ไม่มีคะแนน ไม่บังคับ */}
        {!quizOnlyCourse && selectedLessonId && <KnowledgeCheckPanel lessonId={selectedLessonId} />}

        {/* บทเรียนก่อนหน้า / ถัดไป — ใช้กติกาล็อกเดียวกับ sidebar ทุกประการ
            (isLessonLocked/isChapterLocked) ปุ่มจะไม่มีทางพาไปยังเนื้อหาที่
            sidebar เองยังล็อกอยู่ */}
        {!quizOnlyCourse && selectedLesson && (
          <div className="rounded-2xl border border-gray-200 px-4 py-3 mb-4 flex flex-wrap items-center justify-between gap-3">
            <button
              onClick={() => prevLessonInChapter && setSelectedLessonId(prevLessonInChapter.lessonId)}
              disabled={!prevLessonInChapter}
              className="flex items-center gap-1.5 rounded-lg px-3 py-2 min-h-[44px] text-[14px] font-semibold text-ink disabled:opacity-30 disabled:cursor-not-allowed hover:bg-gray-50"
            >
              <ChevronLeft size={15} /> บทเรียนก่อนหน้า
            </button>

            {nextLessonInChapter ? (
              <button
                onClick={() => !nextLessonLocked && setSelectedLessonId(nextLessonInChapter.lessonId)}
                disabled={nextLessonLocked}
                title={nextLessonLocked ? "ต้องเรียน Lesson นี้ให้จบก่อน" : undefined}
                className={`flex items-center gap-1.5 rounded-lg px-4 py-2 min-h-[44px] text-[14px] font-bold disabled:opacity-40 disabled:cursor-not-allowed ${
                  completedLessonIds.includes(selectedLesson.lessonId)
                    ? "bg-teal text-white"
                    : "bg-gray-100 text-ink hover:bg-gray-200"
                }`}
              >
                บทเรียนถัดไป <ArrowRight size={14} />
              </button>
            ) : nextChapter ? (
              <button
                onClick={() => {
                  if (nextChapterLocked) return;
                  // Marks the chapter complete first (server re-checks every lesson),
                  // which also moves the learner into the next chapter.
                  if (nextChapterNeedsMarking) handleMarkChapterComplete();
                  else setSelectedChapterId(nextChapter.chapterId);
                }}
                disabled={nextChapterLocked || markingComplete}
                title={nextChapterLocked ? "ต้องเรียนทุกบทเรียนในบทนี้ให้จบก่อน" : undefined}
                className={`flex items-center gap-1.5 rounded-lg px-4 py-2 min-h-[44px] text-[14px] font-bold disabled:opacity-40 disabled:cursor-not-allowed ${
                  !nextChapterLocked
                    ? "bg-teal text-white"
                    : "bg-gray-100 text-ink hover:bg-gray-200"
                }`}
              >
                ไปบทถัดไป: {nextChapter.title} <ArrowRight size={14} />
              </button>
            ) : isLastLessonOfChapter ? (
              <span className="flex items-center gap-1.5 text-[14px] font-semibold text-muted">
                <CheckCircle2 size={14} className="text-teal" /> นี่คือบทเรียนสุดท้ายของรายวิชานี้
              </span>
            ) : null}

            {/* Visible reason for a locked "next" button — the title= tooltip
                above never shows on touch devices. */}
            {/* Video requirement is shown once, above the player — only non-video reasons here. */}
            {currentLessonVideoDone && (nextLessonInChapter ? nextLessonLocked : nextChapter ? nextChapterLocked : false) && (
              <p role="status" className="w-full text-[14px] text-muted">
                🔒{" "}
                {nextLessonInChapter
                  ? "ต้องเรียนบทเรียนนี้ให้จบก่อน จึงไปบทถัดไปได้"
                  : "ต้องเรียนทุกบทเรียนในบทนี้ให้จบก่อน จึงไปบทถัดไปได้"}
              </p>
            )}
          </div>
        )}

        {/* แบบทดสอบท้ายรายวิชา — แสดงเฉพาะหลังเรียนครบทุก Lesson ในคอร์สแล้ว
            (quizPrerequisitesComplete: ทุก Lesson ที่ไม่ใช่ Quiz เรียนครบแล้ว)
            เมื่อ Lesson ข้างในครบทุกอันแล้วเท่านั้น — ดู allLessonsInChapterComplete
            ด้านบน) ตรงตามที่ขอ: "เรียนจบบทสุดท้ายแล้วให้แสดงหน้าแบบทดสอบ" — และ
            เฉพาะบน Lesson ที่ type เป็น "Quiz" เท่านั้น (เช่น 01-16 Quiz) ไม่ใช่
            ทุก Lesson ในคอร์ส: quizPrerequisitesComplete ค้างเป็น true ตลอดไม่ว่ากำลัง
            ดู Lesson ไหนอยู่ ถ้าไม่เช็ค selectedLesson.type ด้วย บล็อกนี้จะโผล่ซ้ำ
            บนทุกบทหลังเรียนจบ ไม่ใช่แค่บทแบบทดสอบบทเดียว */}
        {quizPrerequisitesComplete && quiz && selectedLessonId === examHostLessonId && (
          <div className="rounded-2xl border border-gray-200 p-5 mt-4">
            <div className="flex items-center gap-2 mb-1">
              <ClipboardCheck size={16} className="text-teal" />
              <span className="text-[13.5px] font-bold text-ink">แบบทดสอบท้ายรายวิชา</span>
            </div>
            <p className="text-[12px] text-muted mb-3">
              {quizOnlyCourse ? "พร้อมทำแบบทดสอบได้ทันที" : "เรียนครบทุกบทเรียนแล้ว — ทำแบบทดสอบเพื่อผ่านรายวิชานี้"} (เกณฑ์ผ่าน {quiz.passScore}%)
              {pdpaExam ? (
                <> · {PDPA_EXAM_ONE_TIME_NOTICE}</>
              ) : (
                quiz.maxAttempts && (
                  <> · ทำได้ {quiz.maxAttempts} ครั้ง (ใช้ไปแล้ว {quiz.attemptsUsed ?? 0} ครั้ง)</>
                )
              )}
            </p>
            {result ? (
              <div
                className="rounded-xl p-4 flex items-center justify-between gap-3 flex-wrap"
                style={{ background: result.passed ? "rgb(var(--c-okbg))" : "rgb(var(--c-redbg))" }}
              >
                <span className="text-[13px] font-semibold" style={{ color: result.passed ? "rgb(var(--c-ok))" : "rgb(var(--c-red))" }}>
                  {result.passed ? "ผ่านแบบทดสอบแล้ว" : "ยังไม่ผ่านเกณฑ์"} — คะแนน {result.score}%
                </span>
                <div className="flex items-center gap-2">
                  {result.passed && result.certificateId && (
                    <button
                      onClick={() => openCertificate(result.certificateId!)}
                      disabled={openingCert}
                      className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 bg-teal text-white text-[12px] font-semibold disabled:opacity-50"
                    >
                      <Award size={13} /> {openingCert ? "กำลังเปิด..." : "ดูใบประกาศนียบัตร"}
                    </button>
                  )}
                  {!pdpaExam && !result.passed && (!quiz.maxAttempts || (quiz.attemptsUsed ?? 0) < quiz.maxAttempts) && (
                    <button
                      onClick={handleOpenQuiz}
                      className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 bg-primary text-primary-fg text-[12px] font-semibold"
                    >
                      <RotateCcw size={13} /> ทำแบบทดสอบอีกครั้ง
                    </button>
                  )}
                  <button onClick={() => setQuizModalOpen(true)} className="text-[12px] font-semibold text-teal underline">
                    ดูรายละเอียด
                  </button>
                </div>
              </div>
            ) : isOneTimeExamUsed(course, quiz.attemptsUsed) ? (
              <div className="rounded-xl p-3 bg-redbg text-red text-[12.5px]">{PDPA_EXAM_ALREADY_TAKEN_NOTICE}</div>
            ) : quiz.maxAttempts && (quiz.attemptsUsed ?? 0) >= quiz.maxAttempts ? (
              <div className="rounded-xl p-3 bg-redbg text-red text-[12.5px]">ใช้สิทธิ์ทำแบบทดสอบครบแล้ว — กรุณาติดต่อหัวหน้างานหรือแอดมิน</div>
            ) : (
              <button onClick={handleOpenQuiz} className="rounded-lg px-4 py-2.5 bg-teal text-white text-[13px] font-bold">
                เริ่มทำแบบทดสอบ
              </button>
            )}
            {certError && <div className="text-[11.5px] text-red mt-2">เปิดใบประกาศนียบัตรไม่สำเร็จ: {certError}</div>}
          </div>
        )}

        {/* Real bug report: when !quizPrerequisitesComplete this whole exam panel
            used to just not render — nothing in its place, no explanation.
            A learner landing on the Quiz Lesson saw an empty gap where the
            exam "should" be with zero indication of what they still needed
            to do. This replaces that silence with the actual list of what's
            blocking the gate (same quizPrerequisitesComplete gate as above/as the
            server's isLessonGateOpen in quiz.service.ts), reusing
            incompleteChapterLessons computed near quizPrerequisitesComplete —
            no new fetch, just state already loaded for the sidebar. */}
        {quiz && selectedLessonId === examHostLessonId && !quizPrerequisitesComplete && (
          <div className="rounded-2xl border border-dashed border-gray-300 p-5 mt-4 bg-gray-50">
            <div className="flex items-center gap-2 mb-1">
              <Lock size={16} className="text-muted" />
              <span className="text-[13.5px] font-bold text-ink">แบบทดสอบท้ายรายวิชายังไม่ปรากฏ</span>
            </div>
            <p className="text-[12px] text-muted mb-3">
              ต้องเรียนให้ครบทุกบทเรียนก่อน แบบทดสอบท้ายรายวิชาจึงจะปรากฏ — ขณะนี้ยังเหลือดังนี้
            </p>
            <div className="flex flex-col gap-2.5">
              {incompleteChapterLessons.map(({ chapter, lessons }) => (
                <div key={chapter.chapterId} className="text-[12px]">
                  <span className="font-semibold text-ink">{chapter.title}</span>
                  {lessons.length > 0 && (
                    <ul className="mt-1 ml-4 flex flex-col gap-1 list-disc text-muted">
                      {lessons.map((l) => (
                        <li key={l.lessonId}>
                          {l.title}
                          {l.completionRule === "submit_required" && <span> — ต้องส่งงาน/แลป</span>}
                          {l.completionRule === "session_attendance" && <span> — ต้องเข้าร่วมรอบอบรมและถูกเช็คชื่อ</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Course-content sidebar — moved to the right of the video/content
          column (was on the left) to match the reference layout. Same
          accordion content/behavior as before (see the "Section header"
          comment inside), just relocated: border-r -> border-l since it's
          now the trailing column. */}
      {!quizOnlyCourse && chapters.length > 0 && (
        <div className="w-80 border-l border-gray-200 bg-white overflow-y-auto shrink-0">
          {/* "กำหนดวันครบกำหนดของใบรับรอง" widget — only renders once we have
              a real enrollment row to store the date on (self-service, see
              EnrollmentsService.updateExamTargetDate). course?.title/code is
              real data from this course (NDPP100's actual title from
              Moodle), never a placeholder cert name. */}
          {enrollment && (
            <div className="m-3 rounded-xl border border-gray-200 bg-tealbg p-3.5">
              <div className="flex items-center gap-2 mb-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal text-white">
                  <Award size={14} />
                </span>
                <span className="text-[11.5px] font-bold text-ink truncate">
                  {course?.code ? `${course.code} · ` : ""}
                  {course?.title ?? "รายวิชานี้"}
                </span>
              </div>
              <div className="text-[12.5px] font-bold text-ink mb-0.5">กำหนดวันครบกำหนดของใบรับรอง</div>
              <div className="text-[11px] text-muted mb-2.5">คุณจะพร้อมสำหรับการสอบเมื่อไหร่</div>
              <div className="relative">
                <ThaiDateInput
                  value={enrollment.examTargetDate ?? ""}
                  onChange={(e) => handleExamTargetDateChange(e.target.value)}
                  disabled={examDateSaving}
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 pr-9 text-[12.5px] text-ink focus:outline-none focus:ring-2 focus:ring-teal/30 focus:border-teal disabled:opacity-60"
                />
                <Calendar size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
              </div>
              {examDateSaving && <div className="text-[10.5px] text-muted mt-1.5">กำลังบันทึก...</div>}
              {examDateError && <div className="text-[10.5px] text-red mt-1.5">บันทึกไม่สำเร็จ: {examDateError}</div>}
            </div>
          )}

          <div className="px-4 py-3 text-[12.5px] font-bold text-ink border-b border-gray-100">
            บทเรียน ({chapters.length} บท)
          </div>
          <div className="flex flex-col">
            {chapters.map((ch, i) => {
              const locked = isChapterLocked(i);
              const completed = completedChapterIds.includes(ch.chapterId);
              // "Expanded" reuses selectedChapterId — clicking the header again
              // collapses it. Nesting the Lesson list (and the "กำลังเรียน"
              // status) inside this accordion, instead of a separate list in
              // the main pane, is what was asked for: everything about a
              // Chapter — including what's currently in progress inside it —
              // lives in one place you click to expand, not split across a
              // sidebar selector + a duplicate list + a big standalone heading.
              const expanded = ch.chapterId === selectedChapterId;
              const chapterLessons = allLessons
                .filter((l) => l.chapterId === ch.chapterId)
                .sort((a, b) => a.order - b.order);
              const totalMinutes = chapterLessons.reduce((sum, l) => sum + (l.durationMinutes ?? 0), 0);
              const durationLabel =
                totalMinutes > 0
                  ? totalMinutes >= 60
                    ? `${Math.floor(totalMinutes / 60)} ชม. ${totalMinutes % 60 > 0 ? `${totalMinutes % 60} นาที` : ""}`
                    : `${totalMinutes} นาที`
                  : null;
              return (
                <div key={ch.chapterId} className="border-b border-gray-100">
                  {/* Section header — Udemy-style: light gray bar, title left,
                      "N บทเรียน • Xชม. Yนาที" metadata right, chevron to expand. */}
                  <button
                    disabled={locked}
                    onClick={() => setSelectedChapterId(expanded ? null : ch.chapterId)}
                    className={`w-full text-left px-4 py-3 flex items-center justify-between gap-2 text-[12.5px] ${
                      locked ? "bg-gray-50 text-gray-400 cursor-not-allowed" : "bg-gray-50 text-ink hover:bg-gray-100"
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {locked ? (
                        <Lock size={13} className="shrink-0" />
                      ) : expanded ? (
                        <ChevronDown size={14} className="shrink-0" />
                      ) : (
                        <ChevronRight size={14} className="shrink-0" />
                      )}
                      <span className="font-bold truncate">{ch.title}</span>
                      {completed && <CheckCircle2 size={13} className="text-teal shrink-0" />}
                    </span>
                    <span className="text-[10.5px] text-muted shrink-0 whitespace-nowrap">
                      {chapterLessons.length} บทเรียน{durationLabel ? ` • ${durationLabel}` : ""}
                    </span>
                  </button>

                  {expanded && !locked && (
                    <div className="flex flex-col">
                      {!completed && (
                        <div className="text-[10.5px] font-bold text-amber px-4 py-1.5 bg-amberbg">กำลังเรียน</div>
                      )}
                      {chapterLessons.map((l, li) => {
                        const done = completedLessonIds.includes(l.lessonId);
                        const lessonSelected = l.lessonId === selectedLessonId;
                        const lessonLocked = isLessonLocked(li);
                        // Udemy-style per-item icon: what KIND of lecture this
                        // is (play for video, document for reading material,
                        // clipboard for a hands-on lab/workshop/assignment),
                        // not just a bare completion dot — colored teal once
                        // done, muted gray otherwise, same as Udemy dimming a
                        // finished item's icon rather than replacing it.
                        const TypeIcon = l.type === "Video" ? Play : l.type === "Lab" || l.type === "Workshop" || l.type === "Assignment" ? ClipboardCheck : FileText;
                        return (
                          <button
                            key={l.lessonId}
                            onClick={() => !lessonLocked && setSelectedLessonId(l.lessonId)}
                            disabled={lessonLocked}
                            title={lessonLocked ? "ต้องเรียน Lesson ก่อนหน้าให้จบก่อน" : undefined}
                            className={`text-left pl-4 pr-3 py-2.5 flex items-center gap-2.5 text-[12px] border-t border-gray-50 first:border-t-0 ${
                              lessonLocked
                                ? "text-gray-400 cursor-not-allowed"
                                : lessonSelected
                                ? "bg-tealbg text-teal font-semibold"
                                : "text-ink hover:bg-gray-50"
                            }`}
                          >
                            {lessonLocked ? (
                              <Lock size={13} className="text-gray-500 shrink-0" />
                            ) : (
                              <TypeIcon size={13} className={`shrink-0 ${done ? "text-teal" : "text-gray-400"}`} />
                            )}
                            <span className="truncate flex-1 min-w-0">{l.title}</span>
                            {done && <CheckCircle2 size={13} className="text-teal shrink-0" />}
                            {l.durationMinutes ? (
                              <span className="text-[10.5px] text-muted shrink-0 whitespace-nowrap">{l.durationMinutes} นาที</span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {docViewerFile && docViewerUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={closeDocViewer}
        >
          <div
            className="flex h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
              <span className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                <FileText size={14} className="text-teal" /> {docViewerFile.title}
              </span>
              <div className="flex items-center gap-3">
                <button onClick={closeDocViewer} className="text-muted hover:text-ink" aria-label="ปิดเอกสาร">
                  <X size={18} />
                </button>
              </div>
            </div>
            {docViewerBlob ? (
              <div ref={docxContainerRef} className="docx-preview-container flex-1 w-full overflow-auto p-6" />
            ) : docViewerMarkdownHtml !== null ? (
              <div
                className="markdown-preview flex-1 w-full overflow-auto p-6"
                dangerouslySetInnerHTML={{ __html: docViewerMarkdownHtml }}
              />
            ) : docViewerFile.mimeType === PDF_MIME ? (
              <iframe src={docViewerUrl} title={docViewerFile.title} className="flex-1 w-full" />
            ) : (
              <div className="flex flex-1 w-full flex-col items-center justify-center gap-3 p-8 text-center">
                <FileText size={32} className="text-muted" />
                <p className="text-[12.5px] text-muted">
                  ไฟล์ประเภทนี้ยังแสดงในหน้าเว็บโดยตรงไม่ได้ — กดดาวน์โหลดเพื่อเปิดดูแทน
                </p>
                <a
                  href={docViewerUrl}
                  download={docViewerFile.fileName}
                  className="flex items-center gap-1.5 rounded-lg px-4 py-2 bg-teal text-white text-[12.5px] font-semibold"
                >
                  <Download size={14} /> ดาวน์โหลด {docViewerFile.fileName}
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      {confirmDialog}

      {quizModalOpen && quiz && (
        // No backdrop onClick: a stray click outside the box used to abandon
        // the whole attempt. Closing now only happens via the X + confirm.
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <ExamProtection
            active={protectionActive}
            level={quiz.protectionLevel === "full" ? "full" : "light"}
            label={`${effectiveDisplayName || "ผู้สอบ"} · ${String(userId ?? "").slice(0, 8)}`}
            onEvent={(e) => {
              if (protectionEventsRef.current.length < 200) protectionEventsRef.current.push(e);
            }}
          />
          <div
            ref={quizModalRef}
            role="dialog"
            aria-modal="true"
            aria-label={quiz.title || "แบบทดสอบท้ายรายวิชา"}
            className={`relative flex h-[85vh] w-full max-w-2xl flex-col overflow-y-auto rounded-2xl bg-white${protectionActive ? " select-none" : ""}`}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-gray-100 bg-white px-5 py-3.5">
              <span className="flex items-center gap-2 text-[13.5px] font-bold text-ink">
                <ClipboardCheck size={16} className="text-teal" /> {quiz.title || "แบบทดสอบท้ายรายวิชา"}
              </span>
              <div className="flex items-center gap-3">
                {tabSwitchCount > 0 && !result && (
                  <span
                    className="text-[11px] font-semibold text-amber"
                    title="ระบบบันทึกไว้เพื่อให้หัวหน้างาน/แอดมินตรวจสอบภายหลัง ไม่มีผลต่อคะแนนโดยตรง"
                  >
                    ⚠ ออกจากหน้าจอ {tabSwitchCount} ครั้ง
                  </span>
                )}
                {secondsLeft !== null && !result && (
                  <span
                    role="timer"
                    aria-live={secondsLeft === 300 || secondsLeft <= 60 ? "assertive" : "off"}
                    className="text-[14px] font-semibold tabular-nums"
                    style={{ color: secondsLeft <= 60 ? "rgb(var(--c-red))" : "rgb(var(--c-ok))" }}
                  >
                    เหลือเวลา {String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:{String(secondsLeft % 60).padStart(2, "0")}
                  </span>
                )}
                <button onClick={requestCloseQuizModal} className="p-2 text-muted hover:text-ink" aria-label="ปิดแบบทดสอบ">
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="p-5">
              {result ? (
                <>
                  <div
                    className="rounded-xl p-4 mb-4"
                    style={{ background: result.passed ? "rgb(var(--c-okbg))" : "rgb(var(--c-redbg))" }}
                  >
                    <div className="text-[15px] font-bold" style={{ color: result.passed ? "rgb(var(--c-ok))" : "rgb(var(--c-red))" }}>
                      {result.passed ? "ยินดีด้วย ผ่านแบบทดสอบแล้ว 🎉" : "ยังไม่ผ่านเกณฑ์"}
                    </div>
                    <div className="text-[12.5px] mt-1" style={{ color: result.passed ? "rgb(var(--c-ok))" : "rgb(var(--c-red))" }}>
                      คะแนน {result.score}% (เกณฑ์ผ่าน {quiz.passScore}%)
                    </div>
                    {result.passed && result.certificatePending && (
                      <div className="text-[11.5px] mt-2 text-amber">
                        ยังไม่ได้รับใบประกาศนียบัตร — {(result.certificateBlockedReasons ?? []).join(", ") || "ยังขาดเงื่อนไขบางอย่าง"}
                      </div>
                    )}
                    {result.passed && result.certificateId && (
                      <button
                        onClick={() => openCertificate(result.certificateId!)}
                        disabled={openingCert}
                        className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 mt-3 bg-teal text-white text-[12px] font-semibold disabled:opacity-50"
                      >
                        <Award size={13} /> {openingCert ? "กำลังเปิด..." : "ดูใบประกาศนียบัตร"}
                      </button>
                    )}
                  </div>

                  {/* ข้อเฉลย — backend ส่งมาให้เฉพาะตอน revealAnswersAfterAttempts
                      ถึงเกณฑ์แล้ว (ค่าเริ่มต้น 3 ครั้ง) หรือ showAnswersAfter เปิดไว้
                      เท่านั้น (quiz.service.ts's revealNow) ไม่ต้องนับครั้งเองฝั่งนี้ */}
                  {result.correctAnswers && (
                    <div className="flex flex-col gap-3 mb-4">
                      <div className="text-[12.5px] font-bold text-ink">เฉลยคำตอบ</div>
                      {quiz.questions.map((q, i) => {
                        const correctDisplayChoice = q.choiceOrder.indexOf(result.correctAnswers![quiz.questionOrder[i]]);
                        const myChoice = answers[i];
                        const wasCorrect = myChoice === correctDisplayChoice;
                        return (
                          <div key={i} className="rounded-xl border border-gray-100 p-3">
                            <div className="flex items-start gap-2 text-[12.5px] font-semibold text-ink mb-1.5">
                              {wasCorrect ? (
                                <CheckCircle2 size={15} className="text-teal shrink-0 mt-0.5" />
                              ) : (
                                <X size={15} className="text-red shrink-0 mt-0.5" />
                              )}
                              <span>
                                {i + 1}. {q.questionText}
                              </span>
                            </div>
                            <div className="ml-[23px] text-[12px] text-muted">
                              คำตอบที่ถูก: {q.choices[correctDisplayChoice]}
                            </div>
                            {!wasCorrect && myChoice !== -1 && (
                              <div className="ml-[23px] text-[12px] text-red">คุณตอบ: {q.choices[myChoice]}</div>
                            )}
                            {/* explanations is indexed by ORIGINAL question index (same
                                server-side convention as correctAnswers above, both built
                                from quiz.service.ts's stored question pool) — must go
                                through questionOrder[i], not the display index i itself. */}
                            {result.explanations?.[quiz.questionOrder[i]] && (
                              <div className="ml-[23px] text-[11.5px] text-muted mt-1 italic">
                                {result.explanations[quiz.questionOrder[i]]}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {!pdpaExam && !result.passed && (!quiz.maxAttempts || (quiz.attemptsUsed ?? 0) < quiz.maxAttempts) && (
                    <button
                      onClick={handleOpenQuiz}
                      className="flex items-center gap-1.5 rounded-lg px-4 py-2.5 bg-primary text-primary-fg text-[13px] font-bold"
                    >
                      <RotateCcw size={14} /> ทำแบบทดสอบอีกครั้ง
                    </button>
                  )}
                </>
              ) : (
                <>
                  {/* select-none + block copy/right-click — a real deterrent
                      against the fastest path to pasting a question into an
                      AI chat (select all → copy), not a claim that this makes
                      it impossible (a determined person can still retype or
                      screenshot). Combined with randomized question/choice
                      order per attempt (see quiz.service.ts's
                      buildPresentedQuestions), a shared static answer key
                      also stops lining up between two learners' attempts. */}
                  {fullMode && (
                    <>
                      <ExamProgress
                        index={currentQ}
                        total={quiz.questions.length}
                        secondsPerQuestion={quiz.secondsPerQuestion}
                        onTimeout={(elapsed) => advanceQuestion(true, elapsed)}
                      />
                      <div className="mb-2 text-[14px] text-muted">ข้อสอบนี้แสดงทีละข้อ เมื่อไปข้อถัดไปแล้วย้อนกลับไม่ได้</div>
                    </>
                  )}
                  <div
                    className="flex flex-col gap-4 mb-4 select-none"
                    onCopy={(e) => e.preventDefault()}
                    onContextMenu={(e) => e.preventDefault()}
                  >
                    {quiz.questions.map((q, i) => (fullMode && i !== currentQ ? null : (
                      <div key={i} id={pdpaExam ? `pdpa-q-${i + 1}` : undefined} className="rounded-xl border border-gray-100 p-3.5">
                        <div className="text-[16px] font-semibold text-ink mb-2.5">
                          {i + 1}. {q.questionText}
                        </div>
                        <div className="flex flex-col gap-1.5">
                          {q.choices.map((choice, ci) => (
                            <button
                              key={ci}
                              onClick={() => handleAnswerSelect(i, ci)}
                              className={`text-left rounded-lg px-3 py-2.5 min-h-[44px] text-[16px] border ${
                                answers[i] === ci
                                  ? "bg-tealbg border-teal text-teal font-semibold"
                                  : "border-gray-200 text-ink hover:bg-gray-50"
                              }`}
                            >
                              {choice}
                            </button>
                          ))}
                        </div>
                      </div>
                    )))}
                  </div>
                  {draftSaveFailed && (
                    <div role="alert" className="text-[14px] text-red mb-3">
                      บันทึกคำตอบล่าสุดไม่สำเร็จ — ตรวจสอบการเชื่อมต่อ แล้วเลือกคำตอบข้อนั้นอีกครั้ง
                    </div>
                  )}
                  {submitError && <div role="alert" className="text-[14px] text-red mb-3">{submitError}</div>}
                  <div className="mb-2 text-[14px] text-muted">
                    ตอบแล้ว {answers.filter((a) => a != null && a >= 0).length} / {quiz.questions.length} ข้อ
                  </div>
                  {pdpaExam && unansweredQuestionNumbers(answers, quiz.questions.length).length > 0 && (
                    <div className="mb-2 text-[14px] text-red">
                      ต้องตอบให้ครบทุกข้อก่อนส่ง — ยังไม่ได้ตอบข้อ:{" "}
                      {unansweredQuestionNumbers(answers, quiz.questions.length).map((n, idx) => (
                        <span key={n}>
                          {idx > 0 && ", "}
                          <button
                            type="button"
                            className="underline font-semibold"
                            onClick={() => document.getElementById(`pdpa-q-${n}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}
                          >
                            {n}
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  {fullMode && currentQ < quiz.questions.length - 1 ? (
                    <button
                      onClick={() => advanceQuestion(false)}
                      disabled={answers[currentQ] == null || answers[currentQ] < 0}
                      className="rounded-lg px-5 py-3 min-h-[44px] bg-teal text-white text-[16px] font-bold disabled:opacity-50"
                    >
                      ข้อถัดไป
                    </button>
                  ) : (
                  <button
                    onClick={() => setConfirmSubmitOpen(true)}
                    disabled={submitting || !canSubmitExam(course, answers, quiz.questions.length)}
                    className="rounded-lg px-5 py-3 min-h-[44px] bg-teal text-white text-[16px] font-bold disabled:opacity-50"
                  >
                    {submitting ? "กำลังส่งคำตอบ..." : "ส่งคำตอบ"}
                  </button>
                  )}
                </>
              )}
            </div>

            {!result && (confirmSubmitOpen || confirmCloseOpen) && (() => {
              const unanswered = quiz.questions
                .map((_, i) => i)
                .filter((i) => answers[i] == null || answers[i] < 0);
              const closing = confirmCloseOpen;
              const dismiss = () => {
                setConfirmSubmitOpen(false);
                setConfirmCloseOpen(false);
              };
              return (
                <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4">
                  <div role="alertdialog" aria-modal="true" aria-labelledby="quiz-confirm-title" className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
                    <h2 id="quiz-confirm-title" className="text-[18px] font-bold text-ink mb-2">
                      {closing ? "ออกจากแบบทดสอบ?" : "ส่งคำตอบ?"}
                    </h2>
                    <p className="text-[16px] text-ink mb-2">
                      {closing
                        ? "การออกจะยกเลิกรอบนี้ คำตอบที่ทำไว้จะไม่ถูกส่ง และเมื่อเริ่มใหม่ข้อสอบจะถูกสุ่มใหม่"
                        : `ตอบแล้ว ${quiz.questions.length - unanswered.length} จาก ${quiz.questions.length} ข้อ ส่งแล้วแก้ไขไม่ได้`}
                    </p>
                    {!closing && unanswered.length > 0 && (
                      <p className="text-[14px] text-red mb-2">ยังไม่ได้ตอบข้อ: {unanswered.map((i) => i + 1).join(", ")}</p>
                    )}
                    <div className="mt-4 flex flex-wrap justify-end gap-2">
                      <button onClick={dismiss} className="rounded-lg px-4 py-2.5 min-h-[44px] border border-gray-300 text-[16px] font-semibold text-ink">
                        {closing ? "ทำข้อสอบต่อ" : "กลับไปตรวจ"}
                      </button>
                      <button
                        onClick={() => {
                          dismiss();
                          if (closing) closeQuizModal();
                          else submitQuiz();
                        }}
                        className={`rounded-lg px-4 py-2.5 min-h-[44px] text-[16px] font-bold text-white ${closing ? "bg-red" : "bg-teal"}`}
                      >
                        {closing ? "ออกจากข้อสอบ" : "ยืนยันส่ง"}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
