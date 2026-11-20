"use client";

import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useParams, useRouter } from "next/navigation";
import { renderAsync as renderDocxAsync } from "docx-preview";
import { marked } from "marked";
import { api, Certificate, Chapter, ContentFile, Course, CourseRating, CourseRatingSummary, Enrollment, EnrollmentRequest, Lesson, ManagerCourseEvaluation, PracticalAssessment, PracticalAttempt, TeamMembership } from "@/lib/api";
import { computeCertificateGap } from "@/lib/certificateGap";
import { isPdpaExamCourse } from "@/lib/pdpaExamCourse";
import CourseDetailDemo from "@/components/CourseDetailDemo";
import { useEffectiveUserId } from "@/lib/useEffectiveUserId";
import { useConfirm } from "@/components/ui/ConfirmDialog";

// Real course-detail page, parameterized by the [id] dynamic route segment —
// renders the CourseDetailDemo visual design (hero, learning outcomes,
// audience tags, content accordion, reviews) for ANY courseId, not just one.
// All data-fetching/state/handlers here are unchanged from the pre-redesign
// version of this page (git history / previous implementation) — only the
// rendering target changed, from hand-rolled JSX to <CourseDetailDemo>.
//
// Content preview before enrollment (docx-preview / marked / native PDF
// iframe), prerequisite locking + department-restricted enrollment-request
// flow, and rating submission are all owned here exactly as before and
// passed down as props/state — CourseDetailDemo stays presentation-only.
const WORD_MIME_TYPES = [
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
];
const MARKDOWN_MIME_TYPES = ["text/markdown", "text/x-markdown"];

export default function CourseDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { data: session } = useSession();
  const { userId, selectedEmployee, isPreviewing, isAdmin } = useEffectiveUserId();
  const { confirm, confirmDialog } = useConfirm();
  const effectiveDisplayName = selectedEmployee?.userDisplayName ?? session?.user?.name ?? undefined;

  const [course, setCourse] = useState<Course | null>(null);
  const [allEnrollments, setAllEnrollments] = useState<Enrollment[]>([]);
  const [courseProgress, setCourseProgress] = useState<number | null>(null);
  const [membership, setMembership] = useState<TeamMembership | null>(null);
  const [myRequests, setMyRequests] = useState<EnrollmentRequest[]>([]);
  const [contentFiles, setContentFiles] = useState<ContentFile[]>([]);
  const [practicalAssessments, setPracticalAssessments] = useState<PracticalAssessment[]>([]);
  // Workflow 29 ขั้นตอน "แสดงสิ่งที่ยังขาด" — real data backing the "passed
  // but no certificate yet" status block (see lib/certificateGap.ts for how
  // these three combine into the displayed reasons).
  const [myPracticalAttempts, setMyPracticalAttempts] = useState<PracticalAttempt[]>([]);
  const [myManagerEvaluations, setMyManagerEvaluations] = useState<ManagerCourseEvaluation[]>([]);
  const [myCertificates, setMyCertificates] = useState<Certificate[]>([]);
  // เฉพาะวิชาแบบทดสอบ PDPA (สอบครั้งเดียว): ผลสอบของฉัน ใช้แสดง "สอบแล้ว" แทนปุ่มเริ่มสอบ
  const [pdpaExamResult, setPdpaExamResult] = useState<{ passed: boolean; score: number } | null>(null);

  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [lessonsByChapter, setLessonsByChapter] = useState<Record<string, Lesson[]>>({});
  const [previewFile, setPreviewFile] = useState<ContentFile | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewMarkdownHtml, setPreviewMarkdownHtml] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const docxContainerRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  // Surfaces "courses.get/enrollments.mine rejected" below — previously
  // uncaught, unlike the other 5 calls in the same Promise.all. A rejection
  // (e.g. a transient Moodle WS error — confirmed for real in backend logs:
  // "Moodle WS error: Error writing to database") left `course` null with
  // `loading` still cleared by .finally(), so this page rendered "ไม่พบ
  // รายวิชานี้" (course not found) even though the course genuinely exists —
  // the enroll button never even appeared. This is the actual page the
  // "ลงทะเบียน" button lives on, so this was the real "employees can't
  // enroll at all" cause, not just the post-enroll redirect target.
  const [loadError, setLoadError] = useState<string | null>(null);
  const [enrolling, setEnrolling] = useState(false);
  const [enrollError, setEnrollError] = useState<string | null>(null);

  const [showRequestForm, setShowRequestForm] = useState(false);
  const [requestReason, setRequestReason] = useState("");
  const [requesting, setRequesting] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);

  const [withdrawing, setWithdrawing] = useState(false);
  const [withdrawError, setWithdrawError] = useState<string | null>(null);

  const [myRating, setMyRating] = useState<CourseRating | null>(null);
  const [ratingSummary, setRatingSummary] = useState<CourseRatingSummary | null>(null);
  const [ratingValue, setRatingValue] = useState(0);
  const [ratingComment, setRatingComment] = useState("");
  const [ratingSaving, setRatingSaving] = useState(false);

  useEffect(() => {
    if (!userId) return;
    setLoadError(null);
    let courseLoadFailed: string | null = null;
    Promise.all([
      api.courses.get(params.id, userId).catch((err: any) => {
        courseLoadFailed = err.message;
        return null;
      }),
      api.enrollments.mine(userId).catch(() => []),
      api.team.getMembership(userId).catch(() => null),
      api.enrollmentRequests.mine(userId).catch(() => []),
      api.content.listFilesForCourse(params.id).catch(() => []),
      api.ratings.mine(params.id).catch(() => null),
      api.ratings.summary(params.id).catch(() => null),
      api.practical.listForCourse(params.id).catch(() => []),
      api.content.listChapters(params.id).catch(() => []),
      // Workflow 29 ขั้นตอน "แสดงสิ่งที่ยังขาด" — same 3 real data sources
      // backend's maybeIssueCertificate()/submit() gate on (minus the
      // Quiz.requireManagerApproval flag itself, which has no learner-facing
      // endpoint — see lib/certificateGap.ts). Fetched unconditionally, same
      // as everything else in this Promise.all, since whether this course
      // even needs this block depends on `enrollment` which isn't known yet.
      api.practical.myAttempts(params.id).catch(() => []),
      api.progress.courseEvaluations(userId, params.id).catch(() => []),
      (isPreviewing ? api.certificates.forPreview(userId) : api.certificates.mine()).catch(() => []),
      api.progress.overall(userId, params.id).catch(() => null),
    ])
      .then(async ([c, enrollments, member, requests, files, myRatingRes, summary, practical, chapterList, myAttempts, managerEvals, certs, progress]) => {
        if (courseLoadFailed) setLoadError(courseLoadFailed);
        setCourse(c);
        setAllEnrollments(enrollments);
        setMembership(member);
        setMyRequests(requests);
        setContentFiles(files);
        setMyRating(myRatingRes);
        setRatingSummary(summary);
        setPracticalAssessments(practical);
        setMyPracticalAttempts(myAttempts);
        setMyManagerEvaluations(managerEvals);
        setMyCertificates(certs);
        setCourseProgress(progress?.requiredActivityPercent ?? null);
        if (isPdpaExamCourse(c)) {
          // ยิงเฉพาะวิชานี้ — วิชาอื่นไม่มี request เพิ่ม (worktree ไม่มี quizAttempts.results จึงใช้ quiz.myScores
          // ที่มีอยู่แล้ว: courseId -> คะแนนสูงสุด; ผ่าน/ไม่ผ่านดูจากสถานะ enrollment)
          const scores = await api.quiz.myScores(userId).catch(() => ({} as Record<string, number>));
          const myScore = scores[params.id];
          const passed = enrollments.find((e) => e.courseId === params.id)?.status === "passed";
          setPdpaExamResult(myScore === undefined ? null : { passed, score: myScore });
        }
        if (myRatingRes) {
          setRatingValue(myRatingRes.rating);
          setRatingComment(myRatingRes.comment ?? "");
        }

        const sorted = [...chapterList].sort((a, b) => a.order - b.order);
        setChapters(sorted);
        const lessonsPerChapter = await Promise.all(sorted.map((ch) => api.content.listLessons(ch.chapterId).catch(() => [])));
        const byChapter: Record<string, Lesson[]> = {};
        sorted.forEach((ch, i) => {
          byChapter[ch.chapterId] = lessonsPerChapter[i];
        });
        setLessonsByChapter(byChapter);
      })
      .finally(() => setLoading(false));
  }, [params.id, userId, isPreviewing]);

  const closePreview = () => {
    setPreviewFile(null);
    setPreviewBlob(null);
    setPreviewMarkdownHtml(null);
    setPreviewError(null);
    setPreviewUrl((url) => {
      if (url) URL.revokeObjectURL(url);
      return null;
    });
  };

  // Preview a Lesson's content — plays a Video inline; opens a Document in
  // the same in-browser viewer as the real Lesson Player (docx-preview /
  // marked / native PDF), just without any of the read-time-tracking or
  // acknowledgment machinery real enrollment gates behind it. Takes a
  // contentFileId (as passed up from CourseDetailDemo's per-lesson preview
  // button) and resolves it against the already-fetched contentFiles list.
  const openPreview = async (contentFileId: string) => {
    const file = contentFiles.find((f) => f.contentFileId === contentFileId);
    if (!file) return;
    setPreviewError(null);
    setPreviewLoading(file.contentFileId);
    try {
      if (file.contentType === "Video") {
        // Video preview doesn't need the actual bytes client-side (no
        // docx/markdown rendering involved below, just a URL for <video
        // src>) — presigned MinIO URL instead of a full Blob download, same
        // fix as the real Lesson Player (learning/[id]/page.tsx): instant
        // start + real Range-request seeking instead of downloading the
        // whole clip up front. closePreview's URL.revokeObjectURL(url) is a
        // silent no-op on a non-blob: URL like this one, so no change
        // needed there.
        const { url } = await api.content.getPresignedUrl(file.contentFileId);
        setPreviewFile(file);
        setPreviewUrl(url);
        setPreviewBlob(null);
        setPreviewMarkdownHtml(null);
        return;
      }
      const blob = await api.content.download(file.contentFileId);
      const blobUrl = URL.createObjectURL(blob);
      setPreviewFile(file);
      setPreviewUrl(blobUrl);
      setPreviewBlob(file.mimeType && WORD_MIME_TYPES.includes(file.mimeType) ? blob : null);
      setPreviewMarkdownHtml(
        file.mimeType && MARKDOWN_MIME_TYPES.includes(file.mimeType) ? await marked.parse(await blob.text()) : null
      );
    } catch (err: any) {
      setPreviewError(err.message);
    } finally {
      setPreviewLoading(null);
    }
  };

  useEffect(() => {
    if (!previewBlob || !docxContainerRef.current) return;
    renderDocxAsync(previewBlob, docxContainerRef.current).catch(() => setPreviewError("แสดงเอกสารไม่สำเร็จ"));
  }, [previewBlob]);

  const requestForThisCourse = myRequests.find((r) => r.courseId === params.id);

  const handleRequestEnrollment = async () => {
    if (!userId) return;
    setRequesting(true);
    setRequestError(null);
    try {
      const req = await api.enrollmentRequests.create(userId, params.id, requestReason || undefined, effectiveDisplayName);
      setMyRequests((cur) => [req, ...cur]);
      setShowRequestForm(false);
    } catch (err: any) {
      setRequestError(err.message);
    } finally {
      setRequesting(false);
    }
  };

  const enrollment = allEnrollments.find((e) => e.courseId === params.id) ?? null;
  // Prerequisite locking RE-ENABLED per current policy — mirrors the
  // catalog page's isLocked (app/(app)/catalog/page.tsx): a course whose
  // prerequisiteCourseId hasn't been "passed" (100% complete) yet is locked.
  // Matches EnrollmentsService.isPrerequisiteSatisfied on the backend.
  const passedCourseIds = new Set(allEnrollments.filter((e) => e.status === "passed").map((e) => e.courseId));
  // Prefer the backend's authoritative `locked` field (now populated by
  // CoursesService.getVisibleCourse, including the admin own-access bypass)
  // — same "backend field first, client recompute as fallback" pattern as
  // the catalog page's isLocked (app/(app)/catalog/page.tsx). Falls back to
  // the client-side recompute only if the field is missing/undefined, e.g.
  // an older cached response shape.
  const locked = course?.locked ?? (!!course?.prerequisiteCourseId && !passedCourseIds.has(course.prerequisiteCourseId));

  // Workflow 29 ขั้นตอน "แสดงสิ่งที่ยังขาด" — real answer to "does this
  // course have a certificate for me", + the real per-condition breakdown of
  // why not (see lib/certificateGap.ts). hasCertificate is only meaningful
  // once loading is done (myCertificates starts empty), but CourseDetailDemo
  // only ever reads it once enrollment.status === "passed", by which point
  // this page is never still in its initial loading state.
  const myCertificate = myCertificates.find((c) => c.courseId === params.id) ?? null;
  const requiredPracticalAssessments = practicalAssessments.filter((a) => a.isRequired);
  const certificateGap = computeCertificateGap(
    requiredPracticalAssessments,
    myPracticalAttempts,
    myManagerEvaluations.length > 0
  );

  const handleEnroll = async () => {
    if (!userId) return;
    setEnrolling(true);
    setEnrollError(null);
    try {
      await api.enrollments.create({
        userId,
        userDisplayName: effectiveDisplayName,
        courseId: params.id,
        type: "self",
      });
      router.push(`/learning/${course?.courseId ?? params.id}`);
    } catch (err: any) {
      setEnrollError(err.message);
    } finally {
      setEnrolling(false);
    }
  };

  const handleWithdraw = async () => {
    if (!enrollment) return;
    const ok = await confirm({
      title: "ยกเลิกการลงทะเบียนรายวิชานี้?",
      message: "คุณจะเข้าเรียนรายวิชานี้ไม่ได้จนกว่าจะลงทะเบียนใหม่",
      confirmLabel: "ยกเลิกลงทะเบียน",
      cancelLabel: "ไม่ยกเลิก",
      destructive: true,
    });
    if (!ok) return;
    setWithdrawing(true);
    setWithdrawError(null);
    try {
      const updated = await api.enrollments.withdraw(enrollment.enrollmentId);
      setAllEnrollments((cur) => cur.map((e) => (e.enrollmentId === updated.enrollmentId ? updated : e)));
    } catch (err: any) {
      setWithdrawError(err.message);
    } finally {
      setWithdrawing(false);
    }
  };

  const handleRate = async () => {
    if (!ratingValue) return;
    setRatingSaving(true);
    try {
      const saved = await api.ratings.rate(params.id, ratingValue, ratingComment || undefined);
      setMyRating(saved);
      const summary = await api.ratings.summary(params.id);
      setRatingSummary(summary);
    } finally {
      setRatingSaving(false);
    }
  };

  if (loading) return <div className="p-8 text-sm text-muted">กำลังโหลด...</div>;
  if (loadError) {
    return (
      <div className="p-8 max-w-md">
        <div className="flex items-center gap-2 text-sm text-red mb-2">
          <span>ไม่สามารถโหลดข้อมูลรายวิชาได้ ({loadError})</span>
        </div>
        <p className="text-[12.5px] text-muted mb-3">อาจเกิดจากระบบขัดข้องชั่วคราว กรุณาลองใหม่อีกครั้ง</p>
        <button
          onClick={() => window.location.reload()}
          className="rounded-lg px-4 py-2 bg-teal text-white text-[12.5px] font-semibold"
        >
          ลองใหม่อีกครั้ง
        </button>
      </div>
    );
  }
  if (!course) return <div className="p-8 text-sm text-red">ไม่พบรายวิชานี้</div>;

  return (
    <>
    {confirmDialog}
    <CourseDetailDemo
      course={course}
      readOnly={isPreviewing}
      chapters={chapters}
      lessonsByChapter={lessonsByChapter}
      ratingSummary={ratingSummary}
      myRating={myRating}
      contentFiles={contentFiles}
      canPreviewAllContent={isAdmin && !isPreviewing}
      practicalAssessments={practicalAssessments}
      enrollment={enrollment}
      courseProgress={courseProgress}
      hasCertificate={!!myCertificate}
      certificateGap={certificateGap}
      examResult={pdpaExamResult}
      enrolling={enrolling}
      enrollError={enrollError}
      withdrawing={withdrawing}
      withdrawError={withdrawError}
      onEnroll={
        enrollment && enrollment.status !== "withdrawn"
          ? () => router.push(`/learning/${course.courseId}`)
          : handleEnroll
      }
      onWithdraw={handleWithdraw}
      locked={locked}
      canRequestEnrollment={!!membership}
      requestForThisCourse={requestForThisCourse}
      showRequestForm={showRequestForm}
      requestReason={requestReason}
      requesting={requesting}
      requestError={requestError}
      onToggleRequestForm={setShowRequestForm}
      onRequestReasonChange={setRequestReason}
      onRequestEnrollment={handleRequestEnrollment}
      onPreviewLesson={openPreview}
      previewLoadingFileId={previewLoading}
      previewFile={previewFile}
      previewUrl={previewUrl}
      previewBlob={previewBlob}
      previewMarkdownHtml={previewMarkdownHtml}
      previewError={previewError}
      onClosePreview={closePreview}
      docxContainerRef={docxContainerRef}
      ratingValue={ratingValue}
      ratingComment={ratingComment}
      ratingSaving={ratingSaving}
      onRatingValueChange={setRatingValue}
      onRatingCommentChange={setRatingComment}
      onSubmitRating={handleRate}
    />
    </>
  );
}
