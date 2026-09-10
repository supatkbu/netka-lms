"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { PRIVACY_FOUNDATION_COURSE_ID } from "@/lib/privacyFoundationCourse";
import { usePrivacyFoundationLearningData, QuizResult } from "./usePrivacyFoundationLearningData";
import { groupLessonsIntoMissions } from "./missionGrouping";
import { MissionSidebar } from "./MissionSidebar";
import { LessonStepTabs, LearningStep } from "./LessonStepTabs";
import { VideoStep } from "./VideoStep";
import { ContentStep } from "./ContentStep";
import { ActivityStep } from "./ActivityStep";
import { QuizStep } from "./QuizStep";
import { ResultsView } from "./ResultsView";

// Container for the redesigned Privacy Foundation (courseId "72") lesson
// view — owns the data hook plus purely-UI selection state (which
// mission/lesson/step is showing). Every other course keeps rendering
// LegacyLearningView untouched (see the route wrapper at
// frontend/app/(app)/learning/[id]/page.tsx).
//
// Real shape (confirmed via a live production DB query — see
// privacyFoundationCourse.ts): courseId 72 has exactly ONE Chapter row
// holding all 16 real curriculum Lessons — NOT 16 Chapters as an earlier
// draft (based on a stale seed file) assumed. This container therefore
// selects/locks/navigates at the LESSON level directly; `data.chapters` is
// only ever a 1-element array here, used solely for the (now automatic,
// see the hook) chapter-completion call and the course-wide quiz's
// `requireLessonComplete` gate — it is not otherwise part of the UI.
export function PrivacyFoundationLearningView() {
  const courseId = PRIVACY_FOUNDATION_COURSE_ID;
  const data = usePrivacyFoundationLearningData(courseId);

  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [activeStep, setActiveStep] = useState<LearningStep>("video");
  const [quizResult, setQuizResult] = useState<QuizResult | null>(null);
  const [markingComplete, setMarkingComplete] = useState(false);

  const lessonsSorted = [...data.allLessons].sort((a, b) => a.order - b.order);

  // นโยบาย 2026-08-31: ต้องดูวิดีโอ Lesson ก่อนหน้าครบ 100% (completedLessonIds
  // ตอนนี้อัปเดตเฉพาะตอนครบ 100% แล้ว — ดู VideoStep.tsx) ก่อนปลดล็อก Lesson
  // ถัดไปเสมอ ทุกหมวดทุกบทเรียน — เดิมพึ่ง requireSequential ที่ admin ต้อง
  // เปิดเองต่อ ContentFile (default false ทุกคอร์ส) ซึ่งไม่สอดคล้องกับ policy
  // "ต้องดูให้ครบตามนาที" อีกต่อไป จึงตัดเงื่อนไข requireSequential ออก ล็อก
  // เสมอจนกว่า Lesson ก่อนหน้าจะ complete จริง
  const isLessonLocked = (index: number) => {
    if (index <= 0) return false;
    const prev = lessonsSorted[index - 1];
    if (!prev) return false;
    return !data.completedLessonIds.includes(prev.lessonId);
  };

  // Default to the first Lesson that's unlocked and not yet done — real,
  // computed from real completion state, same rule as LegacyLearningView —
  // only runs once the initial load has actually produced Lessons.
  useEffect(() => {
    if (data.loading || lessonsSorted.length === 0 || selectedLessonId) return;
    const firstOpenIndex = lessonsSorted.findIndex(
      (l, i) => !isLessonLocked(i) && !data.completedLessonIds.includes(l.lessonId)
    );
    const chosen = firstOpenIndex >= 0 ? lessonsSorted[firstOpenIndex] : lessonsSorted[0];
    setSelectedLessonId(chosen?.lessonId ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.loading, data.allLessons, data.completedLessonIds]);

  useEffect(() => {
    setActiveStep("video");
    setQuizResult(null);
  }, [selectedLessonId]);

  if (data.loadError) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 p-10 text-center" style={{ height: "100%" }}>
        <AlertTriangle size={28} className="text-red-500" />
        <div className="text-[13px] font-semibold text-ink">{data.loadError}</div>
        <button onClick={() => window.location.reload()} className="rounded-lg bg-teal px-4 py-2 text-[12.5px] font-semibold text-white">
          ลองใหม่
        </button>
      </div>
    );
  }

  if (data.loading || !data.course) {
    return <div className="p-10 text-center text-[13px] text-muted">กำลังโหลด...</div>;
  }

  const missions = groupLessonsIntoMissions(data.allLessons);
  const selectedLesson = lessonsSorted.find((l) => l.lessonId === selectedLessonId) ?? null;
  const lessonFiles = data.contentFiles.filter((f) => f.lessonId === selectedLessonId);
  const primaryVideo = lessonFiles.find((f) => f.contentType === "Video") ?? null;

  // The Quiz Lesson is the assessment gateway, not its own prerequisite.
  const prerequisiteLessons = lessonsSorted.filter((l) => l.type !== "Quiz");
  const allLessonsComplete =
    prerequisiteLessons.length > 0 && prerequisiteLessons.every((l) => data.completedLessonIds.includes(l.lessonId));
  const incompleteLessonTitles = lessonsSorted
    .filter((l) => l.type !== "Quiz" && !data.completedLessonIds.includes(l.lessonId))
    .map((l) => l.title);

  const handleSelectLesson = (lessonId: string) => {
    setSelectedLessonId(lessonId);
  };

  const lessonDone = !!selectedLesson && data.completedLessonIds.includes(selectedLesson.lessonId);
  const canManuallyComplete =
    !!selectedLesson &&
    !lessonDone &&
    (selectedLesson.completionRule === "manual" || selectedLesson.completionRule === "submit_required");

  const handleMarkComplete = async () => {
    if (!selectedLesson) return;
    setMarkingComplete(true);
    try {
      await data.markLessonComplete(selectedLesson.lessonId);
    } finally {
      setMarkingComplete(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 lg:flex-row" style={{ minHeight: "100%" }}>
      <MissionSidebar
        missions={missions}
        lessons={lessonsSorted}
        selectedLessonId={selectedLessonId}
        completedLessonIds={data.completedLessonIds}
        isLessonLocked={isLessonLocked}
        onSelectLesson={handleSelectLesson}
      />

      <div className="min-w-0 flex-1">
        <div className="mb-4">
          <h1 className="text-[17px] font-extrabold text-ink">{data.course.titleTh || data.course.title}</h1>
          {selectedLesson && <p className="text-[12.5px] text-muted">{selectedLesson.title}</p>}
        </div>

        {data.contentFilesError && (
          <div className="mb-3 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-[12px] text-red-600">
            <AlertTriangle size={14} /> {data.contentFilesError}
          </div>
        )}

        {!selectedLesson ? (
          <div className="rounded-2xl border border-gray-200 p-10 text-center text-[13px] text-muted">
            เลือกบทเรียนจากเมนูด้านซ้ายเพื่อเริ่มเรียน
          </div>
        ) : (
          <>
            <div className="mb-4">
              <LessonStepTabs active={activeStep} onChange={setActiveStep} />
            </div>

            {activeStep === "video" && (
              <VideoStep
                lesson={selectedLesson}
                video={primaryVideo}
                courseId={courseId}
                userId={data.userId}
                onWatchComplete={(lessonId, percent) => {
                  data.markLessonComplete(lessonId, percent);
                }}
              />
            )}
            {activeStep === "content" && (
              <ContentStep lesson={selectedLesson} files={lessonFiles} courseId={courseId} userId={data.userId} />
            )}
            {activeStep === "activity" && <ActivityStep lesson={selectedLesson} />}
            {activeStep === "quiz" &&
              (quizResult ? (
                <ResultsView result={quizResult} quiz={data.quizMeta} onRetake={() => setQuizResult(null)} />
              ) : (
                <QuizStep
                  lesson={selectedLesson}
                  quizMeta={data.quizMeta}
                  allLessonsComplete={allLessonsComplete}
                  incompleteLessonTitles={incompleteLessonTitles}
                  onStart={data.startQuiz}
                  onSaveDraft={data.saveDraftAnswer}
                  onSubmit={data.submitQuiz}
                  onSubmitted={setQuizResult}
                />
              ))}

            {canManuallyComplete && activeStep !== "quiz" && (
              <div className="mt-4 flex items-center gap-3">
                <button
                  onClick={handleMarkComplete}
                  disabled={markingComplete}
                  className="flex items-center gap-1.5 rounded-lg bg-teal px-4 py-2 text-[12.5px] font-semibold text-white disabled:opacity-60"
                >
                  <CheckCircle2 size={14} /> {markingComplete ? "กำลังบันทึก..." : "ทำเครื่องหมายว่าเรียนจบบทนี้"}
                </button>
              </div>
            )}
            {lessonDone && (
              <div className="mt-4 flex items-center gap-1.5 text-[12.5px] font-semibold text-teal">
                <CheckCircle2 size={14} /> เรียนจบบทนี้แล้ว
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
