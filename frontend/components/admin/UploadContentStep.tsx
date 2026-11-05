"use client";

import { useEffect, useState } from "react";
import {
  UploadCloud, FileText, Video, Presentation, FlaskConical, Puzzle, Eye, RefreshCw, Trash2, Link as LinkIcon,
  Newspaper, Image as ImageIcon, MonitorPlay, Users, ClipboardList, HelpCircle, ExternalLink as ExtLinkIcon,
  ChevronUp, ChevronDown, X, History, Globe, EyeOff, Captions, ShieldAlert,
} from "lucide-react";
import {
  api, Course, Chapter, Lesson, ContentFile, ContentType, DocumentType, ContentLanguage, ContentStatus, CourseLevel,
  ContentVisibility, LessonType, CompletionRule,
} from "@/lib/api";
import { Pill } from "@/components/ui/Pill";
import { UploadVersionModal } from "./UploadVersionModal";
import { FileVersionHistory } from "./FileVersionHistory";
import { ThaiDateInput } from "@/components/ui/ThaiDateInput";

const CONTENT_TYPES: ContentType[] = ["Video", "Document", "Slide", "Lab", "H5P"];
// Workflow 13 (การอัปโหลดเอกสาร) — หมวดเอกสารย่อย ใช้เมื่อ contentType เป็น
// "Document" หรือ "Slide" (Course Slide)
const DOCUMENT_TYPES: DocumentType[] = [
  "Manual",
  "Guide",
  "Worksheet",
  "Reference",
  "Policy",
  "Installation Guide",
  "Lab Document",
  "Course Slide",
];

// Workflow 11 ("ประเภท Lesson") — the full 11-type list, independent of
// ContentType above (a Lesson declares one type here; the files uploaded
// into it via Section 2 below can still be Video/Document/Slide/Lab/H5P).
const LESSON_TYPES: LessonType[] = [
  "Video", "Document", "Slide", "Article", "Image", "Demo", "Lab", "Workshop", "Assignment", "Quiz", "ExternalLink",
];
const LESSON_TYPE_ICON: Record<LessonType, any> = {
  Video, Document: FileText, Slide: Presentation, Article: Newspaper, Image: ImageIcon, Demo: MonitorPlay,
  Lab: FlaskConical, Workshop: Users, Assignment: ClipboardList, Quiz: HelpCircle, ExternalLink: ExtLinkIcon,
};

const COMPLETION_RULES: CompletionRule[] = ["manual", "watch_percent", "quiz_score", "submit_required", "session_attendance"];
const COMPLETION_RULE_LABEL: Record<CompletionRule, string> = {
  manual: "ผู้เรียนกดจบเอง (Manual)",
  watch_percent: "ต้องดู/อ่านครบ % ที่กำหนด",
  quiz_score: "ต้องทำ Quiz ผ่านตามคะแนนที่กำหนด",
  submit_required: "ต้องส่งงาน (Assignment/Lab)",
  // Onsite Training Sessions (ONSITE_TRAINING_SESSION_DESIGN.md) — only
  // really meaningful when Lesson type is "Workshop" (see
  // admin/training-sessions/page.tsx for where rounds actually get
  // created), but not restricted here at the dropdown level — same "admin
  // trusted to pick a sane combination" convention as the rest of this form.
  session_attendance: "ต้องเข้าร่วมรอบอบรมจริง + เช็คชื่อ (Onsite/Blended)",
};
const LANGUAGES: ContentLanguage[] = ["TH", "EN", "TH+EN"];
const LEVELS: CourseLevel[] = ["101", "201", "301", "401", "501"];
const TARGET_AUDIENCES = ["Dev", "Engineer", "Sales", "Presales", "Support"];
const DEFAULT_PRODUCTS = ["NDPP", "NLG", "NSDX", "EnXus", "N-AIOps"];
const DEFAULT_CATEGORIES = ["Product Manual", "Sales Kit", "Technical Guide"];

const ACCEPTED_EXTENSIONS = ".mp4,.mov,.pdf,.pptx,.docx,.xlsx,.png,.jpg,.jpeg,.zip,.h5p";
const MAX_SIZE_LABEL: Record<ContentType, string> = {
  Video: "2GB",
  Document: "100MB",
  Slide: "100MB",
  Lab: "200MB",
  H5P: "200MB",
};

const STATUS_LABEL: Record<ContentStatus, string> = {
  ready: "Ready",
  need_review: "Need Review",
  error: "Error",
};
const STATUS_TONE: Record<ContentStatus, "teal" | "amber" | "red"> = {
  ready: "teal",
  need_review: "amber",
  error: "red",
};

const CONTENT_TYPE_ICON: Record<ContentType, any> = {
  Video: Video,
  Document: FileText,
  Slide: Presentation,
  Lab: FlaskConical,
  H5P: Puzzle,
};

function toggleInArray<T>(arr: T[], value: T): T[] {
  return arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value];
}

function formatBytes(n?: number): string {
  if (!n) return "-";
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function UploadContentStep({
  existingCourses,
  preselectedCourseId,
}: {
  existingCourses: Course[];
  preselectedCourseId?: string;
}) {
  // Section 1 — เลือกรายวิชา / บทเรียนที่จะผูกเนื้อหา
  const [courseId, setCourseId] = useState(preselectedCourseId ?? "");

  // If the wizard hands off a just-created course (Section 0), pick it up
  // automatically — the whole reason this prop exists is that the course
  // wouldn't otherwise show up here at all right after creation without an
  // extra manual step of finding and selecting it.
  useEffect(() => {
    if (preselectedCourseId) setCourseId(preselectedCourseId);
  }, [preselectedCourseId]);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [chapterId, setChapterId] = useState("");
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [lessonId, setLessonId] = useState("");
  const [contentType, setContentType] = useState<ContentType>("Video");
  const [language, setLanguage] = useState<ContentLanguage>("TH");

  useEffect(() => {
    if (!courseId) {
      setChapters([]);
      setChapterId("");
      return;
    }
    api.content.listChapters(courseId).then(setChapters);
  }, [courseId]);

  useEffect(() => {
    if (!chapterId) {
      setLessons([]);
      setLessonId("");
      return;
    }
    api.content.listLessons(chapterId).then(setLessons);
  }, [chapterId]);

  // "สร้าง Module" (Workflow 11) — Module ในระบบนี้คือ Chapter entity
  const [showModuleModal, setShowModuleModal] = useState(false);
  const [moduleTitle, setModuleTitle] = useState("");
  const [moduleObjective, setModuleObjective] = useState("");

  const openAddModule = () => {
    if (!courseId) return;
    setModuleTitle("");
    setModuleObjective("");
    setShowModuleModal(true);
  };

  const submitAddModule = async () => {
    if (!courseId || !moduleTitle.trim()) return;
    const chapter = await api.content.createChapter(courseId, moduleTitle.trim(), moduleObjective.trim() || undefined);
    setChapters((c) => [...c, chapter]);
    setChapterId(chapter.chapterId);
    setShowModuleModal(false);
  };

  const moveModule = async (direction: "up" | "down") => {
    if (!chapterId) return;
    const updated = await api.content.moveChapter(chapterId, direction);
    setChapters(updated);
  };

  // "สร้าง Lesson" (Workflow 11)
  const [showLessonModal, setShowLessonModal] = useState(false);
  const [lessonTitle, setLessonTitle] = useState("");
  const [lessonType, setLessonType] = useState<LessonType>("Video");
  const [lessonDuration, setLessonDuration] = useState<number | "">("");
  const [lessonCompletionRule, setLessonCompletionRule] = useState<CompletionRule>("manual");
  const [lessonCompletionThreshold, setLessonCompletionThreshold] = useState<number | "">("");

  const openAddLesson = () => {
    if (!chapterId) return;
    setLessonTitle("");
    setLessonType("Video");
    setLessonDuration("");
    setLessonCompletionRule("manual");
    setLessonCompletionThreshold("");
    setShowLessonModal(true);
  };

  const submitAddLesson = async () => {
    if (!chapterId || !lessonTitle.trim()) return;
    const lesson = await api.content.createLesson(
      chapterId,
      lessonTitle.trim(),
      lessonType,
      lessonDuration === "" ? undefined : lessonDuration,
      lessonCompletionRule,
      lessonCompletionThreshold === "" ? undefined : lessonCompletionThreshold
    );
    setLessons((l) => [...l, lesson]);
    setLessonId(lesson.lessonId);
    setContentType(lessonType === "Document" || lessonType === "Slide" || lessonType === "Lab" ? (lessonType as ContentType) : contentType);
    setShowLessonModal(false);
  };

  const moveLesson = async (direction: "up" | "down") => {
    if (!lessonId) return;
    const updated = await api.content.moveLesson(lessonId, direction);
    setLessons(updated);
  };

  const selectedChapter = chapters.find((c) => c.chapterId === chapterId);
  const selectedLesson = lessons.find((l) => l.lessonId === lessonId);

  // Section 2 — พื้นที่อัปโหลดไฟล์
  const [file, setFile] = useState<File | null>(null);
  const [externalLink, setExternalLink] = useState("");
  const [dragOver, setDragOver] = useState(false);

  const attachLink = () => {
    const url = prompt("แนบ Link ภายนอก (YouTube private, Google Drive, ระบบภายใน ฯลฯ)");
    if (url) {
      setExternalLink(url);
      setFile(null);
    }
  };

  // Workflow 12 (การอัปโหลดวิดีโอ) — "บันทึก Duration และ Resolution": read
  // straight off the browser's own <video> element for whatever file was
  // just picked (real metadata from the actual bytes, not a guess and not a
  // fake ffprobe pipeline). Thumbnail/Subtitle are separate small files the
  // admin attaches alongside the video.
  const [videoDurationSeconds, setVideoDurationSeconds] = useState<number | null>(null);
  const [videoResolution, setVideoResolution] = useState<string | null>(null);
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [subtitleFile, setSubtitleFile] = useState<File | null>(null);

  useEffect(() => {
    if (!file || contentType !== "Video") {
      setVideoDurationSeconds(null);
      setVideoResolution(null);
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    const probe = document.createElement("video");
    probe.preload = "metadata";
    probe.onloadedmetadata = () => {
      setVideoDurationSeconds(Math.round(probe.duration));
      setVideoResolution(`${probe.videoWidth}x${probe.videoHeight}`);
    };
    probe.src = objectUrl;
    return () => URL.revokeObjectURL(objectUrl);
  }, [file, contentType]);

  function formatDuration(totalSeconds: number): string {
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  // Section 3 — รายละเอียดเนื้อหา
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  // Only meaningful for Document/Slide — feeds the reading countdown timer
  // in the learner-facing popup (learning/[id]/page.tsx's
  // READING_CHARS_PER_MINUTE). No text-extraction pipeline exists to derive
  // this from the uploaded PDF/DOCX automatically, so the admin enters it —
  // e.g. select-all + word count in the source doc, times ~6 for Thai.
  const [characterCount, setCharacterCount] = useState<number | "">("");
  const [products, setProducts] = useState<string[]>(DEFAULT_PRODUCTS);
  const [product, setProduct] = useState("");
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [category, setCategory] = useState("");

  const addProduct = () => {
    const name = prompt("เพิ่ม Product ใหม่");
    if (!name) return;
    setProducts((p) => (p.includes(name) ? p : [...p, name]));
    setProduct(name);
  };

  const addCategory = () => {
    const name = prompt("เพิ่มหมวดหมู่ใหม่");
    if (!name) return;
    setCategories((c) => (c.includes(name) ? c : [...c, name]));
    setCategory(name);
  };
  const [level, setLevel] = useState<CourseLevel | "">("");
  const [targetAudience, setTargetAudience] = useState<string[]>([]);
  const [tags, setTags] = useState("");
  const [version, setVersion] = useState("v1.0");
  const [ownerUserId, setOwnerUserId] = useState("");
  const [reviewerUserId, setReviewerUserId] = useState("");
  const [contentExpiresAt, setContentExpiresAt] = useState("");

  // Section 4 — ตั้งค่าการแสดงผล (captured for real; not yet enforced by a
  // learner-facing lesson player, which doesn't exist yet — see the note
  // next to the checkboxes below).
  const [requireSequential, setRequireSequential] = useState(false);
  const [isFreePreview, setIsFreePreview] = useState(false);
  const [requireReadAcknowledgment, setRequireReadAcknowledgment] = useState(false);
  const [published, setPublished] = useState(true);
  // Facilitator-only gate (2026-09-25) — see ContentFile.visibility's
  // comment (content-file.entity.ts) for who gets to see "facilitator_only"
  // content and why. Defaults to "learner" so every existing upload flow
  // (nobody touching this new control) behaves exactly as before.
  const [visibility, setVisibility] = useState<ContentVisibility>("learner");
  const [documentType, setDocumentType] = useState<DocumentType | "">("");

  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Section 5 — รายการไฟล์ที่อัปโหลดแล้ว
  const [files, setFiles] = useState<ContentFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);

  // Workflow 14 (การแก้ไข Version ของไฟล์)
  const [versionModalFor, setVersionModalFor] = useState<ContentFile | null>(null);
  const [historyFor, setHistoryFor] = useState<ContentFile | null>(null);

  const loadFiles = (targetLessonId: string) => {
    setLoadingFiles(true);
    api.content
      .listFiles(targetLessonId)
      .then(setFiles)
      .finally(() => setLoadingFiles(false));
  };

  useEffect(() => {
    if (!lessonId) {
      setFiles([]);
      return;
    }
    loadFiles(lessonId);
  }, [lessonId]);

  const resetForm = () => {
    setFile(null);
    setExternalLink("");
    setTitle("");
    setDescription("");
    setCharacterCount("");
    setTags("");
    setThumbnailFile(null);
    setSubtitleFile(null);
  };

  const handleUpload = async () => {
    if (!lessonId || !title.trim() || (!file && !externalLink)) return;
    setUploading(true);
    setUploadError(null);
    try {
      const form = new FormData();
      if (file) form.append("file", file);
      form.append("lessonId", lessonId);
      form.append("contentType", contentType);
      if (documentType) form.append("documentType", documentType);
      form.append("language", language);
      form.append("title", title);
      if (description) form.append("description", description);
      if (characterCount !== "") form.append("characterCount", String(characterCount));
      if (product) form.append("product", product);
      if (category) form.append("category", category);
      if (level) form.append("level", level);
      if (targetAudience.length) form.append("targetAudience", targetAudience.join(","));
      if (tags.trim()) form.append("tags", tags);
      form.append("version", version || "v1.0");
      if (ownerUserId) form.append("ownerUserId", ownerUserId);
      if (reviewerUserId) form.append("reviewerUserId", reviewerUserId);
      if (contentExpiresAt) form.append("contentExpiresAt", contentExpiresAt);
      if (!file && externalLink) form.append("externalLink", externalLink);
      if (file && contentType === "Video") {
        if (videoDurationSeconds != null) form.append("videoDurationSeconds", String(videoDurationSeconds));
        if (videoResolution) form.append("videoResolution", videoResolution);
        if (thumbnailFile) form.append("thumbnail", thumbnailFile);
        if (subtitleFile) form.append("subtitle", subtitleFile);
      }
      form.append("requireSequential", String(requireSequential));
      form.append("isFreePreview", String(isFreePreview));
      form.append("requireReadAcknowledgment", String(requireReadAcknowledgment));
      form.append("published", String(published));
      form.append("visibility", visibility);

      await api.content.upload(form);
      resetForm();
      setVisibility("learner");
      loadFiles(lessonId);
    } catch (err: any) {
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handlePreview = async (contentFileId: string) => {
    setBusyFileId(contentFileId);
    try {
      const blob = await api.content.download(contentFileId);
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } finally {
      setBusyFileId(null);
    }
  };

  const handleDelete = async (contentFileId: string) => {
    if (!confirm("ลบไฟล์นี้ใช่หรือไม่?")) return;
    setBusyFileId(contentFileId);
    try {
      await api.content.remove(contentFileId);
      setFiles((fs) => fs.filter((f) => f.contentFileId !== contentFileId));
    } finally {
      setBusyFileId(null);
    }
  };

  const handleStatusChange = async (contentFileId: string, status: ContentStatus) => {
    setBusyFileId(contentFileId);
    try {
      await api.content.setStatus(contentFileId, status);
      setFiles((fs) => fs.map((f) => (f.contentFileId === contentFileId ? { ...f, status } : f)));
    } finally {
      setBusyFileId(null);
    }
  };

  // Workflow 13 ข้อ 11 "Publish เอกสาร"
  const handleTogglePublished = async (contentFileId: string, next: boolean) => {
    setBusyFileId(contentFileId);
    try {
      await api.content.setPublished(contentFileId, next);
      setFiles((fs) => fs.map((f) => (f.contentFileId === contentFileId ? { ...f, published: next } : f)));
    } finally {
      setBusyFileId(null);
    }
  };

  // Facilitator-only gate (2026-09-25) — lets an admin flip an already-
  // uploaded row (e.g. a Facilitator Guide uploaded before this control
  // existed) without touching the DB by hand.
  const handleToggleVisibility = async (contentFileId: string, next: ContentVisibility) => {
    setBusyFileId(contentFileId);
    try {
      await api.content.setVisibility(contentFileId, next);
      setFiles((fs) => fs.map((f) => (f.contentFileId === contentFileId ? { ...f, visibility: next } : f)));
    } finally {
      setBusyFileId(null);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Section 1: เลือกรายวิชา / บทเรียนที่จะผูกเนื้อหา */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <div className="text-[12.5px] font-bold text-ink">1. เลือกรายวิชา / บทเรียนที่จะผูกเนื้อหา</div>
          {/* "บันทึกและ Preview" (Workflow 11) — เปิดหน้าเรียนจริงของผู้เรียน
              ในแท็บใหม่ ด้วยสิทธิ์ admin ก็เห็นเหมือนผู้เรียนเห็นจริงทุกอย่าง
              (Module/Lesson/Completion Rule ที่เพิ่งตั้งไว้) ไม่ใช่แค่เปิดไฟล์ดิบ
              เหมือนปุ่ม Preview เดิมที่ตารางไฟล์ด้านล่าง */}
          <button
            onClick={() => window.open(`/learning/${courseId}`, "_blank")}
            disabled={!courseId}
            className="rounded-lg px-3 py-1.5 border border-gray-200 text-[11.5px] font-semibold text-ink disabled:opacity-40"
          >
            Preview หน้าเรียนของผู้เรียน
          </button>
        </div>
        <div className="grid grid-cols-5 gap-2">
          <div>
            <label className="text-[10.5px] text-muted block mb-1">รายวิชา</label>
            <select
              value={courseId}
              onChange={(e) => {
                setCourseId(e.target.value);
                setChapterId("");
              }}
              className="rounded-lg border border-gray-200 px-2 py-2 text-[12.5px] w-full"
            >
              <option value="">— เลือกรายวิชา —</option>
              {existingCourses.map((c) => (
                <option key={c.courseId} value={c.courseId}>
                  {c.code}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[10.5px] text-muted block mb-1">Module (Chapter)</label>
            <div className="flex gap-1">
              <select
                value={chapterId}
                onChange={(e) => setChapterId(e.target.value)}
                disabled={!courseId}
                className="rounded-lg border border-gray-200 px-2 py-2 text-[12.5px] w-full disabled:opacity-50"
              >
                <option value="">— เลือก Module —</option>
                {chapters.map((c) => (
                  <option key={c.chapterId} value={c.chapterId}>
                    {c.title}
                  </option>
                ))}
              </select>
              <button onClick={() => moveModule("up")} disabled={!chapterId} title="เลื่อนขึ้น" aria-label="เลื่อน Module ขึ้น" className="rounded-lg border border-gray-200 px-1 text-teal disabled:opacity-30">
                <ChevronUp size={13} />
              </button>
              <button onClick={() => moveModule("down")} disabled={!chapterId} title="เลื่อนลง" aria-label="เลื่อน Module ลง" className="rounded-lg border border-gray-200 px-1 text-teal disabled:opacity-30">
                <ChevronDown size={13} />
              </button>
              <button
                onClick={openAddModule}
                disabled={!courseId}
                title="เพิ่ม Module ใหม่"
                aria-label="เพิ่ม Module ใหม่"
                className="rounded-lg border border-gray-200 px-2 text-[13px] font-bold text-teal disabled:opacity-50"
              >
                +
              </button>
            </div>
            {selectedChapter?.objective && (
              <div className="text-[10.5px] text-muted mt-1">วัตถุประสงค์: {selectedChapter.objective}</div>
            )}
          </div>
          <div>
            <label className="text-[10.5px] text-muted block mb-1">Lesson</label>
            <div className="flex gap-1">
              <select
                value={lessonId}
                onChange={(e) => setLessonId(e.target.value)}
                disabled={!chapterId}
                className="rounded-lg border border-gray-200 px-2 py-2 text-[12.5px] w-full disabled:opacity-50"
              >
                <option value="">— เลือก Lesson —</option>
                {lessons.map((l) => (
                  <option key={l.lessonId} value={l.lessonId}>
                    {l.title} ({l.type})
                  </option>
                ))}
              </select>
              <button onClick={() => moveLesson("up")} disabled={!lessonId} title="เลื่อนขึ้น" aria-label="เลื่อน Lesson ขึ้น" className="rounded-lg border border-gray-200 px-1 text-teal disabled:opacity-30">
                <ChevronUp size={13} />
              </button>
              <button onClick={() => moveLesson("down")} disabled={!lessonId} title="เลื่อนลง" aria-label="เลื่อน Lesson ลง" className="rounded-lg border border-gray-200 px-1 text-teal disabled:opacity-30">
                <ChevronDown size={13} />
              </button>
              <button
                onClick={openAddLesson}
                disabled={!chapterId}
                title="เพิ่ม Lesson ใหม่"
                aria-label="เพิ่ม Lesson ใหม่"
                className="rounded-lg border border-gray-200 px-2 text-[13px] font-bold text-teal disabled:opacity-50"
              >
                +
              </button>
            </div>
            {selectedLesson && (
              <div className="text-[10.5px] text-muted mt-1">
                {selectedLesson.durationMinutes ? `${selectedLesson.durationMinutes} นาที · ` : ""}
                Completion: {COMPLETION_RULE_LABEL[selectedLesson.completionRule]}
                {selectedLesson.completionThreshold ? ` (${selectedLesson.completionThreshold}%)` : ""}
              </div>
            )}
          </div>
          <div>
            <label className="text-[10.5px] text-muted block mb-1">ประเภทเนื้อหา</label>
            <select
              value={contentType}
              onChange={(e) => setContentType(e.target.value as ContentType)}
              className="rounded-lg border border-gray-200 px-2 py-2 text-[12.5px] w-full"
            >
              {CONTENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          {(contentType === "Document" || contentType === "Slide") && (
            <div>
              <label className="text-[10.5px] text-muted block mb-1">หมวดเอกสาร</label>
              <select
                value={documentType}
                onChange={(e) => setDocumentType(e.target.value as DocumentType | "")}
                className="rounded-lg border border-gray-200 px-2 py-2 text-[12.5px] w-full"
              >
                <option value="">— ไม่ระบุ —</option>
                {DOCUMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="text-[10.5px] text-muted block mb-1">ภาษา</label>
            <div className="flex gap-1">
              {LANGUAGES.map((l) => (
                <button key={l} onClick={() => setLanguage(l)} className="flex-1">
                  <Pill tone={language === l ? "teal" : "neutral"}>{l}</Pill>
                </button>
              ))}
            </div>
          </div>
        </div>
        {!lessonId && (
          <div className="text-[11px] text-muted mt-2">เลือกรายวิชา, Chapter, และ Lesson ก่อนจึงจะอัปโหลดไฟล์ได้</div>
        )}
      </div>

      {/* Section 2: พื้นที่อัปโหลดไฟล์ */}
      <div>
        <div className="text-[12.5px] font-bold text-ink mb-2">2. อัปโหลดไฟล์เนื้อหา</div>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) {
              setFile(dropped);
              setExternalLink("");
            }
          }}
          className="flex flex-col items-center justify-center py-8 rounded-xl border-2 border-dashed text-center"
          style={{ borderColor: dragOver ? "rgb(var(--c-ok))" : "rgb(var(--c-line))", background: dragOver ? "rgb(var(--c-okbg))" : "transparent" }}
        >
          <UploadCloud size={28} className="text-muted" />
          {file ? (
            <div className="text-[12.5px] text-ink font-semibold mt-2">{file.name} ({formatBytes(file.size)})</div>
          ) : externalLink ? (
            <div className="text-[12.5px] text-ink font-semibold mt-2 flex items-center gap-1">
              <LinkIcon size={13} /> {externalLink}
            </div>
          ) : (
            <div className="text-[12.5px] text-muted mt-2">ลากไฟล์วิดีโอ / เอกสาร / H5P มาวางที่นี่ หรือกดเลือกไฟล์จากเครื่อง</div>
          )}
          <div className="text-[10.5px] text-muted mt-2">
            รองรับ: MP4, MOV, PDF, PPTX, DOCX, XLSX, PNG, JPG, ZIP, H5P — ขนาดไฟล์สูงสุดสำหรับ {contentType}: {MAX_SIZE_LABEL[contentType]}
          </div>
          <div className="flex gap-2 mt-3">
            <label className="rounded-lg px-3 py-1.5 bg-primary text-primary-fg text-xs font-semibold cursor-pointer">
              เลือกไฟล์จากเครื่อง
              <input
                type="file"
                accept={ACCEPTED_EXTENSIONS}
                className="hidden"
                onChange={(e) => {
                  const picked = e.target.files?.[0];
                  if (picked) {
                    setFile(picked);
                    setExternalLink("");
                  }
                }}
              />
            </label>
            <button onClick={attachLink} className="rounded-lg px-3 py-1.5 border border-gray-200 text-xs font-semibold text-ink">
              แนบ Link ภายนอก
            </button>
          </div>
        </div>

        {/* Workflow 12 — video-only metadata: Duration/Resolution ตรวจจาก
            ไฟล์จริงโดยอัตโนมัติ, Thumbnail/Subtitle เป็นไฟล์แนบเพิ่มเติม */}
        {file && contentType === "Video" && (
          <div className="mt-3 rounded-xl border border-gray-200 p-3">
            <div className="flex items-center gap-4 text-[11.5px] text-ink mb-3">
              <span>
                Duration:{" "}
                <span className="font-semibold">
                  {videoDurationSeconds != null ? formatDuration(videoDurationSeconds) : "กำลังตรวจสอบ..."}
                </span>
              </span>
              <span>
                Resolution: <span className="font-semibold">{videoResolution ?? "กำลังตรวจสอบ..."}</span>
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[10.5px] text-muted block mb-1">Thumbnail (รูปปก)</label>
                <label className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-[12px] cursor-pointer">
                  <ImageIcon size={13} className="text-muted" />
                  {thumbnailFile ? thumbnailFile.name : "เลือกรูปภาพ (PNG/JPG/WEBP, สูงสุด 5MB)"}
                  <input
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp"
                    className="hidden"
                    onChange={(e) => setThumbnailFile(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>
              <div>
                <label className="text-[10.5px] text-muted block mb-1">Subtitle</label>
                <label className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-[12px] cursor-pointer">
                  <Captions size={13} className="text-muted" />
                  {subtitleFile ? subtitleFile.name : "เลือกไฟล์ .vtt หรือ .srt"}
                  <input
                    type="file"
                    accept=".vtt,.srt"
                    className="hidden"
                    onChange={(e) => setSubtitleFile(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Section 3: รายละเอียดเนื้อหา */}
      <div>
        <div className="text-[12.5px] font-bold text-ink mb-2">3. รายละเอียดเนื้อหา</div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-[10.5px] text-muted block mb-1">ชื่อเนื้อหา *</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="เช่น NDPP Overview Video"
              className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
            />
          </div>
          <div>
            <label className="text-[10.5px] text-muted block mb-1">คำอธิบายสั้น</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
            />
          </div>
          {(contentType === "Document" || contentType === "Slide") && (
            <div>
              <label className="text-[10.5px] text-muted block mb-1">
                จำนวนตัวอักษรในเอกสาร (สำหรับตั้งเวลานับถอยหลังตอนอ่าน)
              </label>
              <input
                type="number"
                min={0}
                value={characterCount}
                onChange={(e) => setCharacterCount(e.target.value === "" ? "" : Number(e.target.value))}
                placeholder="เช่น 3000"
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
              />
              {characterCount !== "" && (
                <div className="text-[10.5px] text-muted mt-1">
                  ≈ {Math.max(1, Math.ceil(characterCount / 500))} นาที (คิดที่ 500 ตัวอักษร/นาที)
                </div>
              )}
            </div>
          )}
          <div>
            <label className="text-[10.5px] text-muted block mb-1">Product</label>
            <div className="flex gap-1">
              <select
                value={product}
                onChange={(e) => setProduct(e.target.value)}
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
              >
                <option value="">— เลือก Product —</option>
                {products.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <button
                onClick={addProduct}
                title="เพิ่ม Product ใหม่"
                className="rounded-lg border border-gray-200 px-2 text-[13px] font-bold text-teal"
              >
                +
              </button>
            </div>
          </div>
          <div>
            <label className="text-[10.5px] text-muted block mb-1">หมวดหมู่</label>
            <div className="flex gap-1">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
              >
                <option value="">— เลือกหมวดหมู่ —</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button
                onClick={addCategory}
                title="เพิ่มหมวดหมู่ใหม่"
                className="rounded-lg border border-gray-200 px-2 text-[13px] font-bold text-teal"
              >
                +
              </button>
            </div>
          </div>
          <div>
            <label className="text-[10.5px] text-muted block mb-1">ระดับ</label>
            <div className="flex gap-1">
              {LEVELS.map((l) => (
                <button key={l} onClick={() => setLevel(l)} className="flex-1">
                  <Pill tone={level === l ? "teal" : "neutral"}>{l}</Pill>
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-[10.5px] text-muted block mb-1">Version</label>
            <input
              value={version}
              onChange={(e) => setVersion(e.target.value)}
              className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
            />
          </div>
          <div className="col-span-2">
            <label className="text-[10.5px] text-muted block mb-1">กลุ่มเป้าหมาย</label>
            <div className="flex gap-2 flex-wrap">
              {TARGET_AUDIENCES.map((a) => (
                <button key={a} onClick={() => setTargetAudience((cur) => toggleInArray(cur, a))}>
                  <Pill tone={targetAudience.includes(a) ? "amber" : "neutral"}>{a}</Pill>
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-[10.5px] text-muted block mb-1">Tag (คั่นด้วย ,)</label>
            <input
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="NDPP, Architecture, Use Case"
              className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
            />
          </div>
          <div>
            <label className="text-[10.5px] text-muted block mb-1">วันหมดอายุเนื้อหา</label>
            <ThaiDateInput
              value={contentExpiresAt}
              onChange={(e) => setContentExpiresAt(e.target.value)}
              className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
            />
          </div>
          <div>
            <label className="text-[10.5px] text-muted block mb-1">เจ้าของเนื้อหา (Keycloak user id)</label>
            <input
              value={ownerUserId}
              onChange={(e) => setOwnerUserId(e.target.value)}
              className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
            />
          </div>
          <div>
            <label className="text-[10.5px] text-muted block mb-1">ผู้ตรวจสอบ (Keycloak user id)</label>
            <input
              value={reviewerUserId}
              onChange={(e) => setReviewerUserId(e.target.value)}
              className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
            />
          </div>
        </div>
      </div>

      {/* Section 4: ตั้งค่าการแสดงผล — เหลือเฉพาะสวิตช์ที่หน้าเรียนจริงอ่านค่าไปใช้
          (เรียนตามลำดับ, Preview ฟรี, ยืนยันว่าอ่านแล้ว, สถานะเผยแพร่) ตัวอื่น
          (บังคับเรียน/ดาวน์โหลด/Catalog/Comment/Quiz หลังดู/ดูครบกี่%) เคยมีอยู่
          แต่บันทึกแล้วไม่มีที่ไหนอ่านค่ากลับไปใช้เลย จึงตัดออกแทนที่จะปล่อยเป็น
          ฟิลด์หลอกในฟอร์ม */}
      <div>
        <div className="text-[12.5px] font-bold text-ink mb-2">4. ตั้งค่าการแสดงผล</div>
        <div className="flex gap-2 flex-wrap">
          <button onClick={() => setRequireSequential((v) => !v)}>
            <Pill tone={requireSequential ? "amber" : "neutral"}>เรียนตามลำดับ: {requireSequential ? "ต้อง" : "ไม่ต้อง"}</Pill>
          </button>
          <button onClick={() => setIsFreePreview((v) => !v)}>
            <Pill tone={isFreePreview ? "teal" : "neutral"}>Preview ฟรี: {isFreePreview ? "ใช่" : "ไม่ใช่"}</Pill>
          </button>
          <button onClick={() => setRequireReadAcknowledgment((v) => !v)}>
            <Pill tone={requireReadAcknowledgment ? "amber" : "neutral"}>
              ยืนยันว่าอ่านแล้ว: {requireReadAcknowledgment ? "ต้องกด" : "ไม่ต้อง"}
            </Pill>
          </button>
          <button onClick={() => setPublished((v) => !v)}>
            <Pill tone={published ? "teal" : "neutral"}>สถานะเผยแพร่: {published ? "เผยแพร่แล้ว" : "ยังไม่เผยแพร่"}</Pill>
          </button>
          {/* Facilitator-only gate (2026-09-25) — ไม่เกี่ยวกับ published:
              ไฟล์นี้ต้องเผยแพร่เพื่อให้ผู้เรียนที่ลงทะเบียนเห็นได้ตามปกติ แต่
              ถ้าเป็นเอกสารสำหรับวิทยากร (เช่น Facilitator Guide/เฉลย) ให้ตั้ง
              เป็น "วิทยากรเท่านั้น" — ผู้เรียนจะไม่เห็นแม้เนื้อหาจะ published
              (ดูเหตุผลเต็มใน content-file.entity.ts's ContentVisibility) */}
          <button onClick={() => setVisibility((v) => (v === "learner" ? "facilitator_only" : "learner"))}>
            <Pill tone={visibility === "facilitator_only" ? "red" : "neutral"}>
              <span className="flex items-center gap-1">
                {visibility === "facilitator_only" && <ShieldAlert size={11} />}
                การมองเห็น: {visibility === "facilitator_only" ? "วิทยากร/แอดมินเท่านั้น" : "ผู้เรียนทุกคน"}
              </span>
            </Pill>
          </button>
        </div>
        {visibility === "facilitator_only" && (
          <div className="text-[10.5px] text-red mt-2">
            ผู้เรียนที่ลงทะเบียนจะไม่เห็นไฟล์นี้เลย ไม่ว่าจะ Publish หรือไม่ก็ตาม — ใช้สำหรับเอกสารวิทยากร/เฉลยเท่านั้น
          </div>
        )}
      </div>

      {uploadError && <div className="text-[12px] text-red">{uploadError}</div>}

      <div className="flex justify-end">
        <button
          onClick={handleUpload}
          disabled={uploading || !lessonId || !title.trim() || (!file && !externalLink)}
          className="rounded-lg px-4 py-2 bg-teal text-white text-[12.5px] font-bold disabled:opacity-50"
        >
          {uploading ? "กำลังอัปโหลด..." : "อัปโหลดเนื้อหานี้"}
        </button>
      </div>

      {/* Section 5: รายการไฟล์ที่อัปโหลดแล้ว */}
      {lessonId && (
        <div>
          <div className="text-[12.5px] font-bold text-ink mb-2">5. ไฟล์ที่อัปโหลดแล้ว (Lesson นี้)</div>
          {loadingFiles ? (
            <div className="text-[12px] text-muted">กำลังโหลด...</div>
          ) : files.length === 0 ? (
            <div className="text-[12px] text-muted">ยังไม่มีไฟล์สำหรับ Lesson นี้</div>
          ) : (
            <div className="rounded-xl border border-gray-200 overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="text-left text-muted border-b border-gray-100">
                    <th className="p-2">ชื่อไฟล์</th>
                    <th className="p-2">ประเภท</th>
                    <th className="p-2">ขนาด</th>
                    <th className="p-2">Video</th>
                    <th className="p-2">Version</th>
                    <th className="p-2">สถานะ</th>
                    <th className="p-2">การมองเห็น</th>
                    <th className="p-2">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {files.map((f) => {
                    const Icon = CONTENT_TYPE_ICON[f.contentType];
                    const busy = busyFileId === f.contentFileId;
                    return (
                      <tr key={f.contentFileId} className="border-b border-gray-50 last:border-0">
                        <td className="p-2 font-semibold text-ink flex items-center gap-1.5">
                          <Icon size={13} className="text-teal" /> {f.externalLink ? f.title : f.fileName}
                        </td>
                        <td className="p-2">
                          {f.contentType}
                          {f.documentType && <span className="text-muted"> ({f.documentType})</span>}
                        </td>
                        <td className="p-2 text-muted">{f.externalLink ? "Link" : formatBytes(f.fileSizeBytes)}</td>
                        <td className="p-2 text-muted">
                          {f.contentType === "Video" ? (
                            <div className="flex flex-col gap-0.5">
                              {(f.videoDurationSeconds || f.videoResolution) && (
                                <span>
                                  {f.videoDurationSeconds != null ? formatDuration(f.videoDurationSeconds) : ""}
                                  {f.videoDurationSeconds != null && f.videoResolution ? " · " : ""}
                                  {f.videoResolution ?? ""}
                                </span>
                              )}
                              <span className="flex items-center gap-1.5">
                                {f.thumbnailStorageKey && (
                                  <span title="มี Thumbnail"><ImageIcon size={12} className="text-teal" /></span>
                                )}
                                {f.subtitleStorageKey && (
                                  <span title="มี Subtitle"><Captions size={12} className="text-teal" /></span>
                                )}
                              </span>
                            </div>
                          ) : (
                            "-"
                          )}
                        </td>
                        <td className="p-2 text-muted">{f.version}</td>
                        <td className="p-2">
                          <select
                            value={f.status}
                            disabled={busy}
                            onChange={(e) => handleStatusChange(f.contentFileId, e.target.value as ContentStatus)}
                            className="rounded border border-gray-200 px-1.5 py-0.5 text-[11px] disabled:opacity-50"
                            style={{ color: STATUS_TONE[f.status] === "red" ? "rgb(var(--c-red))" : undefined }}
                          >
                            {(Object.keys(STATUS_LABEL) as ContentStatus[]).map((s) => (
                              <option key={s} value={s}>
                                {STATUS_LABEL[s]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2">
                          <button
                            title={f.visibility === "facilitator_only" ? "เปลี่ยนกลับเป็นมองเห็นได้ทุกคน" : "ตั้งเป็นวิทยากร/แอดมินเท่านั้น"}
                            aria-label="Toggle facilitator-only visibility"
                            disabled={busy}
                            onClick={() =>
                              handleToggleVisibility(f.contentFileId, f.visibility === "facilitator_only" ? "learner" : "facilitator_only")
                            }
                          >
                            <Pill tone={f.visibility === "facilitator_only" ? "red" : "neutral"}>
                              <span className="flex items-center gap-1">
                                {f.visibility === "facilitator_only" && <ShieldAlert size={11} />}
                                {f.visibility === "facilitator_only" ? "วิทยากรเท่านั้น" : "ทุกคน"}
                              </span>
                            </Pill>
                          </button>
                        </td>
                        <td className="p-2">
                          <div className="flex items-center gap-2">
                            {!f.externalLink && (
                              <button
                                title="Preview"
                                aria-label="Preview file"
                                disabled={busy}
                                onClick={() => handlePreview(f.contentFileId)}
                                className="text-teal disabled:opacity-50"
                              >
                                <Eye size={14} />
                              </button>
                            )}
                            {!f.externalLink && (
                              <button
                                title="อัปโหลดเวอร์ชันใหม่"
                                aria-label="Upload new version"
                                disabled={busy}
                                onClick={() => setVersionModalFor(f)}
                                className="text-amber disabled:opacity-50"
                              >
                                <RefreshCw size={14} />
                              </button>
                            )}
                            {!f.externalLink && (
                              <button
                                title="File History"
                                aria-label="File version history"
                                disabled={busy}
                                onClick={() => setHistoryFor(f)}
                                className="text-ink disabled:opacity-50"
                              >
                                <History size={14} />
                              </button>
                            )}
                            <button
                              title={f.published ? "ยกเลิกเผยแพร่" : "Publish เอกสาร"}
                              aria-label="Toggle published"
                              disabled={busy}
                              onClick={() => handleTogglePublished(f.contentFileId, !f.published)}
                              className={f.published ? "text-teal disabled:opacity-50" : "text-muted disabled:opacity-50"}
                            >
                              {f.published ? <Globe size={14} /> : <EyeOff size={14} />}
                            </button>
                            <button
                              title="Delete"
                              aria-label="Delete file"
                              disabled={busy}
                              onClick={() => handleDelete(f.contentFileId)}
                              className="text-red disabled:opacity-50"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {showModuleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setShowModuleModal(false)}>
          <div className="rounded-xl bg-white p-5 w-[420px]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <div className="text-[13px] font-bold text-ink">สร้าง Module ใหม่</div>
              <button onClick={() => setShowModuleModal(false)} aria-label="ปิดหน้าต่างสร้าง Module ใหม่" className="text-muted"><X size={16} /></button>
            </div>
            <label className="text-[10.5px] text-muted block mb-1">ชื่อ Module *</label>
            <input
              value={moduleTitle}
              onChange={(e) => setModuleTitle(e.target.value)}
              placeholder="เช่น บทที่ 1: Overview"
              className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full mb-3"
              autoFocus
            />
            <label className="text-[10.5px] text-muted block mb-1">วัตถุประสงค์ของ Module</label>
            <textarea
              value={moduleObjective}
              onChange={(e) => setModuleObjective(e.target.value)}
              placeholder="เช่น ผู้เรียนสามารถอธิบายภาพรวมของ NDPP ได้"
              className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full mb-4"
              rows={3}
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowModuleModal(false)} className="rounded-lg px-3 py-1.5 border border-gray-200 text-xs font-semibold text-ink">ยกเลิก</button>
              <button
                onClick={submitAddModule}
                disabled={!moduleTitle.trim()}
                className="rounded-lg px-3 py-1.5 bg-teal text-white text-xs font-semibold disabled:opacity-50"
              >
                สร้าง Module
              </button>
            </div>
          </div>
        </div>
      )}

      {showLessonModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setShowLessonModal(false)}>
          <div className="rounded-xl bg-white p-5 w-[460px]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <div className="text-[13px] font-bold text-ink">สร้าง Lesson ใหม่</div>
              <button onClick={() => setShowLessonModal(false)} aria-label="ปิดหน้าต่างสร้าง Lesson ใหม่" className="text-muted"><X size={16} /></button>
            </div>
            <label className="text-[10.5px] text-muted block mb-1">ชื่อ Lesson *</label>
            <input
              value={lessonTitle}
              onChange={(e) => setLessonTitle(e.target.value)}
              placeholder="เช่น Lesson 1.1: NDPP คืออะไร"
              className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full mb-3"
              autoFocus
            />
            <label className="text-[10.5px] text-muted block mb-1">ประเภท Lesson</label>
            <div className="flex gap-1.5 flex-wrap mb-3">
              {LESSON_TYPES.map((t) => {
                const Icon = LESSON_TYPE_ICON[t];
                return (
                  <button key={t} onClick={() => setLessonType(t)}>
                    <Pill tone={lessonType === t ? "teal" : "neutral"}>
                      <span className="flex items-center gap-1"><Icon size={11} /> {t}</span>
                    </Pill>
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-3 mb-3">
              <div>
                <label className="text-[10.5px] text-muted block mb-1">ระยะเวลา (นาที)</label>
                <input
                  type="number"
                  min={0}
                  value={lessonDuration}
                  onChange={(e) => setLessonDuration(e.target.value === "" ? "" : Number(e.target.value))}
                  className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
                />
              </div>
              <div>
                <label className="text-[10.5px] text-muted block mb-1">Completion Rule</label>
                <select
                  value={lessonCompletionRule}
                  onChange={(e) => setLessonCompletionRule(e.target.value as CompletionRule)}
                  className="rounded-lg border border-gray-200 px-2 py-2 text-[12.5px] w-full"
                >
                  {COMPLETION_RULES.map((r) => (
                    <option key={r} value={r}>{COMPLETION_RULE_LABEL[r]}</option>
                  ))}
                </select>
              </div>
            </div>
            {(lessonCompletionRule === "watch_percent" || lessonCompletionRule === "quiz_score") && (
              <div className="mb-4">
                <label className="text-[10.5px] text-muted block mb-1">
                  {lessonCompletionRule === "watch_percent" ? "ต้องดู/อ่านครบกี่ %" : "ต้องได้คะแนน Quiz กี่ %"}
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={lessonCompletionThreshold}
                  onChange={(e) => setLessonCompletionThreshold(e.target.value === "" ? "" : Number(e.target.value))}
                  className="rounded-lg border border-gray-200 px-2 py-2 text-[12.5px]"
                  style={{ width: 90 }}
                />
              </div>
            )}
            {(lessonType === "Quiz" || lessonType === "Assignment") && (
              <div className="text-[10.5px] text-muted mb-4">
                หมายเหตุ: บันทึกประเภทนี้ไว้จริง แต่การทำ Quiz/ส่งงานจริงยังต้องผูกกับระบบ Quiz/Practical Assessment แยกต่างหาก (ยังไม่เชื่อมกับ Lesson นี้โดยตรง)
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowLessonModal(false)} className="rounded-lg px-3 py-1.5 border border-gray-200 text-xs font-semibold text-ink">ยกเลิก</button>
              <button
                onClick={submitAddLesson}
                disabled={!lessonTitle.trim()}
                className="rounded-lg px-3 py-1.5 bg-teal text-white text-xs font-semibold disabled:opacity-50"
              >
                สร้าง Lesson
              </button>
            </div>
          </div>
        </div>
      )}

      {versionModalFor && (
        <UploadVersionModal
          contentFile={versionModalFor}
          onClose={() => setVersionModalFor(null)}
          onUploaded={() => loadFiles(lessonId)}
        />
      )}
      {historyFor && (
        <FileVersionHistory
          contentFile={historyFor}
          onClose={() => setHistoryFor(null)}
          onChanged={() => loadFiles(lessonId)}
        />
      )}
    </div>
  );
}
