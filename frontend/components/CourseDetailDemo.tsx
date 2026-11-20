"use client";
import { useState, type RefObject } from "react";
import { AlertCircle, Award, CheckCircle2, ClipboardCheck, Clock, Download, FileText, Lock, Play, Send, Star, X } from "lucide-react";
import { Chapter, ContentFile, Course, CourseRating, CourseRatingSummary, Enrollment, EnrollmentRequest, Lesson, PracticalAssessment } from "@/lib/api";
import { CertificateGapReasons } from "@/lib/certificateGap";
import { isPdpaExamCourse } from "@/lib/pdpaExamCourse";
import { CourseTrainingSessions } from "@/components/learning/CourseTrainingSessions";
import { countPracticalLessons, totalDurationLabel } from "@/lib/course-summary";
import { courseName } from "@/lib/course-name";

// ---------- Mock Data ----------
// Used ONLY as the fallback when no `course` prop is passed — i.e. the
// original visual-design preview (the /course-detail-demo preview route was removed
// on 2026-10-20; this component is now rendered only by /course/[id]). The
// real course-detail route, app/(app)/course/[id]/page.tsx, always passes
// real props for whatever courseId is in the URL, which switches this
// component into "real data" mode below and this mock data is never touched.
const outcomes = [
  "เข้าใจหลักการพื้นฐานของความเป็นส่วนตัวและข้อมูลส่วนบุคคล",
  "จำแนกประเภทข้อมูลส่วนบุคคลและข้อมูลอ่อนไหวได้ถูกต้อง",
  "รู้บทบาทหน้าที่ของ Data Controller และ Data Processor",
  "ออกแบบกระบวนการทำงานตามหลัก Privacy by Design",
  "ประเมินความเสี่ยงด้านความเป็นส่วนตัวเบื้องต้นได้",
  "นำหลักจริยธรรมข้อมูลไปปรับใช้ในงานประจำวัน",
];

const requirements = [
  "ไม่จำเป็นต้องมีพื้นฐานด้านกฎหมายมาก่อน",
  "ควรมีความคุ้นเคยกับการทำงานในองค์กรที่จัดการข้อมูลลูกค้า",
  "มีอุปกรณ์ที่เชื่อมต่ออินเทอร์เน็ตสำหรับเรียนออนไลน์",
];

const audience = [
  "พนักงานทั่วไปที่ดูแลข้อมูลลูกค้า",
  "เจ้าหน้าที่ฝ่ายไอที/นักพัฒนาระบบ",
  "เจ้าหน้าที่คุ้มครองข้อมูล (DPO)",
  "ผู้บริหารและหัวหน้างาน",
];

// Local display-only shapes for the content accordion — deliberately loose
// (time/preview/practice all optional) so the SAME <SectionAccordion> can
// render either the hardcoded mock curriculum below or a real Chapter's
// real Lessons (built in "real mode" further down), without a real Lesson
// ever needing to fake a `preview`/`practice` flag it doesn't have.
type DisplayLesson = {
  name: string;
  time?: string;
  preview?: boolean;
  practice?: "question" | "solution";
  qa?: { q: string; a: string };
  // Real-mode-only — set when this Lesson has a real ContentFile so it can
  // be click-to-previewed inline (same in-browser preview the real Lesson
  // Player uses: video / docx-preview / marked / native PDF iframe — see
  // openPreview()/docx handling in course/[id]/page.tsx which owns this
  // state and passes it down). Mock lessons never set this — they use the
  // static `preview` boolean above instead.
  lessonId?: string;
  previewFileId?: string;
  previewFiles?: { contentFileId: string; label: string }[];
};

type DisplaySection = { title: string; count: number; time?: string; lessons: DisplayLesson[] };

const mockSections: DisplaySection[] = [
  {
    title: "01. บทนำสู่ Privacy Foundation",
    count: 4,
    time: "32 นาที",
    lessons: [
      { name: "01-1 ทำไมความเป็นส่วนตัวจึงสำคัญ", time: "8 นาที", preview: true },
      { name: "01-2 ภาพรวมกฎหมายคุ้มครองข้อมูล", time: "10 นาที", preview: true },
      { name: "01-3 กรณีศึกษาการละเมิดข้อมูล", time: "9 นาที" },
      { name: "01-4 สรุปหมวดที่ 1", time: "5 นาที" },
    ],
  },
  {
    title: "02. ประเภทของข้อมูลส่วนบุคคล",
    count: 5,
    time: "45 นาที",
    lessons: [
      { name: "02-1 ข้อมูลส่วนบุคคลทั่วไป", time: "9 นาที" },
      { name: "02-2 ข้อมูลอ่อนไหว (Sensitive Data)", time: "10 นาที" },
      { name: "02-3 เจ้าของข้อมูล (Data Subject)", time: "8 นาที" },
      { name: "02-4 สิทธิของเจ้าของข้อมูล", time: "10 นาที" },
      { name: "02-5 แบบฝึกหัดท้ายหมวด", time: "8 นาที" },
    ],
  },
  {
    title: "03. การเขียนนโยบายและกระบวนการ",
    count: 6,
    time: "1 ชม. 10 นาที",
    lessons: [
      { name: "03-1 องค์ประกอบของนโยบายความเป็นส่วนตัว", time: "12 นาที" },
      { name: "03-2 Privacy by Design คืออะไร", time: "12 นาที", preview: true },
      {
        name: "03-3 Practice Opportunity Question",
        time: "10 นาที",
        practice: "question",
        qa: {
          q: "โจทย์: บริษัทต้องการเก็บเลขบัตรประชาชนลูกค้าเพื่อยืนยันตัวตน คุณจะออกแบบมาตรการคุ้มครองข้อมูลนี้อย่างไรตามหลัก Privacy by Design?",
          a: "แนวคำตอบ: จำกัดการเข้าถึงเฉพาะผู้ที่จำเป็น เข้ารหัสข้อมูลทั้งตอนจัดเก็บและส่งต่อ กำหนดระยะเวลาการเก็บที่ชัดเจน และมีบันทึกการเข้าถึงข้อมูล (audit log) เพื่อตรวจสอบย้อนหลังได้",
        },
      },
      { name: "03-4 Practice Opportunity Solution", time: "8 นาที", practice: "solution" },
      { name: "03-5 Privacy by Default", time: "10 นาที" },
      { name: "03-6 Workshop ออกแบบนโยบาย", time: "18 นาที" },
    ],
  },
  {
    title: "04. กรณีศึกษาและ Workshop",
    count: 4,
    time: "55 นาที",
    lessons: [
      { name: "04-1 กรณีศึกษาองค์กรจริง", time: "15 นาที" },
      { name: "04-2 วิเคราะห์ความเสี่ยงร่วมกัน", time: "15 นาที" },
      { name: "04-3 Workshop กลุ่มย่อย", time: "20 นาที" },
      { name: "04-4 สรุปและแบบทดสอบท้ายคอร์ส", time: "5 นาที" },
    ],
  },
];

const mockReviews = [
  { name: "คุณกิตติ ว.", rating: 5, text: "อธิบายชัดเจน ยกตัวอย่างเข้าใจง่าย นำไปใช้ในงานได้จริง" },
  { name: "คุณปาริชาติ ส.", rating: 4, text: "เนื้อหาแน่น มีแบบฝึกหัดให้ลองทำก่อนเฉลย ช่วยให้จำได้ดีขึ้น" },
  { name: "คุณธนพล อ.", rating: 5, text: "โครงสร้างคอร์สเห็นภาพรวมตั้งแต่แรก วางแผนเวลาเรียนได้ง่ายมาก" },
];

// ---------- Real-mode props ----------
// Passed by app/(app)/course/[id]/page.tsx for any real courseId, fetched
// with the same api.* calls that page owns. When `course` is omitted
// entirely, the component falls back to the mock design above unchanged
// (the former /course-detail-demo preview page no longer exists).
export interface CourseDetailDemoProps {
  course?: Course;
  /** Admin preview never mutates the selected employee's enrollments. */
  readOnly?: boolean;
  chapters?: Chapter[];
  // Lessons for each chapter, keyed by chapterId — mirrors how
  // course/[id]/page.tsx fetches api.content.listLessons per chapter.
  lessonsByChapter?: Record<string, Lesson[]>;
  ratingSummary?: CourseRatingSummary | null;
  myRating?: CourseRating | null;
  // "ในคอร์สนี้ประกอบด้วย" grid counts — same source data course/[id]/page.tsx
  // already fetches (listFilesForCourse / practical.listForCourse), passed
  // through here rather than re-fetched.
  contentFiles?: ContentFile[];
  /** Admin/reviewer preview may open every course file without changing learner progress. */
  canPreviewAllContent?: boolean;
  practicalAssessments?: PracticalAssessment[];
  // Real enroll/withdraw wiring — same api.enrollments.create/withdraw calls
  // and state pattern as course/[id]/page.tsx's handleEnroll/handleWithdraw,
  // owned by the parent page (course/[id]/page.tsx) and passed down so this
  // component stays presentation-only.
  enrollment?: Enrollment | null;
  courseProgress?: number | null;
  enrolling?: boolean;
  enrollError?: string | null;
  withdrawing?: boolean;
  withdrawError?: string | null;
  onEnroll?: () => void;
  onWithdraw?: () => void;

  // Prerequisite locking — see course/[id]/page.tsx's `locked` computation
  // (prerequisiteCourseId set AND no passed enrollment in that course).
  // No course currently has a prerequisite set, so this branch is untested
  // against live data today, but must still be wired defensively.
  locked?: boolean;

  // Department-restricted-course "ขอสิทธิ์ลงทะเบียน" flow — creates an
  // EnrollmentRequest instead of enrolling immediately; admin (not the
  // employee's manager — approval authority moved to admin-only, see
  // EnrollmentRequestController) decides it. Only offered when the account
  // has a manager on file (team.getMembership), since the request record
  // still needs a managerId to associate the request with a team.
  canRequestEnrollment?: boolean;
  requestForThisCourse?: EnrollmentRequest | null;
  showRequestForm?: boolean;
  requestReason?: string;
  requesting?: boolean;
  requestError?: string | null;
  onToggleRequestForm?: (show: boolean) => void;
  onRequestReasonChange?: (value: string) => void;
  onRequestEnrollment?: () => void;

  // Content preview before enrollment — click a Lesson with a real
  // ContentFile (see DisplayLesson.previewFileId above) to render it inline.
  // Owned by course/[id]/page.tsx (openPreview/closePreview + the docx-preview
  // useEffect against docxContainerRef), passed down as plain state here so
  // this component stays presentation-only, same pattern as enroll/withdraw.
  onPreviewLesson?: (contentFileId: string) => void;
  previewLoadingFileId?: string | null;
  previewFile?: ContentFile | null;
  previewUrl?: string | null;
  previewBlob?: Blob | null;
  previewMarkdownHtml?: string | null;
  previewError?: string | null;
  onClosePreview?: () => void;
  docxContainerRef?: RefObject<HTMLDivElement | null>;

  // Workflow 29 ขั้นตอน "แสดงสิ่งที่ยังขาด" persisted beyond the transient
  // quiz-result panel (Lesson Player only ever showed this once, right after
  // submit — it then vanished for good). `hasCertificate` gates the block
  // below so it only renders once course/[id]/page.tsx actually knows the
  // answer (from api.certificates.forUser), never as a guess before that
  // fetch resolves. `certificateGap` is the real, per-condition breakdown —
  // see lib/certificateGap.ts for exactly how each field is derived and why
  // the manager-approval one is phrased as a possibility, not a fact.
  hasCertificate?: boolean;
  certificateGap?: CertificateGapReasons | null;
  // วิชาแบบทดสอบ PDPA เท่านั้น (สอบครั้งเดียว): ผลสอบครั้งที่ผ่านมา ถ้ามีจะแสดง "สอบแล้ว" แทนปุ่มเริ่มสอบ
  examResult?: { passed: boolean; score: number } | null;

  // Rating submission — shown only once enrollment.status === "passed"
  // (also enforced server-side). ratingValue/ratingComment pre-filled from
  // myRating when the learner already rated, so submitting again edits it.
  ratingValue?: number;
  ratingComment?: string;
  ratingSaving?: boolean;
  onRatingValueChange?: (value: number) => void;
  onRatingCommentChange?: (value: string) => void;
  onSubmitRating?: () => void;
}

export function selectPreviewFileId(
  contentFiles: ContentFile[],
  lessonId: string,
  canPreviewAllContent = false
): string | undefined {
  const lessonFiles = contentFiles.filter((file) => file.lessonId === lessonId);
  if (canPreviewAllContent) {
    return (lessonFiles.find((file) => file.contentType === "Video") ?? lessonFiles[0])
      ?.contentFileId;
  }
  return lessonFiles.find((file) => file.isFreePreview)?.contentFileId;
}

function minutesLabel(totalMinutes: number): string | undefined {
  if (totalMinutes <= 0) return undefined;
  if (totalMinutes >= 60) {
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return `${h} ชม.${m > 0 ? ` ${m} นาที` : ""}`;
  }
  return `${totalMinutes} นาที`;
}

// ---------- Components ----------
function CheckItem({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-2 text-sm leading-relaxed mb-1.5">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" className="mt-0.5 flex-none">
        <path d="M20 6L9 17l-5-5" stroke="#14b8a6" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>{text}</span>
    </div>
  );
}

function PracticeBlock({ qa }: { qa: { q: string; a: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="bg-amber-50 border border-dashed border-amber-500 rounded-lg mx-4 my-2 p-3">
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full text-left flex justify-between items-center gap-3 text-sm font-semibold text-amber-800"
      >
        <span>🟡 Practice Opportunity Question — {qa.q}</span>
        <span className={`transition-transform ${open ? "rotate-180" : ""}`}>▾</span>
      </button>
      {open && (
        <div className="text-sm text-amber-900 mt-2 leading-relaxed">
          {qa.a}
          <br />
          <br />
          <i>(บทถัดไป &quot;Practice Opportunity Solution&quot; จะเฉลยแบบละเอียดในวิดีโอ)</i>
        </div>
      )}
    </div>
  );
}

function SectionAccordion({
  section,
  forceOpen,
  onPreviewLesson,
  previewLoadingFileId,
}: {
  section: DisplaySection;
  forceOpen: boolean;
  onPreviewLesson?: (contentFileId: string) => void;
  previewLoadingFileId?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const isOpen = forceOpen || open;

  return (
    <div className="border border-slate-200 rounded-lg mb-2.5 overflow-hidden">
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full bg-slate-50 hover:bg-slate-100 px-4 py-3.5 flex justify-between items-center text-left"
      >
        <div className="font-semibold text-sm flex items-center gap-2">
          <span className={`text-slate-500 text-xs transition-transform ${isOpen ? "rotate-90" : ""}`}>▶</span>
          {section.title}
        </div>
        <div className="text-xs text-slate-500">
          {section.count} บทเรียน{section.time ? ` • ${section.time}` : ""}
        </div>
      </button>

      {isOpen && (
        <div>
          {section.lessons.map((l, i) => {
            if (l.practice === "solution") return null;
            if (l.practice === "question" && l.qa) {
              return <PracticeBlock key={i} qa={l.qa} />;
            }
            return (
              <div
                key={i}
                className="flex justify-between items-center px-5 py-2.5 text-sm border-t border-slate-100"
              >
                <div className="flex items-center gap-2.5">
                  📄 <span>{l.name}</span>
                  {l.previewFiles?.length ? (
                    <span className="inline-flex flex-wrap gap-2">
                      {l.previewFiles.map((file) => (
                        <button
                          key={file.contentFileId}
                          onClick={() => onPreviewLesson?.(file.contentFileId)}
                          disabled={previewLoadingFileId === file.contentFileId}
                          className="text-teal-700 font-semibold underline text-xs cursor-pointer disabled:opacity-50"
                        >
                          {previewLoadingFileId === file.contentFileId ? "กำลังเปิด..." : file.label}
                        </button>
                      ))}
                    </span>
                  ) : l.previewFileId ? (
                    <button
                      onClick={() => onPreviewLesson?.(l.previewFileId!)}
                      disabled={previewLoadingFileId === l.previewFileId}
                      className="text-teal-700 font-semibold underline text-xs cursor-pointer disabled:opacity-50"
                    >
                      {previewLoadingFileId === l.previewFileId ? "กำลังเปิด..." : "ดูตัวอย่าง"}
                    </button>
                  ) : l.preview ? (
                    <span className="text-teal-700 font-semibold underline text-xs cursor-pointer">
                      ตัวอย่าง
                    </span>
                  ) : null}
                </div>
                {l.time && <span className="text-xs text-slate-500">{l.time}</span>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function CourseDetailDemo(props: CourseDetailDemoProps = {}) {
  const [expandAll, setExpandAll] = useState(false);
  const real = !!props.course;
  const course = props.course;

  // ---- Hero ----
  const heroTitle = real ? courseName(course!) : "NDPP100 — Privacy Foundation: หลักการคุ้มครองข้อมูลส่วนบุคคลฉบับสมบูรณ์";
  const heroSubtitle =
    real && course!.titleTh && course!.titleTh !== course!.title ? `${course!.code} — ${courseName({ code: course!.code, title: course!.title })}` : real ? course!.code : undefined;
  const heroDescription = real
    ? course!.description
    : "คอร์สที่ครอบคลุมตั้งแต่แนวคิดพื้นฐานเรื่องความเป็นส่วนตัว ไปจนถึงกรณีศึกษาจริงและ Workshop ปฏิบัติ เหมาะสำหรับพนักงานทุกระดับที่ต้องทำงานกับข้อมูลส่วนบุคคล";

  const ratingAvg = real ? props.ratingSummary?.average ?? 0 : 0.0;
  const ratingCount = real ? props.ratingSummary?.count ?? 0 : 0;

  // ---- Real-mode derived content: chapters -> sections, lessons -> real durations ----
  // contentFiles pulled up here (rather than further down where the
  // "ในคอร์สนี้ประกอบด้วย" counts use it too) so per-lesson preview
  // buttons below can look up each Lesson's first ContentFile, same as
  // course/[id]/page.tsx's `lessonFiles = contentFiles.filter((f) => f.lessonId === l.lessonId)`.
  const contentFilesForPreview = props.contentFiles ?? [];
  const sortedChapters = real ? [...(props.chapters ?? [])].sort((a, b) => a.order - b.order) : [];
  const realSections: DisplaySection[] = sortedChapters.map((ch) => {
    const lessons = [...(props.lessonsByChapter?.[ch.chapterId] ?? [])].sort((a, b) => a.order - b.order);
    const totalMinutes = lessons.reduce((sum, l) => sum + (l.durationMinutes ?? 0), 0);
    return {
      title: ch.title,
      count: lessons.length,
      time: minutesLabel(totalMinutes),
      lessons: lessons.map((l) => ({
        name: l.title,
        time: l.durationMinutes ? minutesLabel(l.durationMinutes) : undefined,
        lessonId: l.lessonId,
        previewFileId: selectPreviewFileId(contentFilesForPreview, l.lessonId, !!props.canPreviewAllContent),
        previewFiles: props.canPreviewAllContent
          ? contentFilesForPreview
              .filter((file) => file.lessonId === l.lessonId)
              .map((file) => ({
                contentFileId: file.contentFileId,
                label: file.contentType === "Video" ? "ดูวิดีโอ" : `ดูเอกสาร: ${file.title}`,
              }))
          : undefined,
      })),
    };
  });
  const totalRealLessons = realSections.reduce((sum, s) => sum + s.count, 0);

  const sections = real ? realSections : mockSections;

  // จัดการรอบอบรม (Onsite/Blended) — every Lesson under this course that's
  // type "Workshop" with completionRule "session_attendance" (see
  // lesson.entity.ts's header comment on that rule), i.e. requires actually
  // showing up to a real dated/located round rather than just self-marking
  // complete. There is no course-level Onsite/Blended flag — this is derived
  // straight from the same real chapters/lessons data the content accordion
  // above already uses, not a separate fetch.
  const sessionAttendanceLessons = real
    ? Object.values(props.lessonsByChapter ?? {})
        .flat()
        .filter((l) => l.type === "Workshop" && l.completionRule === "session_attendance")
        .map((l) => ({ lessonId: l.lessonId, title: l.title }))
    : [];

  // One duration for the header stat, the section list and the "includes" list:
  // the sum of the lessons' own durations (falls back to course.hours).
  const allLessons = Object.values(props.lessonsByChapter ?? {}).flat();
  const lessonMinutesTotal = allLessons.reduce((s, l) => s + (l.durationMinutes ?? 0), 0);
  const durationLabel = real ? totalDurationLabel(lessonMinutesTotal, course!.hours, course!.durationUnit) : "";
  const practicalCount = countPracticalLessons(allLessons, (props.practicalAssessments ?? []).length);

  // ---- Stat row ----
  const stats: [string, string][] = real
    ? [
        [String(sortedChapters.length), "บท"],
        [String(totalRealLessons), "บทเรียน"],
        [durationLabel, "เวลาเรียนโดยประมาณ"],
        ...(isPdpaExamCourse(course) ? [] : ([["🏆", "มีใบประกาศนียบัตร"]] as [string, string][])),
      ]
    : [
        ["14", "หมวดเนื้อหา"],
        ["158", "บทเรียน"],
        ["18 ชม. 40 น.", "เวลาเรียนรวม"],
        ["🏆", "มีใบประกาศนียบัตร"],
      ];

  // ---- Requirements — no real "requirements" field exists on Course; only
  // render this section for real mode when a genuine prerequisite is set. ----
  const realRequirement =
    real && course!.prerequisiteCourseCode
      ? [`ต้องผ่านรายวิชา ${course!.prerequisiteCourseCode} (${course!.prerequisiteCourseTitle ?? ""}) มาก่อน`]
      : [];
  const showRequirements = real ? realRequirement.length > 0 : true;

  // ---- Audience — real: course.targetAudience (already a string[]) ----
  const displayAudience = real ? course!.targetAudience ?? [] : audience;

  // ---- "ในคอร์สนี้ประกอบด้วย" — real counts derived live from fetched data,
  // same fields course/[id]/page.tsx's equivalent section uses (see that
  // page's contentFiles/practicalAssessments), never hardcoded here. ----
  const contentFiles = contentFilesForPreview;
  const practicalAssessments = props.practicalAssessments ?? [];
  const videoCount = contentFiles.filter((f) => f.contentType === "Video").length;
  const documentCount = contentFiles.filter((f) => f.contentType === "Document").length;
  const includesItems = real
    ? [
        { icon: Play, text: `วิดีโอบทเรียน ${videoCount} คลิป` },
        { icon: Clock, text: `เวลาเรียนโดยประมาณ ${durationLabel} (รวมบทเรียนและกิจกรรม)` },
        { icon: ClipboardCheck, text: `งานปฏิบัติ (Lab/Assignment) ${practicalCount} ชิ้น` },
        { icon: FileText, text: `เอกสารประกอบการเรียน ${documentCount} ไฟล์` },
        { icon: CheckCircle2, text: `แบบทดสอบท้ายรายวิชา (เกณฑ์ผ่าน ${course!.passScore ?? 70}%)` },
        ...(isPdpaExamCourse(course) ? [] : [{ icon: Award, text: "ใบประกาศนียบัตรเมื่อเรียนจบและสอบผ่าน" }]),
      ]
    : [];

  // ---- Enroll / withdraw — real mode only, wired by course/[id]/page.tsx ----
  const enrollment = props.enrollment ?? null;
  const locked = !!props.locked;
  const showWithdraw = real && !!enrollment && enrollment.status !== "passed" && enrollment.status !== "withdrawn";
  const primaryLabel = props.enrolling
    ? "กำลังลงทะเบียน..."
    : enrollment && enrollment.status !== "withdrawn"
      ? "เรียนต่อ"
      : locked
        ? "ยังไม่ปลดล็อก"
        : "ลงทะเบียนเรียน";

  return (
    <div className="max-w-[1100px] mx-auto px-5 py-7 font-sans text-ink">
      {/* Hero */}
      <div className="bg-[#14213D] dark:bg-[#101828] text-white rounded-xl p-8 mb-6 flex flex-wrap gap-8">
        <div className="flex-[2] min-w-[300px]">
          <span className="inline-flex items-center gap-1.5 bg-teal-900 text-teal-300 px-2.5 py-1 rounded-full text-sm mr-2">
            ★ {ratingAvg.toFixed(1)} ({ratingCount} คะแนน)
          </span>
          {heroSubtitle && (
            <span className="inline-flex items-center gap-1.5 bg-teal-900 text-teal-300 px-2.5 py-1 rounded-full text-sm">
              {heroSubtitle}
            </span>
          )}
          <h1 className="text-2xl font-bold mt-2.5 mb-2.5">{heroTitle}</h1>
          {heroDescription && <p className="text-slate-300 leading-relaxed mb-3.5 whitespace-pre-line">{heroDescription}</p>}
          <div className="flex gap-6 flex-wrap mt-3.5">
            {stats.map(([v, l]) => (
              <div key={l}>
                <b className="text-lg block text-amber-400">{v}</b>
                <span className="text-xs text-slate-400">{l}</span>
              </div>
            ))}
          </div>
        </div>
        {/* ผู้สอน — Course has no instructor field (identity is 100% Keycloak's,
            there's no course-owner-as-instructor concept exposed here), so the
            block is not rendered at all instead of showing an empty "ผู้สอน"
            heading or inventing a name. */}
      </div>

      {/* มอบหมายโดยหัวหน้างาน — see Enrollment.type === "assigned" */}
      {real && enrollment?.type === "assigned" && (
        <div className="rounded-xl p-4 mb-5 flex items-center gap-3 bg-amber-50">
          <AlertCircle size={18} className="text-muted-500" />
          <span className="text-sm text-amber-800">
            <b>มอบหมายโดยหัวหน้างาน</b> — รายวิชานี้เป็นรายวิชาบังคับ ต้องเรียนให้ผ่านภายใน {enrollment.dueDate ?? "-"}
          </span>
        </div>
      )}

      {real && enrollment && enrollment.status !== "withdrawn" && props.courseProgress != null && (
        <div className="rounded-xl p-4 mb-5 bg-white shadow-sm" title="ความคืบหน้าคำนวณจากกิจกรรมบังคับของรายวิชา ได้แก่ บทเรียน แบบทดสอบที่เผยแพร่ และ Lab บังคับ">
          <div className="flex items-center justify-between text-sm mb-2">
            <span className="font-semibold">ความคืบหน้ารายวิชา</span>
            <span className="font-bold">{enrollment.status === "passed" ? 100 : props.courseProgress}%</span>
          </div>
          <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
            <div className="h-full rounded-full bg-ink-500" style={{ width: `${enrollment.status === "passed" ? 100 : props.courseProgress}%` }} />
          </div>
        </div>
      )}

      {/* Prerequisite locking — see course/[id]/page.tsx's `locked` computation.
          All 20 NDPP courses now chain via course_meta.prerequisiteCourseId
          (NDPP100 -> NDPP200 -> ... -> NDPP2000, fixed 2026-08 after only 1/20
          had it set), so this is live against real data, not just wired. */}
      {real && locked && (
        <div className="rounded-xl p-4 mb-5 flex items-center gap-3 bg-slate-100">
          <Lock size={18} className="text-slate-500" />
          <span className="text-sm text-slate-600">
            ต้องผ่านรายวิชา <b>{course!.prerequisiteCourseCode}</b> ({course!.prerequisiteCourseTitle}) ก่อนจึงจะลงทะเบียนรายวิชานี้ได้
          </span>
        </div>
      )}

      {real && props.enrollError && (
        <div className="rounded-xl p-4 mb-5 bg-red-50 text-red-700 text-sm">{props.enrollError}</div>
      )}

      {/* ในคอร์สนี้ประกอบด้วย — real mode only; mirrors course/[id]/page.tsx's
          equivalent section, counts derived live from contentFiles/
          practicalAssessments/course props above (not hardcoded). */}
      {real && includesItems.length > 0 && (
        <div className="bg-white rounded-xl p-6 mb-5 shadow-sm">
          <h2 className="text-lg font-semibold border-l-4 border-teal-500 pl-2.5 mb-4">ในคอร์สนี้ประกอบด้วย</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2.5">
            {includesItems.map((it, i) => (
              <div key={i} className="flex items-center gap-2.5">
                <it.icon size={16} className="text-teal-600 shrink-0" />
                <span className="text-sm">{it.text}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Learning outcomes */}
      {(real ? !!course!.learningOutcome : true) && (
        <div className="bg-white rounded-xl p-6 mb-5 shadow-sm">
          <h2 className="text-lg font-semibold border-l-4 border-teal-500 pl-2.5 mb-4">สิ่งที่คุณจะได้เรียนรู้</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6">
            {real
              ? course!
                  .learningOutcome!.split("\n")
                  .map((o) => o.trim())
                  .filter(Boolean)
                  .map((o) => <CheckItem key={o} text={o} />)
              : outcomes.map((o) => <CheckItem key={o} text={o} />)}
          </div>
        </div>
      )}

      {/* Requirements */}
      {showRequirements && (
        <div className="bg-white rounded-xl p-6 mb-5 shadow-sm">
          <h2 className="text-lg font-semibold border-l-4 border-teal-500 pl-2.5 mb-4">ข้อกำหนดเบื้องต้น</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6">
            {(real ? realRequirement : requirements).map((r) => (
              <CheckItem key={r} text={r} />
            ))}
          </div>
        </div>
      )}

      {/* Audience */}
      {displayAudience.length > 0 && (
        <div className="bg-white rounded-xl p-6 mb-5 shadow-sm">
          <h2 className="text-lg font-semibold border-l-4 border-teal-500 pl-2.5 mb-4">หลักสูตรนี้เหมาะกับใคร</h2>
          <div className="flex gap-3 flex-wrap">
            {displayAudience.map((a) => (
              <span key={a} className="bg-teal-50 border border-teal-200 text-teal-700 px-3.5 py-1.5 rounded-full text-sm">
                {a}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* จัดการรอบอบรม (Onsite/Blended) — real mode only, and only when this
          course actually has at least one Workshop/session_attendance
          Lesson (see sessionAttendanceLessons above); renders nothing
          otherwise. Additive entry point onto the same TrainingSessionBooking
          rows as the in-lesson-player picker (learning/[id]/page.tsx §7.2) —
          booking/cancelling here reflects there and vice versa. */}
      {real && sessionAttendanceLessons.length > 0 && (
        <CourseTrainingSessions courseId={course!.courseId} sessionLessons={sessionAttendanceLessons} />
      )}

      {/* Content accordion */}
      <div className="bg-white rounded-xl p-6 mb-5 shadow-sm">
        <div className="flex justify-between items-center mb-3">
          <h2 className="text-lg font-semibold">เนื้อหาบทเรียน</h2>
          <button
            onClick={() => setExpandAll((v) => !v)}
            className="bg-white border border-slate-300 px-3.5 py-1.5 rounded-md text-sm font-semibold hover:bg-slate-50"
          >
            {expandAll ? "ยุบทั้งหมด" : "ขยายทั้งหมด"}
          </button>
        </div>
        {sections.length === 0 ? (
          <p className="text-sm text-slate-500">ยังไม่มีเนื้อหาบทเรียนสำหรับรายวิชานี้</p>
        ) : (
          sections.map((s) => (
            <SectionAccordion
              key={s.title}
              section={s}
              forceOpen={expandAll}
              onPreviewLesson={props.onPreviewLesson}
              previewLoadingFileId={props.previewLoadingFileId}
            />
          ))
        )}
      </div>

      {/* Enroll / withdraw actions — real mode only, wired to the exact same
          api.enrollments.create/withdraw logic as course/[id]/page.tsx's
          handleEnroll/handleWithdraw (owned by that page, this component
          just renders the state/handlers it's given). enrollError itself is
          shown once, up near the hero (see above), matching where the
          original course/[id]/page.tsx surfaced it. */}
      {real && (props.readOnly ? (
        <div className="bg-slate-50 rounded-xl p-4 mb-5 text-sm text-slate-600">กำลังดูข้อมูลแทนผู้ใช้นี้ — โหมดนี้เป็นแบบอ่านอย่างเดียว</div>
      ) : (
        <div className="bg-white rounded-xl p-6 mb-5 shadow-sm">
          <div className="flex items-center gap-3">
            <button
              onClick={props.onEnroll}
              disabled={props.enrolling || (locked && !enrollment)}
              className="rounded-xl px-6 py-3 bg-primary text-white text-sm font-bold disabled:opacity-50"
            >
              {primaryLabel}
            </button>
            {showWithdraw && (
              <button
                onClick={props.onWithdraw}
                disabled={props.withdrawing}
                className="rounded-xl px-4 py-3 border border-slate-300 text-sm font-semibold text-slate-600 disabled:opacity-50"
              >
                {props.withdrawing ? "กำลังยกเลิก..." : "ยกเลิกการลงทะเบียน"}
              </button>
            )}
          </div>
          {props.withdrawError && <div className="rounded-lg p-3 mt-3 bg-red-50 text-red-700 text-sm">{props.withdrawError}</div>}
          {enrollment?.status === "withdrawn" && (
            <div className="rounded-lg p-3 mt-3 bg-slate-100 text-sm text-slate-500">
              ยกเลิกการลงทะเบียนแล้วเมื่อ {enrollment.withdrawnAt ? new Date(enrollment.withdrawnAt).toLocaleDateString("th-TH") : "-"}
              {enrollment.withdrawReason ? ` — เหตุผล: ${enrollment.withdrawReason}` : ""}
            </div>
          )}
        </div>
      ))}

      {/* คุณผ่านแบบทดสอบแล้วแต่ยังไม่ได้ certificate — Workflow 29 ขั้นตอน
          "แสดงสิ่งที่ยังขาด". Previously this explanation only ever showed
          once, inside the Lesson Player's transient quiz-result panel, then
          disappeared forever the moment the learner navigated away. Only
          rendered once hasCertificate is known to be false (real answer from
          api.certificates.forUser, passed down by course/[id]/page.tsx) —
          never before that fetch resolves, and never for a course that
          already has one. */}
      {real && !isPdpaExamCourse(course) && enrollment?.status === "passed" && props.hasCertificate === false && (
        <div className="bg-white rounded-xl p-6 mb-5 shadow-sm border border-amber-200">
          <div className="flex items-center gap-2 mb-3">
            <Award size={18} className="text-muted-500 shrink-0" />
            <h2 className="text-base font-semibold">คุณผ่านแบบทดสอบท้ายวิชานี้แล้ว แต่ยังไม่ได้รับใบประกาศนียบัตร</h2>
          </div>

          {props.certificateGap && props.certificateGap.outstandingPracticalTitles.length > 0 && (
            <div className="mb-3">
              <p className="text-sm font-semibold text-slate-700 mb-1.5">
                ยังต้องทำงานปฏิบัติภาคบังคับต่อไปนี้ให้ผ่านก่อนจึงจะได้รับใบประกาศนียบัตร:
              </p>
              <ul className="list-disc list-inside text-sm text-slate-600 space-y-0.5">
                {props.certificateGap.outstandingPracticalTitles.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Never asserted as a confirmed blocker — quiz.requireManagerApproval
              itself isn't visible to a learner-permission client (admin-only
              endpoint), so this is worded as a possibility only, using real
              data (no ManagerCourseEvaluation row on file for this user+course). */}
          {props.certificateGap?.managerApprovalUnknown && (
            <p className="text-sm text-slate-600 mb-2">
              หากรายวิชานี้กำหนดให้ต้องมีการประเมินจากหัวหน้างาน (Manager Assessment) ก่อนออกใบประกาศนียบัตร —
              ยังไม่พบผลการประเมินของคุณสำหรับรายวิชานี้ในระบบ ระบบจะออกใบประกาศนียบัตรให้อัตโนมัติทันทีที่หัวหน้างานประเมินผลแล้ว
            </p>
          )}

          {props.certificateGap &&
            props.certificateGap.outstandingPracticalTitles.length === 0 &&
            !props.certificateGap.managerApprovalUnknown && (
              <p className="text-sm text-slate-600">
                เงื่อนไขที่ตรวจสอบได้ทั้งหมด (งานปฏิบัติภาคบังคับ, ผลประเมินจากหัวหน้างาน) ครบถ้วนแล้ว แต่ยังไม่พบใบประกาศนียบัตรสำหรับรายวิชานี้ในระบบ
                — หากคุณคิดว่าควรได้รับใบประกาศนียบัตรแล้ว กรุณาติดต่อผู้ดูแลระบบ
              </p>
            )}
        </div>
      )}

      {/* ให้คะแนนหลักสูตร — เปิดให้เฉพาะคนที่เรียนจบแล้วจริง (backend บังคับ
          status "passed" อีกชั้น). Pre-filled from myRating when the learner
          already rated, so submitting again edits it — same as
          course/[id]/page.tsx's handleRate. */}
      {real && enrollment?.status === "passed" && (
        <div className="bg-white rounded-xl p-6 mb-5 shadow-sm">
          <div className="text-sm font-semibold mb-2">
            ให้คะแนนหลักสูตรนี้
            {ratingCount > 0 && <span className="ml-2 font-normal text-slate-500">(เฉลี่ย {ratingAvg.toFixed(1)} จาก {ratingCount} คน)</span>}
          </div>
          <div className="flex items-center gap-1 mb-3">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} onClick={() => props.onRatingValueChange?.(n)} aria-label={`ให้ ${n} ดาว`}>
                <Star
                  size={20}
                  className={n <= (props.ratingValue ?? 0) ? "text-amber-500" : "text-slate-300"}
                  fill={n <= (props.ratingValue ?? 0) ? "currentColor" : "none"}
                />
              </button>
            ))}
          </div>
          <textarea
            value={props.ratingComment ?? ""}
            onChange={(e) => props.onRatingCommentChange?.(e.target.value)}
            rows={2}
            placeholder="ความเห็นเพิ่มเติม (ถ้ามี)"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm mb-3"
          />
          <button
            onClick={props.onSubmitRating}
            disabled={props.ratingSaving || !props.ratingValue}
            className="rounded-lg px-4 py-2 bg-primary text-white text-sm font-semibold disabled:opacity-50"
          >
            {props.ratingSaving ? "กำลังบันทึก..." : props.myRating ? "แก้ไขคะแนน" : "ส่งคะแนน"}
          </button>
        </div>
      )}

      {/* Alternative to instant self-enroll above — sends a real request to
          the employee's manager instead of enrolling immediately. Only
          shown when this account has a manager on file (canRequestEnrollment,
          from team.getMembership — no HRIS reporting-line feed otherwise). */}
      {real && !enrollment && !locked && props.canRequestEnrollment && (
        <div className="bg-white rounded-xl p-6 mb-5 shadow-sm">
          {props.requestForThisCourse?.status === "pending" && (
            <div className="rounded-xl p-4 bg-amber-50 flex items-center gap-3">
              <Send size={16} className="text-muted-500" />
              <span className="text-sm text-amber-800">ส่งคำขอลงทะเบียนไปยังหัวหน้างานแล้ว — รอการอนุมัติ</span>
            </div>
          )}
          {props.requestForThisCourse?.status === "rejected" && (
            <div className="rounded-xl p-4 bg-red-50 text-red-700 text-sm mb-2">
              คำขอก่อนหน้าถูกปฏิเสธ: {props.requestForThisCourse.rejectReason || "ไม่ระบุเหตุผล"}
            </div>
          )}
          {(!props.requestForThisCourse || props.requestForThisCourse.status === "rejected") &&
            (props.showRequestForm ? (
              <div className="rounded-xl border border-slate-200 p-4 flex flex-col gap-2" style={{ maxWidth: 420 }}>
                <label className="text-xs font-semibold">เหตุผลที่ขอเรียน (ถ้ามี)</label>
                <textarea
                  value={props.requestReason ?? ""}
                  onChange={(e) => props.onRequestReasonChange?.(e.target.value)}
                  rows={2}
                  placeholder="เช่น ต้องใช้ในโครงการลูกค้า ABC"
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
                {props.requestError && <div className="text-xs text-red-700">{props.requestError}</div>}
                <div className="flex gap-2">
                  <button
                    onClick={props.onRequestEnrollment}
                    disabled={props.requesting}
                    className="rounded-lg px-4 py-2 bg-primary text-white text-sm font-semibold disabled:opacity-50"
                  >
                    {props.requesting ? "กำลังส่ง..." : "ส่งคำขอ"}
                  </button>
                  <button
                    onClick={() => props.onToggleRequestForm?.(false)}
                    className="rounded-lg px-4 py-2 border border-slate-200 text-sm font-semibold"
                  >
                    ยกเลิก
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => props.onToggleRequestForm?.(true)}
                className="flex items-center gap-1.5 text-sm font-semibold underline"
              >
                <Send size={13} /> หรือขอให้หัวหน้างานอนุมัติแทน
              </button>
            ))}
        </div>
      )}

      {/* Reviews — real mode has no per-review list API (only an average+count
          summary and "my own rating"), so this renders the genuine summary
          (including a genuine empty state when count is 0) instead of
          fabricating named reviews. */}
      <div className="bg-white rounded-xl p-6 mb-5 shadow-sm">
        <h2 className="text-lg font-semibold border-l-4 border-teal-500 pl-2.5 mb-4">รีวิวจากผู้เรียน</h2>
        {real ? (
          ratingCount > 0 ? (
            <div className="flex flex-col gap-3.5">
              <div className="text-sm text-slate-600">
                คะแนนเฉลี่ย <b className="text-amber-500">{ratingAvg.toFixed(1)} / 5</b> จากผู้เรียน {ratingCount} คน
              </div>
              {props.myRating && (
                <div className="border border-slate-200 rounded-lg p-3.5">
                  <div className="flex justify-between text-sm font-semibold mb-1.5">
                    <span>รีวิวของคุณ</span>
                    <span className="text-amber-500">
                      {"★".repeat(props.myRating.rating)}
                      {"☆".repeat(5 - props.myRating.rating)}
                    </span>
                  </div>
                  {props.myRating.comment && <p className="text-sm text-slate-600 leading-relaxed">{props.myRating.comment}</p>}
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm text-slate-500">ยังไม่มีรีวิวสำหรับรายวิชานี้</p>
          )
        ) : (
          <div className="flex flex-col gap-3.5">
            {mockReviews.map((r) => (
              <div key={r.name} className="border border-slate-200 rounded-lg p-3.5">
                <div className="flex justify-between text-sm font-semibold mb-1.5">
                  <span>{r.name}</span>
                  <span className="text-amber-500">
                    {"★".repeat(r.rating)}
                    {"☆".repeat(5 - r.rating)}
                  </span>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">{r.text}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Extra info — generic marketing bullets with no real backing data
          (downloadable docs / captions / mobile support aren't tracked
          anywhere for a real course), so this section is dropped entirely
          in real mode rather than asserting things that may not be true. */}
      {!real && (
        <div className="bg-white rounded-xl p-6 shadow-sm">
          <h2 className="text-lg font-semibold border-l-4 border-teal-500 pl-2.5 mb-4">ข้อมูลประกอบเพิ่มเติม</h2>
          <div className="flex gap-5 flex-wrap">
            {[
              ["📄", "เอกสารดาวน์โหลด", "สไลด์ + เอกสารประกอบทุกบท"],
              ["💬", "คำบรรยาย", "รองรับซับไทย/อังกฤษ"],
              ["📱", "เรียนผ่านมือถือ", "รองรับทุกอุปกรณ์"],
              ["🏆", "ใบประกาศนียบัตร", "เมื่อเรียนจบหลักสูตร"],
            ].map(([icon, title, desc]) => (
              <div key={title} className="flex-1 min-w-[220px] bg-slate-50 rounded-lg p-3.5 text-sm flex gap-2.5 items-start">
                <span>{icon}</span>
                <div>
                  <b>{title}</b>
                  <br />
                  {desc}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ปุ่ม "ทำแบบทดสอบ" ท้ายหน้า — แสดงเฉพาะวิชาแบบทดสอบ PDPA ประจำปี 2569 (isPdpaExamCourse:
          Moodle shortname ตรงตัว fail-closed ไม่ผูก courseId) ใช้ handler/สถานะเดิมของปุ่มหลัก
          (onEnroll: ลงทะเบียนแล้วไป /learning/<id> หรือไป /learning/<id> ทันที) จึงไม่ข้ามการตรวจสิทธิ์ */}
      {real && !props.readOnly && isPdpaExamCourse(course) && props.examResult && (
        <div className="bg-white rounded-xl p-6 mb-5 shadow-sm flex flex-col items-center gap-1 text-sm">
          <div className="font-bold text-[#14213D]">สอบแล้ว (สอบได้ครั้งเดียวเท่านั้น)</div>
          <div className={props.examResult.passed ? "text-teal-700" : "text-red-700"}>
            ผลสอบ: {props.examResult.passed ? "ผ่าน" : "ไม่ผ่าน"} — คะแนน {props.examResult.score}%
          </div>
        </div>
      )}
      {real && !props.readOnly && isPdpaExamCourse(course) && !props.examResult && (
        <div className="bg-white rounded-xl p-6 mb-5 shadow-sm flex justify-center">
          <button
            onClick={props.onEnroll}
            disabled={props.enrolling || (locked && !enrollment)}
            className="rounded-xl px-8 py-3 bg-[#14213D] text-white text-sm font-bold disabled:opacity-50"
          >
            {props.enrolling ? "กำลังลงทะเบียน..." : "ทำแบบทดสอบ"}
          </button>
        </div>
      )}

      {/* Content preview modal — click-to-preview a Lesson's ContentFile
          before ever enrolling. Same in-browser rendering the real Lesson
          Player uses (video / docx-preview via docxContainerRef / marked
          markdown / native PDF iframe) — owned and rendered by
          course/[id]/page.tsx (openPreview/closePreview + the docx-preview
          useEffect), this is purely the presentation. */}
      {real && props.previewFile && props.previewUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={props.onClosePreview}>
          <div
            className="flex h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <span className="flex items-center gap-2 text-sm font-semibold">
                {props.previewFile.contentType === "Video" ? <Play size={14} className="text-teal-600" /> : <FileText size={14} className="text-teal-600" />}
                {props.previewFile.title}
                <span className="rounded-full bg-teal-50 text-teal-700 text-[10px] font-bold px-2 py-0.5">ตัวอย่าง</span>
              </span>
              <button onClick={props.onClosePreview} className="text-slate-500 hover:text-ink" aria-label="ปิด">
                <X size={18} />
              </button>
            </div>
            {props.previewError && <div className="px-4 py-2 text-xs text-red-700">{props.previewError}</div>}
            {props.previewFile.contentType === "Video" ? (
              <video controls autoPlay src={props.previewUrl} className="flex-1 w-full bg-black" style={{ minHeight: 0 }} />
            ) : props.previewBlob ? (
              <div ref={props.docxContainerRef} className="docx-preview-container flex-1 w-full overflow-auto p-6" />
            ) : props.previewMarkdownHtml !== null && props.previewMarkdownHtml !== undefined ? (
              <div className="markdown-preview flex-1 w-full overflow-auto p-6" dangerouslySetInnerHTML={{ __html: props.previewMarkdownHtml }} />
            ) : props.previewFile.mimeType === "application/pdf" ? (
              <iframe src={props.previewUrl} title={props.previewFile.title} className="flex-1 w-full" />
            ) : (
              <div className="flex flex-1 w-full flex-col items-center justify-center gap-3 p-8 text-center">
                <FileText size={32} className="text-slate-400" />
                <p className="text-sm text-slate-500">ไฟล์ประเภทนี้ยังแสดงในหน้าเว็บโดยตรงไม่ได้ — กดดาวน์โหลดเพื่อเปิดดูแทน</p>
                <a
                  href={props.previewUrl}
                  download={props.previewFile.fileName}
                  className="flex items-center gap-1.5 rounded-lg px-4 py-2 bg-teal-600 text-white text-sm font-semibold"
                >
                  <Download size={14} /> ดาวน์โหลด {props.previewFile.fileName}
                </a>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
