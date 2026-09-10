"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useEffectiveUserId } from "@/lib/useEffectiveUserId";
import {
  api,
  Chapter,
  ContentFile,
  Course,
  Enrollment,
  Lesson,
  QuizQuestion,
  ResetGate,
} from "@/lib/api";

// Standalone data hook for the Privacy Foundation view ONLY — deliberately
// NOT a shared extraction from LegacyLearningView's fetch/handler logic (see
// the approved plan's rationale: that 700+ line block carries subtle,
// comment-documented bug fixes every other course depends on today, and
// touching it isn't worth the risk for one course's redesign). This calls
// the exact same api.* functions, just as new, independent code that only
// ever runs when courseId === PRIVACY_FOUNDATION_COURSE_ID.
export interface QuizMeta {
  quizId: string;
  title?: string;
  passScore: number;
  timeLimitMinutes?: number;
  maxAttempts?: number;
  attemptsUsed?: number;
  showScoreImmediately: boolean;
  isScenarioBased: boolean;
  requireLessonComplete: boolean;
  questionOrder: number[];
  questions: QuizQuestion[];
  draftId?: string;
  // Only present on the result of startQuiz() (api.quiz.start) — the
  // in-progress draft's already-autosaved answers, so reopening the quiz
  // resumes exactly where the learner left off, same as LegacyLearningView.
  answers?: number[];
}

export interface QuizResult {
  score: number;
  passed: boolean;
  certificateId?: string;
  certificatePending?: boolean;
  certificateBlockedReasons?: string[];
  correctAnswers?: number[];
  explanations?: (string | undefined)[];
  skillBreakdown?: { skill: string; subSkill: string; correct: boolean }[];
  quizAttemptId?: string;
}

export function usePrivacyFoundationLearningData(courseId: string) {
  const { data: session } = useSession();
  const { userId, selectedEmployee } = useEffectiveUserId();
  const effectiveDisplayName = selectedEmployee?.userDisplayName ?? session?.user?.name ?? "";

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [course, setCourse] = useState<Course | null>(null);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [allLessons, setAllLessons] = useState<Lesson[]>([]);
  const [contentFiles, setContentFiles] = useState<ContentFile[]>([]);
  const [contentFilesError, setContentFilesError] = useState<string | null>(null);
  const [completedChapterIds, setCompletedChapterIds] = useState<string[]>([]);
  const [completedLessonIds, setCompletedLessonIds] = useState<string[]>([]);
  const [quizMeta, setQuizMeta] = useState<QuizMeta | null>(null);
  const [resetGate, setResetGate] = useState<ResetGate | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const reload = useCallback(() => setReloadToken((t) => t + 1), []);

  const refreshProgress = useCallback(async () => {
    if (!userId) return;
    const [chapterProgress, lessonProgress] = await Promise.all([
      api.content.getChapterProgress(userId, courseId),
      api.content.getLessonProgress(userId, courseId),
    ]);
    setCompletedChapterIds(chapterProgress);
    setCompletedLessonIds(lessonProgress);
  }, [userId, courseId]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setContentFilesError(null);
    let filesFailed = false;

    Promise.all([
      api.courses.get(courseId, userId).catch(() => null),
      api.enrollments.mine(userId).catch(() => []),
      api.quiz.forLearner(courseId, userId).catch(() => null),
      api.content.listFilesForCourse(courseId, userId).catch((err) => {
        filesFailed = true;
        console.error("listFilesForCourse failed", err);
        return [];
      }),
      api.content.listChapters(courseId).catch(() => []),
      api.content.getChapterProgress(userId, courseId).catch(() => [] as string[]),
      api.content.getLessonProgress(userId, courseId).catch(() => [] as string[]),
    ]).then(async ([c, enrollments, q, files, chapterList, chapterProgress, lessonProgress]) => {
      if (cancelled) return;
      if (!c) {
        setLoadError("ไม่สามารถโหลดข้อมูลรายวิชาได้ อาจเกิดจากระบบ Moodle ขัดข้องชั่วคราว กรุณาลองใหม่อีกครั้ง");
        setLoading(false);
        return;
      }
      setCourse(c);
      setEnrollment(enrollments.find((e) => e.courseId === courseId) ?? null);
      setQuizMeta(q);
      setContentFiles(files);
      if (filesFailed) {
        setContentFilesError("โหลดรายการเอกสาร/วิดีโอของบทเรียนไม่สำเร็จ อาจเกิดจากปัญหาชั่วคราวของระบบหรือ session หมดอายุ");
      }

      const sorted = [...chapterList].sort((a, b) => a.order - b.order);
      setChapters(sorted);
      setCompletedChapterIds(chapterProgress);
      setCompletedLessonIds(lessonProgress);

      const lessonsPerChapter = await Promise.all(sorted.map((ch) => api.content.listLessons(ch.chapterId)));
      if (cancelled) return;
      const flatLessons: Lesson[] = [];
      sorted.forEach((ch, i) => lessonsPerChapter[i].forEach((l) => flatLessons.push(l)));
      setAllLessons(flatLessons);
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [userId, courseId, reloadToken]);

  useEffect(() => {
    if (!userId) return;
    api.content.getResetStatus(userId, courseId).then(setResetGate).catch(() => {});
  }, [userId, courseId]);

  const markChapterComplete = useCallback(
    async (chapterId: string) => {
      if (!userId) return;
      await api.content.markChapterComplete(chapterId, userId, courseId);
      const progress = await api.content.getChapterProgress(userId, courseId);
      setCompletedChapterIds(progress);
    },
    [userId, courseId]
  );

  // Real shape for courseId 72 (confirmed via production DB query, see
  // privacyFoundationCourse.ts): ONE Chapter row holds all 16 Lessons, so
  // "the course is done" and "the one Chapter is done" are the same real
  // event. LegacyLearningView exposes a separate manual "mark chapter
  // complete" button because it navigates BETWEEN many real Chapters — that
  // concept doesn't apply here (there's nowhere else to navigate to), so
  // this auto-fires the same, real, backend-gated markChapterComplete call
  // the moment every Lesson is done, instead of asking for a second click on
  // what would functionally be a "mark the whole course done" button.
  const markLessonComplete = useCallback(
    async (lessonId: string, watchPercent?: number) => {
      if (!userId) return { completed: false };
      const res = await api.content.updateLessonProgress(lessonId, userId, courseId, watchPercent);
      if (res.completed) {
        setCompletedLessonIds((ids) => {
          if (ids.includes(lessonId)) return ids;
          const next = [...ids, lessonId];
          const theChapterId = chapters[0]?.chapterId;
          if (
            theChapterId &&
            !completedChapterIds.includes(theChapterId) &&
            allLessons.length > 0 &&
            allLessons.every((l) => next.includes(l.lessonId))
          ) {
            markChapterComplete(theChapterId).catch(() => {});
          }
          return next;
        });
      }
      return res;
    },
    [userId, courseId, chapters, allLessons, completedChapterIds, markChapterComplete]
  );

  // Course-wide scored assessment (the "01-16 Quiz" Lesson, type "Quiz",
  // is just the last mission's gateway — the real Quiz entity/attempt is
  // scoped to the whole course via api.quiz.*, not to that one Lesson —
  // there is no real per-lesson quiz to start here).
  const startQuiz = useCallback(async (): Promise<QuizMeta | null> => {
    if (!userId) return null;
    const q = await api.quiz.start(courseId, userId);
    if (!q) return null;
    setQuizMeta(q);
    return q;
  }, [userId, courseId]);

  const saveDraftAnswer = useCallback(
    (questionIndex: number, choiceIndex: number) => {
      if (!userId) return Promise.resolve();
      return api.quiz.saveDraftAnswer(courseId, userId, questionIndex, choiceIndex).catch(() => {});
    },
    [userId, courseId]
  );

  const submitQuiz = useCallback(
    async (orderedAnswers: number[], presentedIndices: number[], tabSwitchCount: number): Promise<QuizResult> => {
      if (!userId || !course || !enrollment) {
        throw new Error("ไม่พบการลงทะเบียนเรียนรายวิชานี้ของคุณ — กรุณาลงทะเบียนรายวิชานี้ก่อนทำแบบทดสอบ");
      }
      const res = await api.quiz.submit(courseId, {
        userId,
        userDisplayName: effectiveDisplayName,
        courseTitle: course.title,
        enrollmentId: enrollment.enrollmentId,
        answers: orderedAnswers,
        presentedIndices,
        tabSwitchCount,
      });
      setQuizMeta((prev) => (prev ? { ...prev, attemptsUsed: (prev.attemptsUsed ?? 0) + 1 } : prev));

      // completionRule "quiz_score" parity with LegacyLearningView — re-check
      // any Lesson tagged against this quiz now that a fresh attempt exists.
      const quizScoreLessons = allLessons.filter((l) => l.completionRule === "quiz_score");
      if (quizScoreLessons.length > 0) {
        await Promise.all(quizScoreLessons.map((l) => api.content.updateLessonProgress(l.lessonId, userId, courseId)));
        await refreshProgress();
      }
      return res;
    },
    [userId, course, enrollment, courseId, effectiveDisplayName, allLessons, refreshProgress]
  );

  const selfReset = useCallback(async () => {
    if (!userId) return;
    await api.content.resetChapterProgress(userId, courseId);
    reload();
  }, [userId, courseId, reload]);

  return {
    userId,
    effectiveDisplayName,
    loading,
    loadError,
    course,
    enrollment,
    chapters,
    allLessons,
    contentFiles,
    contentFilesError,
    completedChapterIds,
    completedLessonIds,
    quizMeta,
    resetGate,
    refreshProgress,
    markLessonComplete,
    markChapterComplete,
    startQuiz,
    saveDraftAnswer,
    submitQuiz,
    selfReset,
    reload,
  };
}
