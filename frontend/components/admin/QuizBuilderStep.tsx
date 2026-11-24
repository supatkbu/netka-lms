"use client";

import { useEffect, useState } from "react";
import { Trash2, Copy, Eye, Library } from "lucide-react";
import {
  api, Course, Chapter, Lesson, AdminQuizQuestion, ExamType, ContentLanguage, CourseLevel,
  QuestionType, QuestionDifficulty, QuestionStatus, QuestionBankItem, QuizPublishStatus, CompetencySkill,
} from "@/lib/api";
import { Pill } from "@/components/ui/Pill";

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const EXAM_TYPES: ExamType[] = ["Quiz", "Final Exam", "Pre-test", "Post-test"];
const LANGUAGES: ContentLanguage[] = ["TH", "EN", "TH+EN"];
const LEVELS: CourseLevel[] = ["101", "201", "301", "401", "501"];
const TARGET_AUDIENCES = ["Dev", "Engineer", "Sales", "Presales", "Support"];
const DEFAULT_PRODUCTS = ["NDPP", "NLG", "NSDX", "EnXus", "N-AIOps"];
const QUESTION_TYPES: QuestionType[] = ["Multiple Choice", "True/False", "Scenario"];
const DIFFICULTIES: { value: QuestionDifficulty; label: string }[] = [
  { value: "easy", label: "ง่าย" },
  { value: "medium", label: "กลาง" },
  { value: "hard", label: "ยาก" },
];
const QUESTION_STATUS_LABEL: Record<QuestionStatus, string> = {
  draft: "Draft",
  ready: "Ready",
  need_review: "Need Review",
};
const QUESTION_STATUS_TONE: Record<QuestionStatus, "neutral" | "teal" | "amber"> = {
  draft: "neutral",
  ready: "teal",
  need_review: "amber",
};

function emptyQuestion(): AdminQuizQuestion {
  return {
    questionText: "",
    choices: ["", "", "", ""],
    correctIndex: 0,
    questionType: "Multiple Choice",
    points: 20,
    difficulty: "medium",
    status: "ready",
  };
}

function trueFalseQuestion(): AdminQuizQuestion {
  return {
    questionText: "",
    choices: ["ถูก", "ผิด"],
    correctIndex: 0,
    questionType: "True/False",
    points: 20,
    difficulty: "medium",
    status: "ready",
  };
}

function toggleInArray<T>(arr: T[], value: T): T[] {
  return arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value];
}

export function QuizBuilderStep({
  existingCourses,
  preselectedCourseId,
}: {
  existingCourses: Course[];
  preselectedCourseId?: string;
}) {
  // Section 1 — ผูกข้อสอบกับรายวิชา / บทเรียน
  const [courseId, setCourseId] = useState(preselectedCourseId ?? "");

  // Same hand-off as UploadContentStep — a course just created by the
  // wizard (Section 0) wouldn't otherwise be selectable here without an
  // extra manual step.
  useEffect(() => {
    if (preselectedCourseId) setCourseId(preselectedCourseId);
  }, [preselectedCourseId]);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [chapterId, setChapterId] = useState("");
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [lessonId, setLessonId] = useState("");
  const [examType, setExamType] = useState<ExamType>("Quiz");
  const [language, setLanguage] = useState<ContentLanguage>("TH");

  // Section 2 — ข้อมูลชุดข้อสอบ
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [products, setProducts] = useState<string[]>(DEFAULT_PRODUCTS);
  const [product, setProduct] = useState("");
  // Resolves Question Bank items' skillId (a real FK, competency-skill.entity.ts)
  // to its skill name — every live skill signal (SkillGapService, this quiz's
  // own skillBreakdown) keys by name, not id, so "เลือกจาก Question Bank"
  // must translate on copy or the pulled-in question would silently never
  // match anything downstream.
  const [bankSkills, setBankSkills] = useState<CompetencySkill[]>([]);
  useEffect(() => {
    api.competency.list().then(setBankSkills);
  }, []);
  const [level, setLevel] = useState<CourseLevel | "">("");
  const [targetAudience, setTargetAudience] = useState<string[]>([]);
  const [passScore, setPassScore] = useState(80);
  const [version, setVersion] = useState("v1.0");
  const [ownerUserId, setOwnerUserId] = useState("");
  const [reviewerUserId, setReviewerUserId] = useState("");
  const [timeLimitMinutes, setTimeLimitMinutes] = useState<number | "">("");
  const [maxAttempts, setMaxAttempts] = useState<number | "">("");

  // Section 3 — ตั้งค่าพฤติกรรมการสอบ
  const [randomizeQuestions, setRandomizeQuestions] = useState(false);
  const [shuffleChoices, setShuffleChoices] = useState(false);
  const [showAnswersAfter, setShowAnswersAfter] = useState(false);
  const [showScoreImmediately, setShowScoreImmediately] = useState(true);
  const [keepBestScore, setKeepBestScore] = useState(false);
  const [requireLessonComplete, setRequireLessonComplete] = useState(false);
  const [preventBacktrack, setPreventBacktrack] = useState(false);
  const [protectionLevel, setProtectionLevel] = useState<"off" | "light" | "full">("light");
  const [secondsPerQuestion, setSecondsPerQuestion] = useState<number | "">("");
  // Workflow 29 (การออก Certificate) ขั้นตอน "ตรวจ Manager Approval ถ้ากำหนด"

  // Section 4 — Question Builder
  const [questions, setQuestions] = useState<AdminQuizQuestion[]>([emptyQuestion()]);

  const [loadingExisting, setLoadingExisting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveResult, setSaveResult] = useState<string | null>(null);

  // Workflow 16 ขั้นตอน 12 "Publish Assessment" — quizExists tracks whether
  // this course already has a saved quiz row (publish/unpublish need one to
  // act on; a brand-new, never-saved form has nothing to publish yet).
  const [quizStatus, setQuizStatus] = useState<QuizPublishStatus>("draft");
  const [quizExists, setQuizExists] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishResult, setPublishResult] = useState<string | null>(null);

  // Question Bank picker (ขั้นตอน 7 "เลือกคำถามจาก Question Bank")
  const [showBankPicker, setShowBankPicker] = useState(false);
  const [bankItems, setBankItems] = useState<QuestionBankItem[]>([]);
  const [bankLoading, setBankLoading] = useState(false);
  const [bankSearch, setBankSearch] = useState("");
  const [addedBankIds, setAddedBankIds] = useState<Set<string>>(new Set());

  // Preview (ขั้นตอน 11) — renders the CURRENT, possibly-unsaved form state
  // exactly as a learner would see it. Deliberately client-side only: no API
  // call, no QuizAttempt/draft created, so it never counts toward maxAttempts.
  const [showPreview, setShowPreview] = useState(false);
  const [previewQuestions, setPreviewQuestions] = useState<AdminQuizQuestion[]>([]);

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

  // Loads whatever exam set already exists for the selected course — this
  // is an editor, not a create-only form, so picking a course that already
  // has a quiz should show its real current questions/settings, not a
  // blank slate that would silently overwrite them on save.
  useEffect(() => {
    if (!courseId) return;
    setLoadingExisting(true);
    setAddedBankIds(new Set());
    api.quiz
      .forAdmin(courseId)
      .then((quiz) => {
        if (!quiz) {
          setQuizExists(false);
          setQuizStatus("draft");
          return;
        }
        setQuizExists(true);
        setQuizStatus(quiz.status);
        setChapterId(quiz.chapterId ?? "");
        setLessonId(quiz.lessonId ?? "");
        setExamType(quiz.examType);
        setLanguage(quiz.language);
        setTitle(quiz.title ?? "");
        setDescription(quiz.description ?? "");
        if (quiz.product && !products.includes(quiz.product)) setProducts((p) => [...p, quiz.product!]);
        setProduct(quiz.product ?? "");
        setLevel(quiz.level ?? "");
        setTargetAudience(quiz.targetAudience ?? []);
        setPassScore(quiz.passScore);
        setVersion(quiz.version);
        setOwnerUserId(quiz.ownerUserId ?? "");
        setReviewerUserId(quiz.reviewerUserId ?? "");
        setTimeLimitMinutes(quiz.timeLimitMinutes ?? "");
        setMaxAttempts(quiz.maxAttempts ?? "");
        setRandomizeQuestions(quiz.randomizeQuestions);
        setShuffleChoices(quiz.shuffleChoices);
        setShowAnswersAfter(quiz.showAnswersAfter);
        setShowScoreImmediately(quiz.showScoreImmediately);
        setKeepBestScore(quiz.keepBestScore);
        setRequireLessonComplete(quiz.requireLessonComplete);
        setPreventBacktrack(quiz.preventBacktrack);
        setProtectionLevel(quiz.protectionLevel ?? "light");
        setSecondsPerQuestion(quiz.secondsPerQuestion ?? "");
        setQuestions(quiz.questions.length ? quiz.questions : [emptyQuestion()]);
      })
      .finally(() => setLoadingExisting(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId]);

  const addProduct = () => {
    const name = prompt("เพิ่ม Product ใหม่");
    if (!name) return;
    setProducts((p) => (p.includes(name) ? p : [...p, name]));
    setProduct(name);
  };

  const updateQuestion = (i: number, patch: Partial<AdminQuizQuestion>) => {
    setQuestions((qs) => qs.map((q, idx) => (idx === i ? { ...q, ...patch } : q)));
  };
  const updateChoice = (qIndex: number, cIndex: number, value: string) => {
    setQuestions((qs) =>
      qs.map((q, idx) => (idx === qIndex ? { ...q, choices: q.choices.map((c, ci) => (ci === cIndex ? value : c)) } : q))
    );
  };
  const duplicateQuestion = (i: number) => {
    setQuestions((qs) => {
      const copy = { ...qs[i], choices: [...qs[i].choices] };
      return [...qs.slice(0, i + 1), copy, ...qs.slice(i + 1)];
    });
  };
  const setQuestionType = (i: number, type: QuestionType) => {
    if (type === "True/False") {
      updateQuestion(i, { questionType: type, choices: ["ถูก", "ผิด"], correctIndex: 0 });
    } else if (questions[i].questionType === "True/False") {
      updateQuestion(i, { questionType: type, choices: ["", "", "", ""], correctIndex: 0 });
    } else {
      updateQuestion(i, { questionType: type });
    }
  };

  const totalPoints = questions.reduce((sum, q) => sum + (q.points ?? 1), 0);
  const readyCount = questions.filter((q) => (q.status ?? "ready") === "ready").length;
  const needReviewCount = questions.filter((q) => q.status === "need_review").length;

  const handleSave = async () => {
    if (!courseId) return;
    setSaving(true);
    setSaveResult(null);
    try {
      const validQuestions = questions.filter((q) => q.questionText.trim() && q.choices.every((c) => c.trim()));
      await api.admin.saveQuiz(courseId, {
        passScore,
        questions: validQuestions,
        chapterId: chapterId || undefined,
        lessonId: lessonId || undefined,
        examType,
        language,
        title: title || undefined,
        description: description || undefined,
        product: product || undefined,
        level: level || undefined,
        targetAudience: targetAudience.length ? targetAudience : undefined,
        version,
        ownerUserId: ownerUserId || undefined,
        reviewerUserId: reviewerUserId || undefined,
        randomizeQuestions,
        shuffleChoices,
        timeLimitMinutes: timeLimitMinutes === "" ? undefined : timeLimitMinutes,
        maxAttempts: maxAttempts === "" ? undefined : maxAttempts,
        showAnswersAfter,
        showScoreImmediately,
        keepBestScore,
        requireLessonComplete,
        preventBacktrack,
        protectionLevel,
        secondsPerQuestion: secondsPerQuestion === "" ? null : secondsPerQuestion,
        isScenarioBased: questions.some((q) => q.questionType === "Scenario"),
      });
      setSaveResult(`บันทึกชุดข้อสอบสำเร็จ — ${validQuestions.length} ข้อ`);
      setQuizExists(true);
    } catch (err: any) {
      setSaveResult(`บันทึกไม่สำเร็จ: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    if (!courseId) return;
    setPublishing(true);
    setPublishResult(null);
    try {
      const updated = await api.quiz.publish(courseId);
      setQuizStatus(updated.status);
      setPublishResult("Publish สำเร็จ — ผู้เรียนเห็นชุดข้อสอบนี้แล้ว");
    } catch (err: any) {
      setPublishResult(`Publish ไม่สำเร็จ: ${err.message}`);
    } finally {
      setPublishing(false);
    }
  };

  const handleUnpublish = async () => {
    if (!courseId) return;
    setPublishing(true);
    setPublishResult(null);
    try {
      const updated = await api.quiz.unpublish(courseId);
      setQuizStatus(updated.status);
      setPublishResult("เปลี่ยนสถานะกลับเป็น Draft แล้ว");
    } catch (err: any) {
      setPublishResult(`ไม่สำเร็จ: ${err.message}`);
    } finally {
      setPublishing(false);
    }
  };

  const openBankPicker = () => {
    setShowBankPicker(true);
    setBankLoading(true);
    api.questionBank
      .list({ status: "approved", productId: product || undefined })
      .then(setBankItems)
      .finally(() => setBankLoading(false));
  };

  const addFromBank = (item: QuestionBankItem) => {
    const skillName = bankSkills.find((s) => s.skillId === item.skillId)?.name;
    setQuestions((qs) => [
      ...qs,
      {
        questionText: item.questionText,
        choices: [...item.choices],
        correctIndex: item.correctIndex,
        questionType: item.questionType,
        points: 20,
        difficulty: item.difficulty,
        skill: skillName,
        weight: item.weight,
        tags: item.tags,
        explanation: item.explanation,
        status: "ready",
        sourceQuestionId: item.questionId,
      },
    ]);
    setAddedBankIds((prev) => new Set(prev).add(item.questionId));
  };

  const filteredBankItems = bankItems.filter((it) => {
    const q = bankSearch.trim().toLowerCase();
    if (!q) return true;
    return it.questionText.toLowerCase().includes(q) || it.questionCode.toLowerCase().includes(q);
  });

  const openPreview = () => {
    const ready = questions.filter((q) => (q.status ?? "ready") !== "draft" && q.status !== "need_review");
    const ordered = randomizeQuestions ? shuffleArray(ready) : ready;
    const withShuffledChoices = ordered.map((q) =>
      shuffleChoices ? { ...q, choices: shuffleArray(q.choices) } : q
    );
    setPreviewQuestions(withShuffledChoices);
    setShowPreview(true);
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Section 1: เลือกบริบทข้อสอบ */}
      <div>
        <div className="text-[12.5px] font-bold text-ink mb-2">1. เลือกบริบทข้อสอบ</div>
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
            <label className="text-[10.5px] text-muted block mb-1">Chapter (ไม่บังคับ — ใช้จัดกลุ่มแสดงผลเท่านั้น)</label>
            <select
              value={chapterId}
              onChange={(e) => setChapterId(e.target.value)}
              disabled={!courseId}
              className="rounded-lg border border-gray-200 px-2 py-2 text-[12.5px] w-full disabled:opacity-50"
            >
              <option value="">— เลือก Chapter —</option>
              {chapters.map((c) => (
                <option key={c.chapterId} value={c.chapterId}>
                  {c.title}
                </option>
              ))}
            </select>
            {courseId && chapters.length === 0 && (
              <div className="text-[10.5px] text-amber mt-1">ยังไม่มี Chapter — สร้างที่ขั้นตอน &quot;อัปโหลดเนื้อหา&quot; ก่อน</div>
            )}
          </div>
          <div>
            <label className="text-[10.5px] text-muted block mb-1">Lesson (ไม่บังคับ)</label>
            <select
              value={lessonId}
              onChange={(e) => setLessonId(e.target.value)}
              disabled={!chapterId}
              className="rounded-lg border border-gray-200 px-2 py-2 text-[12.5px] w-full disabled:opacity-50"
            >
              <option value="">— เลือก Lesson —</option>
              {lessons.map((l) => (
                <option key={l.lessonId} value={l.lessonId}>
                  {l.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[10.5px] text-muted block mb-1">ประเภทข้อสอบ</label>
            <select
              value={examType}
              onChange={(e) => setExamType(e.target.value as ExamType)}
              className="rounded-lg border border-gray-200 px-2 py-2 text-[12.5px] w-full"
            >
              {EXAM_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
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
        {!courseId && <div className="text-[11px] text-muted mt-2">เลือกรายวิชาก่อนจึงจะตั้งค่าและสร้างคำถามได้</div>}
        {loadingExisting && <div className="text-[11px] text-muted mt-2">กำลังโหลดชุดข้อสอบเดิม (ถ้ามี)...</div>}
      </div>

      {/* สถานะ Publish — ขั้นตอน 12 "Publish Assessment" ของ Workflow 16 */}
      {courseId && quizExists && (
        <div className="rounded-xl border border-gray-200 p-3 flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-muted">สถานะชุดข้อสอบ:</span>
            <Pill tone={quizStatus === "published" ? "teal" : "amber"}>
              {quizStatus === "published" ? "Published" : "Draft"}
            </Pill>
          </div>
          <div className="flex items-center gap-2">
            {publishResult && <span className="text-[11px] text-muted">{publishResult}</span>}
            {quizStatus === "published" ? (
              <button
                onClick={handleUnpublish}
                disabled={publishing}
                className="rounded-lg px-3 py-1.5 border border-amber text-amber text-[11.5px] font-bold disabled:opacity-50"
              >
                {publishing ? "กำลังทำงาน..." : "กลับเป็น Draft"}
              </button>
            ) : (
              <button
                onClick={handlePublish}
                disabled={publishing}
                className="rounded-lg px-3 py-1.5 bg-teal text-white text-[11.5px] font-bold disabled:opacity-50"
              >
                {publishing ? "กำลัง Publish..." : "Publish Assessment"}
              </button>
            )}
          </div>
        </div>
      )}

      {courseId && (
        <>
          {/* Section 2: ข้อมูลชุดข้อสอบ */}
          <div>
            <div className="text-[12.5px] font-bold text-ink mb-2">2. ข้อมูลชุดข้อสอบ</div>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="text-[10.5px] text-muted block mb-1">ชื่อชุดข้อสอบ *</label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="เช่น NDPP 101 Final Exam"
                  className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
                />
              </div>
              <div>
                <label className="text-[10.5px] text-muted block mb-1">Version</label>
                <input
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                  className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
                />
              </div>
              <div className="col-span-3">
                <label className="text-[10.5px] text-muted block mb-1">คำอธิบาย</label>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
                />
              </div>
              <div>
                <label className="text-[10.5px] text-muted block mb-1">Product</label>
                <div className="flex gap-1">
                  <select
                    value={product}
                    onChange={(e) => setProduct(e.target.value)}
                    className="rounded-lg border border-gray-200 px-2 py-2 text-[13px] w-full"
                  >
                    <option value="">— เลือก Product —</option>
                    {products.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                  <button onClick={addProduct} className="rounded-lg border border-gray-200 px-2 text-[13px] font-bold text-teal">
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
                <label className="text-[10.5px] text-muted block mb-1">เกณฑ์ผ่าน (%)</label>
                <input
                  type="number"
                  value={passScore}
                  onChange={(e) => setPassScore(Number(e.target.value))}
                  className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
                />
              </div>
              <div className="col-span-3">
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
                <label className="text-[10.5px] text-muted block mb-1">เวลาทำข้อสอบ (นาที)</label>
                <input
                  type="number"
                  min={0}
                  value={timeLimitMinutes}
                  onChange={(e) => setTimeLimitMinutes(e.target.value === "" ? "" : Number(e.target.value))}
                  placeholder="ไม่จำกัด"
                  className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
                />
              </div>
              <div>
                <label className="text-[10.5px] text-muted block mb-1">ทำซ้ำได้กี่ครั้ง</label>
                <input
                  type="number"
                  min={0}
                  value={maxAttempts}
                  onChange={(e) => setMaxAttempts(e.target.value === "" ? "" : Number(e.target.value))}
                  placeholder="ไม่จำกัด"
                  className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
                />
              </div>
              <div>
                <label className="text-[10.5px] text-muted block mb-1">เจ้าของข้อสอบ</label>
                <input
                  value={ownerUserId}
                  onChange={(e) => setOwnerUserId(e.target.value)}
                  className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
                />
              </div>
              <div className="col-span-2">
                <label className="text-[10.5px] text-muted block mb-1">ผู้ตรวจสอบ</label>
                <input
                  value={reviewerUserId}
                  onChange={(e) => setReviewerUserId(e.target.value)}
                  className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
                />
              </div>
            </div>
          </div>

          {/* Section 3: ตั้งค่าพฤติกรรมการสอบ */}
          <div>
            <div className="text-[12.5px] font-bold text-ink mb-2">3. ตั้งค่าพฤติกรรมการสอบ</div>
            <div className="flex gap-2 flex-wrap">
              <button onClick={() => setRandomizeQuestions((v) => !v)}>
                <Pill tone={randomizeQuestions ? "teal" : "neutral"}>สุ่มลำดับคำถาม: {randomizeQuestions ? "เปิด" : "ปิด"}</Pill>
              </button>
              <button onClick={() => setShuffleChoices((v) => !v)}>
                <Pill tone={shuffleChoices ? "teal" : "neutral"}>สุ่มลำดับตัวเลือก: {shuffleChoices ? "เปิด" : "ปิด"}</Pill>
              </button>
              <button onClick={() => setShowAnswersAfter((v) => !v)}>
                <Pill tone={showAnswersAfter ? "teal" : "neutral"}>แสดงเฉลยหลังสอบ: {showAnswersAfter ? "แสดง" : "ไม่แสดง"}</Pill>
              </button>
              <button onClick={() => setShowScoreImmediately((v) => !v)}>
                <Pill tone={showScoreImmediately ? "teal" : "neutral"}>แสดงคะแนนทันที: {showScoreImmediately ? "ใช่" : "ไม่"}</Pill>
              </button>
              <button onClick={() => setKeepBestScore((v) => !v)}>
                <Pill tone={keepBestScore ? "teal" : "neutral"}>เก็บคะแนน: {keepBestScore ? "ครั้งที่ดีที่สุด" : "ครั้งล่าสุด"}</Pill>
              </button>
              <button onClick={() => setRequireLessonComplete((v) => !v)}>
                <Pill tone={requireLessonComplete ? "amber" : "neutral"}>ต้องเรียนบทเรียนก่อนสอบ: {requireLessonComplete ? "ต้อง" : "ไม่ต้อง"}</Pill>
              </button>
              <button onClick={() => setPreventBacktrack((v) => !v)}>
                <Pill tone={preventBacktrack ? "amber" : "neutral"}>ป้องกันย้อนกลับแก้คำตอบ: {preventBacktrack ? "ป้องกัน" : "ไม่ป้องกัน"}</Pill>
              </button>
              <Pill tone="teal">ออก Certificate หลังแอดมินอนุมัติ</Pill>
            </div>
            <div className="mt-3">
              <label className="text-[10.5px] text-muted block mb-1">การป้องกันการทุจริตระหว่างสอบ</label>
              <select
                value={protectionLevel}
                onChange={(e) => setProtectionLevel(e.target.value as "off" | "light" | "full")}
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full md:w-96"
              >
                <option value="off">ปิด — ไม่มีการป้องกัน</option>
                <option value="light">มาตรฐาน — ลายน้ำ บล็อกคัดลอก/พิมพ์ และบันทึกเหตุการณ์</option>
                <option value="full">เข้มงวด — ทีละข้อ ย้อนกลับไม่ได้ เต็มจอ และตรวจหลายจอ</option>
              </select>
              {protectionLevel === "full" && (
                <div className="mt-2">
                  <label className="text-[10.5px] text-muted block mb-1">เวลาต่อข้อ (วินาที) — ใช้เฉพาะแบบเข้มงวด</label>
                  <input
                    type="number"
                    min={5}
                    value={secondsPerQuestion}
                    onChange={(e) => setSecondsPerQuestion(e.target.value === "" ? "" : Number(e.target.value))}
                    placeholder="ไม่จำกัดเวลาต่อข้อ"
                    className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full md:w-96"
                  />
                  <div className="text-[10.5px] text-muted mt-1">หมดเวลาข้อไหน ระบบข้ามไปข้อถัดไปโดยไม่ตอบข้อนั้น เว้นว่างถ้าไม่ต้องการจำกัด</div>
                </div>
              )}
              <div className="text-[10.5px] text-muted mt-1">ข้อสอบ PDPA ประจำปีถูกปิดการป้องกันเสมอ ไม่ว่าตั้งค่านี้เป็นอะไร</div>
            </div>
            <div className="text-[10.5px] text-muted mt-2">
              &quot;ต้องเรียนบทเรียนก่อนสอบ&quot; บันทึกจริงแต่ยังไม่บังคับใช้ เพราะยังไม่มีระบบติดตามความคืบหน้าของ Lesson Player
            </div>
          </div>

          {/* Section 4: Question Builder */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="text-[12.5px] font-bold text-ink">4. Question Builder</div>
              <div className="flex gap-2 items-center flex-wrap">
                <button
                  onClick={openPreview}
                  disabled={!questions.some((q) => q.questionText.trim())}
                  className="rounded-lg px-3 py-1.5 border border-gray-200 text-ink text-[11px] font-bold flex items-center gap-1 disabled:opacity-50"
                >
                  <Eye size={13} /> Preview
                </button>
                <div className="rounded-lg px-3 py-1.5 bg-tealbg text-teal text-[11px] font-bold">
                  จำนวนคำถามทั้งหมด <span className="text-[14px]">{questions.length}</span>
                </div>
                <div className="rounded-lg px-3 py-1.5 bg-amberbg text-amber text-[11px] font-bold">
                  คะแนนรวม <span className="text-[14px]">{totalPoints}</span>
                </div>
                <div className="rounded-lg px-3 py-1.5" style={{ background: "rgb(var(--c-okbg))", color: "rgb(var(--c-ok))" }}>
                  <span className="text-[11px] font-bold">พร้อมใช้งาน </span>
                  <span className="text-[14px] font-bold">{readyCount}</span>
                </div>
                {needReviewCount > 0 && (
                  <div className="rounded-lg px-3 py-1.5 bg-redbg text-red text-[11px] font-bold">
                    รอตรวจสอบ <span className="text-[14px]">{needReviewCount}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-4">
              {questions.map((q, qi) => (
                <div key={qi} className="rounded-xl border border-gray-200 p-4 flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-ink">คำถามข้อที่ {qi + 1}</label>
                    <div className="flex items-center gap-2">
                      <button onClick={() => duplicateQuestion(qi)} title="Duplicate" aria-label={`ทำสำเนาคำถามข้อที่ ${qi + 1}`}>
                        <Copy size={13} className="text-muted" />
                      </button>
                      {questions.length > 1 && (
                        <button onClick={() => setQuestions((qs) => qs.filter((_, i) => i !== qi))} title="Delete" aria-label={`ลบคำถามข้อที่ ${qi + 1}`}>
                          <Trash2 size={13} className="text-red" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-5 gap-2">
                    <select
                      value={q.questionType ?? "Multiple Choice"}
                      onChange={(e) => setQuestionType(qi, e.target.value as QuestionType)}
                      className="rounded-lg border border-gray-200 px-2 py-1.5 text-[12px]"
                    >
                      {QUESTION_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      value={q.points ?? 1}
                      onChange={(e) => updateQuestion(qi, { points: Number(e.target.value) })}
                      placeholder="คะแนน"
                      className="rounded-lg border border-gray-200 px-2 py-1.5 text-[12px]"
                    />
                    <select
                      value={q.difficulty ?? "medium"}
                      onChange={(e) => updateQuestion(qi, { difficulty: e.target.value as QuestionDifficulty })}
                      className="rounded-lg border border-gray-200 px-2 py-1.5 text-[12px]"
                    >
                      {DIFFICULTIES.map((d) => (
                        <option key={d.value} value={d.value}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                    <input
                      value={q.skill ?? ""}
                      onChange={(e) => updateQuestion(qi, { skill: e.target.value })}
                      placeholder="Skill ที่วัด"
                      className="rounded-lg border border-gray-200 px-2 py-1.5 text-[12px]"
                    />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={q.weight ?? ""}
                      onChange={(e) => updateQuestion(qi, { weight: e.target.value === "" ? undefined : Number(e.target.value) })}
                      placeholder="Weight"
                      title="น้ำหนักที่ข้อนี้นับเข้า Skill (default = คะแนน)"
                      className="rounded-lg border border-gray-200 px-2 py-1.5 text-[12px]"
                    />
                  </div>

                  <input
                    value={q.questionText}
                    onChange={(e) => updateQuestion(qi, { questionText: e.target.value })}
                    placeholder="พิมพ์คำถาม"
                    className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                  />
                  {q.choices.map((choice, ci) => (
                    <div key={ci} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name={`correct-${qi}`}
                        checked={q.correctIndex === ci}
                        onChange={() => updateQuestion(qi, { correctIndex: ci })}
                      />
                      <input
                        value={choice}
                        disabled={q.questionType === "True/False"}
                        onChange={(e) => updateChoice(qi, ci, e.target.value)}
                        placeholder={`ตัวเลือกที่ ${ci + 1}`}
                        className="flex-1 rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px] disabled:opacity-60"
                      />
                    </div>
                  ))}
                  <div className="text-[10.5px] text-muted">เลือกวงกลมหน้าตัวเลือกที่ถูกต้อง</div>

                  <input
                    value={q.tags?.join(", ") ?? ""}
                    onChange={(e) =>
                      updateQuestion(qi, { tags: e.target.value.split(",").map((t) => t.trim()).filter(Boolean) })
                    }
                    placeholder="Tag (คั่นด้วย ,)"
                    className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12px]"
                  />
                  <textarea
                    value={q.explanation ?? ""}
                    onChange={(e) => updateQuestion(qi, { explanation: e.target.value })}
                    placeholder="คำอธิบายเฉลย"
                    className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12px]"
                    rows={2}
                  />
                  <div className="flex items-center gap-2">
                    <span className="text-[10.5px] text-muted">สถานะคำถาม:</span>
                    {(Object.keys(QUESTION_STATUS_LABEL) as QuestionStatus[]).map((s) => (
                      <button key={s} onClick={() => updateQuestion(qi, { status: s })}>
                        <Pill tone={(q.status ?? "ready") === s ? QUESTION_STATUS_TONE[s] : "neutral"}>
                          {QUESTION_STATUS_LABEL[s]}
                        </Pill>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div className="flex gap-2">
                <button
                  onClick={() => setQuestions((qs) => [...qs, emptyQuestion()])}
                  className="rounded-lg px-3 py-1.5 bg-tealbg text-teal text-xs font-semibold"
                >
                  + เพิ่มคำถาม (ปรนัย)
                </button>
                <button
                  onClick={() => setQuestions((qs) => [...qs, trueFalseQuestion()])}
                  className="rounded-lg px-3 py-1.5 bg-tealbg text-teal text-xs font-semibold"
                >
                  + เพิ่มคำถามถูก/ผิด
                </button>
                <button
                  onClick={openBankPicker}
                  className="rounded-lg px-3 py-1.5 bg-amberbg text-amber text-xs font-semibold flex items-center gap-1"
                >
                  <Library size={13} /> เลือกจาก Question Bank
                </button>
              </div>
            </div>
          </div>

          {saveResult && <div className="text-[12px] text-muted">{saveResult}</div>}

          <div className="flex justify-end">
            <button
              onClick={handleSave}
              disabled={saving || !title.trim() || !questions.some((q) => q.questionText.trim())}
              className="rounded-lg px-4 py-2 bg-teal text-white text-[12.5px] font-bold disabled:opacity-50"
            >
              {saving ? "กำลังบันทึก..." : "บันทึกชุดข้อสอบ"}
            </button>
          </div>
        </>
      )}

      {/* Question Bank picker — ขั้นตอน 7 "เลือกคำถามจาก Question Bank" */}
      {showBankPicker && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setShowBankPicker(false)}
        >
          <div
            className="bg-white rounded-xl w-full max-w-2xl max-h-[80vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-gray-200 flex items-center justify-between">
              <div className="text-[13px] font-bold text-ink">
                เลือกคำถามจาก Question Bank {product && `— Product: ${product}`}
              </div>
              <button onClick={() => setShowBankPicker(false)} className="text-muted text-[13px]">
                ปิด
              </button>
            </div>
            <div className="p-3 border-b border-gray-200">
              <input
                value={bankSearch}
                onChange={(e) => setBankSearch(e.target.value)}
                placeholder="ค้นหาคำถาม / Question Code"
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
              />
            </div>
            <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2">
              {bankLoading && <div className="text-[12px] text-muted">กำลังโหลด...</div>}
              {!bankLoading && filteredBankItems.length === 0 && (
                <div className="text-[12px] text-muted">
                  ไม่พบคำถามที่อนุมัติแล้วใน Question Bank{product ? ` สำหรับ Product "${product}"` : ""}
                </div>
              )}
              {filteredBankItems.map((item) => (
                <div
                  key={item.questionId}
                  className="rounded-lg border border-gray-200 p-3 flex items-start justify-between gap-3"
                >
                  <div className="flex-1">
                    <div className="text-[11px] text-muted mb-1">
                      {item.questionCode} · {item.productId} · {item.difficulty}
                    </div>
                    <div className="text-[13px] text-ink">{item.questionText}</div>
                  </div>
                  <button
                    onClick={() => addFromBank(item)}
                    disabled={addedBankIds.has(item.questionId)}
                    className="rounded-lg px-3 py-1.5 bg-tealbg text-teal text-[11px] font-bold disabled:opacity-50 whitespace-nowrap"
                  >
                    {addedBankIds.has(item.questionId) ? "เพิ่มแล้ว" : "+ เพิ่ม"}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Preview — ขั้นตอน 11 "Preview" ของ Workflow 16. ล้วนเป็นข้อมูลจาก
          ฟอร์มปัจจุบัน (แม้ยังไม่บันทึก) ไม่มีการเรียก API หรือสร้าง
          QuizAttempt ใด ๆ จึงไม่นับเป็นการทำข้อสอบจริง */}
      {showPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setShowPreview(false)}
        >
          <div
            className="bg-white rounded-xl w-full max-w-2xl max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-gray-200 flex items-center justify-between">
              <div>
                <div className="text-[13px] font-bold text-ink">{title || "(ยังไม่ตั้งชื่อชุดข้อสอบ)"}</div>
                <div className="text-[11px] text-muted mt-0.5">
                  Preview มุมมองผู้เรียน — ยังไม่ได้บันทึก และไม่นับเป็นการทำข้อสอบจริง
                </div>
              </div>
              <button onClick={() => setShowPreview(false)} className="text-muted text-[13px]">
                ปิด Preview
              </button>
            </div>
            <div className="p-3 border-b border-gray-200 flex gap-2 flex-wrap">
              <Pill tone="neutral">{examType}</Pill>
              <Pill tone="neutral">เกณฑ์ผ่าน {passScore}%</Pill>
              <Pill tone="neutral">{timeLimitMinutes ? `เวลา ${timeLimitMinutes} นาที` : "ไม่จำกัดเวลา"}</Pill>
              <Pill tone="neutral">{maxAttempts ? `ทำได้ ${maxAttempts} ครั้ง` : "ทำได้ไม่จำกัดครั้ง"}</Pill>
            </div>
            <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
              {previewQuestions.length === 0 && (
                <div className="text-[12px] text-muted">
                  ยังไม่มีคำถามสถานะ &quot;พร้อมใช้งาน&quot; ให้แสดง — คำถาม Draft/Need Review จะไม่ถูกแสดงในมุมมองนี้เช่นเดียวกับที่ผู้เรียนจะเห็นจริง
                </div>
              )}
              {previewQuestions.map((q, i) => (
                <div key={i} className="rounded-xl border border-gray-200 p-3">
                  <div className="text-[13px] text-ink font-semibold mb-2">
                    {i + 1}. {q.questionText}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {q.choices.map((c, ci) => (
                      <label key={ci} className="flex items-center gap-2 text-[12.5px] text-ink">
                        <input type="radio" disabled />
                        {c}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
