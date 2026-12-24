// lib/api.ts
// Thin fetch wrapper to talk to the NestJS backend (proxied via /api/* in next.config.js)

import { getAccessToken, invalidateAccessToken } from "@/lib/session-token";
import { prioritizePdpaExam } from "./pdpaExamCourse";

const BASE = "/api";

// NestJS's standard error shape is {statusCode, message, error} — message is
// a human string for most errors, or an array of strings for class-validator
// failures. Every caller across the app renders err.message directly, so
// surfacing just this (instead of the whole raw "API /path failed: 400
// {...}" response) is what turns e.g. the quiz page's "ใช้สิทธิ์ทำแบบทดสอบครบ
// 1 ครั้งแล้ว" error from a JSON-looking dump into a clean message.
function parseErrorMessage(body: string): string {
  try {
    const parsed = JSON.parse(body);
    if (parsed?.message) return Array.isArray(parsed.message) ? parsed.message.join(", ") : parsed.message;
  } catch {
    // Body wasn't JSON (e.g. a proxy/500 HTML page) — fall back to raw text.
  }
  return body;
}

// Discussion's rule-4 secret-pattern rejection (see
// DiscussionTopicService.create / DiscussionReplyService.create) throws a
// BadRequestException whose body carries a real `warnings: string[]`
// alongside `message` — surfaced here as a property on the thrown Error so
// the new-topic/reply forms can render the specific matched patterns instead
// of just the generic "พบข้อมูลที่อาจเป็นความลับ" message.
function parseErrorWarnings(body: string): string[] | undefined {
  try {
    const parsed = JSON.parse(body);
    return Array.isArray(parsed?.warnings) ? parsed.warnings : undefined;
  } catch {
    return undefined;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  // Attach the Keycloak access token from the NextAuth session, so the
  // NestJS backend can verify it (see backend/src/auth/keycloak.guard.ts).
  const accessToken = await getAccessToken();

  const res = await fetch(`${BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(options.headers || {}),
    },
    ...options,
  });

  if (!res.ok) {
    if (res.status === 401) invalidateAccessToken();
    const body = await res.text();
    const err = new Error(parseErrorMessage(body)) as Error & { warnings?: string[] };
    const warnings = parseErrorWarnings(body);
    if (warnings) err.warnings = warnings;
    throw err;
  }
  // Several routes are typed request<void>() because their service method
  // returns Promise<void> (e.g. markChapterComplete, markPassed/markFailed)
  // — Nest sends those with an empty body, and res.json() throws "Unexpected
  // end of JSON input" on an empty body. That threw past every caller's
  // try/finally with no catch, so e.g. the Lesson Player's "mark chapter
  // complete" button silently ate the error: the backend call had already
  // succeeded, but the button never showed it and the UI never advanced.
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

// Every route requires a Bearer token (see backend/src/auth/keycloak.guard.ts),
// but a plain `<a href>`/`target="_blank"` navigation can't attach a custom
// header — that made certificate PDFs 401 the moment anyone actually clicked
// the download link instead of calling this file's `request()`. Fetching the
// PDF as a blob here (same auth attachment as `request`) and handing back an
// object URL lets the caller open/download it after the fact.
async function requestBlob(path: string): Promise<Blob> {
  const accessToken = await getAccessToken();

  const res = await fetch(`${BASE}${path}`, {
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(parseErrorMessage(body));
  }
  return res.blob();
}

// For file uploads — deliberately does NOT set Content-Type, letting the
// browser generate the multipart boundary itself; setting it manually here
// would omit the boundary parameter and the backend's FileInterceptor
// wouldn't be able to parse the body at all.
async function requestForm<T>(path: string, form: FormData, method: string = "POST"): Promise<T> {
  const accessToken = await getAccessToken();

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    body: form,
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(parseErrorMessage(body));
  }
  // Same empty-body fix as request() above.
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

// ---- Types matching the ER Diagram / API Spec ----

// 5-tier level: 101 Foundation -> 201 Practitioner -> 301 Specialist -> 401 Professional -> 501 Expert
export type CourseLevel = "101" | "201" | "301" | "401" | "501";

// Authoring workflow status (Admin dashboard, Section 1/8 of the plan).
export type CourseStatus = "draft" | "review" | "ready" | "published" | "needs_revision";
export type CourseCategory = "Product" | "Technical" | "Sales" | "Support" | "Management";
export type LearningFormat = "Video" | "Document" | "Workshop" | "Quiz" | "Project";

export interface Course {
  courseId: string;
  code: string; // e.g. "NDPP101"
  title: string;
  titleTh?: string;
  startDate?: string;
  endDate?: string;
  level: CourseLevel;
  hours: number;
  // Sum of the course's lesson durations in minutes (server-computed); the
  // source of truth for displayed study time, see lib/course-summary.ts.
  lessonMinutes?: number;
  // true = เคยเผยแพร่แล้วถูกกด "หยุดเผยแพร่" — เผยแพร่คืนได้ด้วยปุ่มเดียว (admin list)
  paused?: boolean;
  tag: string;
  passScore: number;
  prerequisiteCourseId?: string;
  prerequisites?: Array<{ courseId: string; code?: string; title?: string; satisfied: boolean }>;
  locked?: boolean;
  lockReason?: string;
  prerequisiteCourseCode?: string;
  prerequisiteCourseTitle?: string;
  status: CourseStatus;
  category?: CourseCategory;
  targetAudience?: string[];
  durationUnit: "hours" | "days";
  formats?: LearningFormat[];
  ownerUserId?: string;
  reviewerUserId?: string;
  version: string;
  skillTags?: string[];
  createdAt?: string;
  updatedAt?: string;
  reviewChecklist?: Record<string, boolean>;
  reviewComment?: string;
  reviewStatus: ReviewStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  visibility: CourseVisibility;
  visibleDepartments?: string[];
  origin: CourseOrigin;
  provider?: string;
  externalUrl?: string;
  topics?: string[];
  description?: string;
  learningTrack?: string;
  objectives?: string;
  learningOutcome?: string;
}

export type CourseVisibility = "public" | "department";

// Netka-authored curriculum vs. curated third-party material (Docker,
// Elasticsearch, Accounting, PM/PMO, ...) — see backend course-meta.entity.ts.
export type CourseOrigin = "internal" | "external";

// ---- ปฏิบัติจริง (hands-on assessment) — mirrors backend/src/practical ----
export interface PracticalRubricItem {
  criterion: string;
  maxPoints: number;
}

export interface PracticalAssessment {
  assessmentId: string;
  courseId: string;
  title: string;
  instructions: string;
  deliverables: string;
  passCriteria?: string;
  expectedResult?: string;
  maxScore: number;
  rubric?: PracticalRubricItem[] | null;
  isRequired: boolean;
  isPublished: boolean;
  publishedAt?: string;
  sortOrder: number;
  createdBy?: string;
  createdAt: string;
  // Workflow 21 ("การคำนวณ Skill Gap") — skill names (ชื่อเดียวกับ
  // CourseMeta.skillTags) ที่งานปฏิบัตินี้ผูกไว้ ใช้ป้อนคะแนนที่ตรวจแล้วเข้าสูตร
  // คำนวณ skill gap ของผู้เรียน
  skillTags?: string[];
}

export type PracticalAttemptStatus = "submitted" | "passed" | "failed";

export interface PracticalRubricScore {
  criterion: string;
  points: number;
  maxPoints: number;
}

export interface PracticalAttempt {
  attemptId: string;
  assessmentId: string;
  courseId: string;
  userId: string;
  userDisplayName?: string;
  submissionText?: string;
  submissionLink?: string;
  status: PracticalAttemptStatus;
  score?: number | null;
  rubricScores?: PracticalRubricScore[] | null;
  reviewerComment?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  submittedAt: string;
}

export interface PracticalAttemptAttachment {
  attachmentId: string;
  attemptId: string;
  fileName: string;
  mimeType?: string;
  fileSizeBytes?: number;
  uploadedBy: string;
  createdAt: string;
}

export interface PracticalScoreSummary {
  assessmentId: string;
  title: string;
  maxScore: number;
  bestScore: number | null;
  status: PracticalAttemptStatus | null;
}

// Mirrors backend/src/department/departments.ts — keep both in sync (see
// DEPARTMENT_COURSE_GAP_ANALYSIS.md section 6.1 for the org-chart mapping).
export type Department =
  | "Marketing"
  | "Solution"
  | "Sales&Business"
  | "Project Delivery"
  | "Research & Development"
  | "Professional Service"
  | "Accounting"
  | "Finance & Budgeting"
  | "Governance"
  | "Sustainability";

// Runtime list mirroring the type above — used by the "มอบหมายรายวิชา"
// (Workflow 22) department dropdown, which previously had no dropdown at
// all (a free-text input that silently matched nobody on a typo). Replaced
// wholesale with the org chart's 10 top-level departments (see
// backend/src/department/departments.ts for the migration note).
export const DEPARTMENTS: Department[] = [
  "Marketing", "Solution", "Sales&Business", "Project Delivery", "Research & Development",
  "Professional Service", "Accounting", "Finance & Budgeting", "Governance", "Sustainability",
];

// ---- Content Review ("ตรวจสอบเนื้อหา" step) ----

export type ReviewStatus = "pending" | "passed" | "needs_minor_fix" | "needs_fix" | "rejected";

export interface ContentReviewChecklistItem {
  key: string;
  label: string;
}

export interface ContentReviewGroup {
  title: string;
  items: ContentReviewChecklistItem[];
}

// Mirrors the four groups from the L&D-provided Content Review mockup.
// Purely a self-attestation checklist — an admin ticking "วิดีโอเปิดได้"
// isn't independently verified by the system, same honesty convention as
// every other "captured but not enforced" field this session.
export const CONTENT_REVIEW_CHECKLIST: ContentReviewGroup[] = [
  {
    title: "ความครบถ้วนของเนื้อหา",
    items: [
      { key: "title_ok", label: "ชื่อรายวิชาถูกต้อง" },
      { key: "desc_ok", label: "คำอธิบายรายวิชาชัดเจน" },
      { key: "objectives_ok", label: "วัตถุประสงค์การเรียนรู้ครบถ้วน" },
      { key: "audience_ok", label: "ระบุผู้เรียนเป้าหมายแล้ว" },
      { key: "lessons_ok", label: "มีบทเรียนครบตามโครงสร้าง" },
      { key: "docs_ok", label: "มีเอกสารหรือไฟล์ประกอบครบ" },
    ],
  },
  {
    title: "ความถูกต้องของเนื้อหา",
    items: [
      { key: "product_info_ok", label: "ข้อมูล Product ถูกต้อง" },
      { key: "workflow_ok", label: "Feature / Workflow ตรงกับระบบจริง" },
      { key: "terms_ok", label: "คำศัพท์เทคนิคถูกต้อง" },
      { key: "no_outdated_info", label: "ไม่มีข้อมูลเก่าหรือข้อมูลที่เลิกใช้แล้ว" },
      { key: "product_owner_reviewed", label: "ผ่านการตรวจจากเจ้าของ Product แล้ว" },
    ],
  },
  {
    title: "คุณภาพสื่อการเรียน",
    items: [
      { key: "video_plays", label: "วิดีโอเปิดได้" },
      { key: "audio_clear", label: "เสียงชัดเจน" },
      { key: "images_ok", label: "ภาพไม่แตก" },
      { key: "docs_downloadable", label: "เอกสารดาวน์โหลดได้" },
      { key: "links_work", label: "ลิงก์ภายนอกใช้งานได้" },
      { key: "files_intact", label: "ไฟล์ไม่เสียหาย" },
    ],
  },
  {
    title: "แบบทดสอบและการประเมิน",
    items: [
      { key: "quiz_exists", label: "มีแบบทดสอบท้ายบท / ท้ายรายวิชา" },
      { key: "questions_match_content", label: "คำถามตรงกับเนื้อหาที่เรียน" },
      { key: "answers_correct", label: "เฉลยถูกต้อง" },
      { key: "pass_score_set", label: "ตั้งคะแนนผ่านขั้นต่ำแล้ว" },
      { key: "retake_configured", label: "กำหนดจำนวนครั้งที่สอบซ้ำได้" },
      { key: "scoring_saves_correctly", label: "ระบบบันทึกคะแนนได้ถูกต้อง" },
    ],
  },
  // Workflow 30 ("Content Review") ขั้นตอน "ตรวจ Technical" — เดิมระบบมีแค่
  // 4 กลุ่มด้านบน ไม่มีกลุ่มนี้เลย
  {
    title: "ตรวจ Technical",
    items: [
      { key: "tech_desktop_ok", label: "แสดงผลถูกต้องบน Desktop" },
      { key: "tech_mobile_ok", label: "แสดงผลถูกต้องบนมือถือ/แท็บเล็ต" },
      { key: "tech_no_console_error", label: "ไม่มี error ในหน้าเรียน" },
      { key: "tech_load_speed_ok", label: "วิดีโอ/เอกสารโหลดเร็วพอสมควร" },
      { key: "tech_browser_compat", label: "ใช้งานได้ปกติบน browser หลัก (Chrome/Edge/Safari)" },
    ],
  },
  // Workflow 30 ขั้นตอน "ตรวจ Legal หากเกี่ยวข้อง" — ตั้งใจให้ข้าม/ไม่นับ
  // กลุ่มนี้ได้เมื่อ "ไม่เกี่ยวข้อง" (ดู legal_not_applicable) ต่างจาก 5 กลุ่ม
  // อื่นที่ต้องตรวจครบเสมอ
  {
    title: "ตรวจ Legal (หากเกี่ยวข้อง)",
    items: [
      { key: "legal_not_applicable", label: "รายวิชานี้ไม่เกี่ยวข้องกับประเด็นกฎหมาย (ข้ามการตรวจกลุ่มนี้)" },
      { key: "legal_no_copyright_issue", label: "ไม่มีเนื้อหาละเมิดลิขสิทธิ์/เครื่องหมายการค้า" },
      { key: "legal_sources_cited", label: "ข้อมูลอ้างอิงมีแหล่งที่มาชัดเจน" },
      { key: "legal_no_confidential_data", label: "ไม่มีข้อมูลส่วนบุคคล/ความลับที่ไม่ควรเปิดเผย" },
    ],
  },
];

export const REVIEW_STATUS_META: Record<ReviewStatus, { label: string; tone: "neutral" | "teal" | "amber" | "red" }> = {
  pending: { label: "รอตรวจสอบ", tone: "neutral" },
  passed: { label: "ผ่านการตรวจสอบ", tone: "teal" },
  needs_minor_fix: { label: "ต้องแก้ไขเล็กน้อย", tone: "amber" },
  needs_fix: { label: "ต้องแก้ไขก่อนเผยแพร่", tone: "amber" },
  rejected: { label: "ไม่อนุมัติ", tone: "red" },
};

// Workflow 30 ("Content Review") — หนึ่งแถวต่อหนึ่งรอบการตรวจจริง (มีประวัติ
// ย้อนหลังทุกรอบ, ต่างจาก reviewChecklist/reviewComment/reviewStatus เดิมบน
// Course ที่เป็น field เดียวถูกเขียนทับทุกครั้ง). ดู
// backend/src/content-review/content-review.entity.ts
export interface ContentReview {
  reviewId: string;
  courseId: string;
  roundNumber: number;
  submittedBy: string;
  submittedByDisplayName?: string;
  submittedAt: string;
  reviewerId?: string;
  reviewerDisplayName?: string;
  checklist?: Record<string, boolean>;
  comment?: string;
  status: ReviewStatus;
  reviewedBy?: string;
  reviewedByDisplayName?: string;
  reviewedAt?: string;
}

// Workflow 31 ("Publish หลักสูตร") ขั้นตอน "ตรวจความครบถ้วน" — เช็คจริงจาก
// ตารางจริง (Module/Lesson, ไฟล์วิดีโอ/เอกสาร, Assessment, Skill Mapping,
// Course ผ่าน Review) ไม่ใช่ self-tick ที่กด Publish ได้แม้ยังไม่ครบเหมือนเดิม
export interface PublishReadiness {
  ready: boolean;
  checks: { key: string; label: string; ok: boolean }[];
}

// Workflow 31 ขั้นตอน "บันทึก Publication History" — หนึ่งแถวต่อการกด
// Publish จริงหนึ่งครั้ง (มีประวัติทุกรอบ, มี Course Version ของรอบนั้นด้วย)
export interface PublicationHistoryEntry {
  publicationId: string;
  courseId: string;
  version: string;
  publishedBy?: string;
  publishedByDisplayName?: string;
  previousStatus: string;
  publishedAt: string;
}

// Workflow 32 ("การแก้ไขหลักสูตรที่ Publish แล้ว") — change-management
// wrapper รอบการแก้ไขวิชาที่เผยแพร่แล้ว: reuse ContentReview (Workflow 30,
// ผ่าน contentReviewId) และ Publish/PublicationHistory (Workflow 31, ผ่าน
// publicationId) แทนการสร้างระบบ review/publish คู่ขนาน
export interface CourseRevision {
  revisionId: string;
  courseId: string;
  changeSummary?: string;
  createdBy: string;
  createdByDisplayName?: string;
  createdAt: string;
  contentReviewId?: string;
  effectiveDate?: string;
  publicationId?: string;
  publishedAt?: string;
  notifiedAt?: string;
  notifiedLearnerCount?: number;
}

// ---- Competency Framework ("แท็กทักษะ" step) ----
// Workflow 20 (Skill Mapping) step 1: Competency is now a real, admin-
// manageable table (competency.entity.ts) instead of a hardcoded 8-value
// category enum — CompetencySkill.competencyId is the real FK; competencyName
// is joined in server-side for display (see GET /competency-skills).

export type CompetencyStatus = "active" | "archived";

export interface Competency {
  competencyId: string;
  name: string;
  description?: string;
  status: CompetencyStatus;
  createdAt: string;
}

export interface CompetencySkill {
  skillId: string;
  competencyId: string;
  competencyName?: string;
  name: string;
}

// แท็บ "คอร์ส → ทักษะ" (แอดมิน) — GET /skill-mapping/overview
export type SkillCoverage = "mapped" | "quiz_only" | "none";
export interface CourseSkillOverviewRow {
  courseId: string;
  title: string;
  product: string | null;
  level?: string;
  status: string;
  mapped: { skillName: string; weight: number }[];
  quizSkills: { skillName: string; questionCount: number }[];
  coverage: SkillCoverage;
}
export interface ProductSkillOverview {
  product: string;
  name?: string;
  courseCount: number;
  template: { skillName: string; weight: number }[];
}
export interface CourseSkillOverview {
  courses: CourseSkillOverviewRow[];
  products: ProductSkillOverview[];
  totals: { courses: number; mapped: number; quizOnly: number; none: number; publishedWithoutMapping: number };
}

// Workflow 20 steps 4-5: how much a course counts toward a skill (0-100,
// meant to sum to 100 across every course weighted for the same skillName).
export interface CourseSkillWeight {
  id: string;
  courseId: string;
  skillName: string;
  weight: number;
}

export type RoleTier = "employee" | "manager" | "executive" | "admin";

export interface RoleTierDefinition {
  roleTier: RoleTier;
  label: string;
  subLevels: string[];
  positions: string[];
  permissions: string[];
}

export interface EffectivePermissions {
  userId: string;
  roleTier: RoleTier;
  basePermissions: string[];
  overrides: { permissionKey: string; granted: boolean; setByAdminDisplayName?: string; createdAt: string }[];
  effectivePermissions: string[];
}

// ---- "ตั้งกฎบังคับเรียน" step ----

export interface MandatoryLearningRule {
  ruleId: string;
  name: string;
  departments?: string[];
  courseIds: string[];
  deadlineDays: number;
  minPassScore?: number;
  reminderDaysBefore?: string[];
  notifyManagerOnOverdue: boolean;
  isDraft: boolean;
  createdAt: string;
}

export type ExamType = "Quiz" | "Final Exam" | "Pre-test" | "Post-test";
export type QuestionType = "Multiple Choice" | "True/False" | "Scenario";
export type QuestionDifficulty = "easy" | "medium" | "hard";
export type QuestionStatus = "draft" | "ready" | "need_review";
export type QuizPublishStatus = "draft" | "published";

// Learner-facing shape (answers stripped) — see AdminQuizQuestion below for
// the authoring shape, which also carries correctIndex.
export interface QuizQuestion {
  questionText: string;
  questionType?: QuestionType;
  points?: number;
  choiceOrder: number[];
  choices: string[];
}

export interface AdminQuizQuestion {
  questionText: string;
  choices: string[];
  correctIndex: number;
  questionType?: QuestionType;
  points?: number;
  difficulty?: QuestionDifficulty;
  skill?: string;
  // Workflow 20 step 7 — how much this question counts toward its skill's
  // SkillGapService proficiency signal (distinct from `points`, which only
  // affects this quiz's own pass/fail score).
  weight?: number;
  tags?: string[];
  explanation?: string;
  status?: QuestionStatus;
  // Set when pulled in from the Question Bank via "เลือกจาก Question Bank"
  // — a one-time copy, not a live link back to the bank item.
  sourceQuestionId?: string;
}

// Full quiz row (admin editing view) — GET /courses/:id/quiz/admin.
export interface AdminQuiz {
  quizId: string;
  courseId: string;
  status: QuizPublishStatus;
  chapterId?: string;
  lessonId?: string;
  examType: ExamType;
  language: ContentLanguage;
  title?: string;
  description?: string;
  product?: string;
  level?: CourseLevel;
  targetAudience?: string[];
  version: string;
  ownerUserId?: string;
  reviewerUserId?: string;
  passScore: number;
  questions: AdminQuizQuestion[];
  randomizeQuestions: boolean;
  shuffleChoices: boolean;
  timeLimitMinutes?: number;
  maxAttempts?: number;
  showAnswersAfter: boolean;
  showScoreImmediately: boolean;
  keepBestScore: boolean;
  requireLessonComplete: boolean;
  preventBacktrack: boolean;
  isScenarioBased: boolean;
  // Workflow 29 (การออก Certificate) ขั้นตอน "ตรวจ Manager Approval ถ้ากำหนด"
  requireManagerApproval: boolean;
  protectionLevel?: "off" | "light" | "full";
  secondsPerQuestion?: number | null;
}

// Ungraded, per-Lesson, mid-content self-check — see backend
// knowledge-check/knowledge-check.entity.ts for why this is a separate
// entity/table rather than a `kind` on Quiz. Unlike QuizQuestion above,
// correctIndex/explanation are NOT stripped for learners: there's no
// scoring/certificate at stake, so nothing to protect — the point is
// immediate per-question feedback the moment a choice is picked.
export type KnowledgeCheckQuestionType = "Multiple Choice" | "True/False" | "Scenario";
export type KnowledgeCheckDifficulty = "easy" | "medium" | "hard";
export type KnowledgeCheckPublishStatus = "draft" | "published";

export interface KnowledgeCheckQuestion {
  questionText: string;
  choices: string[];
  correctIndex: number;
  questionType?: KnowledgeCheckQuestionType;
  difficulty?: KnowledgeCheckDifficulty;
  explanation?: string;
}

export interface KnowledgeCheck {
  knowledgeCheckId: string;
  lessonId: string;
  courseId?: string;
  title?: string;
  questions: KnowledgeCheckQuestion[];
  status: KnowledgeCheckPublishStatus;
}

export type CertificateStatus = "active" | "expiring" | "expired";

export interface Certificate {
  certificateId: string;
  userId: string;
  userDisplayName: string;
  courseId: string;
  courseCode?: string;
  courseTitle: string;
  certificateNumber: string;
  verificationCode: string;
  issuedAt: string;
  expiresAt: string;
  status: CertificateStatus;
}

// Mirrors backend/src/certificates/certificate-approval.entity.ts — a
// learner who passed/completed but doesn't have a real Certificate row yet
// because an admin hasn't approved issuance (see CertificatesService.approve).
export type CertificateApprovalStatus = "pending" | "approved" | "revoked";

export interface CertificateApproval {
  approvalId: string;
  userId: string;
  userDisplayName: string;
  courseId: string;
  courseTitle: string;
  eligibleAt: string;
  status: CertificateApprovalStatus;
  approvedBy?: string;
  approvedAt?: string;
  certificateId?: string;
}

export type AssignmentType = "mandatory" | "recommended";
export type AssignmentTargetType = "department" | "position" | "role" | "user";

export interface Enrollment {
  enrollmentId: string;
  userId: string;
  userDisplayName?: string;
  courseId: string;
  type: "self" | "assigned";
  assignedBy?: string;
  assignedByDisplayName?: string;
  // "เลือกบังคับหรือแนะนำ" (Workflow 22) — undefined for self-enrollments.
  // Legacy department-policy rows may also be undefined; the frontend treats
  // assignedBy=department-policy as mandatory for backward compatibility.
  assignmentType?: AssignmentType;
  status: "in-progress" | "passed" | "overdue" | "withdrawn";
  progressPercent?: number;
  dueDate?: string;
  // Learner-set target date for this course's certification/exam ("กำหนดวัน
  // ครบกำหนดของใบรับรอง" widget on the lesson-player page) — see
  // enrollment.entity.ts's examTargetDate. Not a real enforced deadline,
  // just the learner's own planning target.
  examTargetDate?: string;
  // "ระบุเหตุผลการมอบหมาย" (Workflow 22) — set only for enrollments created
  // via the manager/admin "Assign Courses" action, not self-enroll or
  // department-policy auto-sync.
  reason?: string;
  assignmentId?: string;
  withdrawnAt?: string;
  withdrawReason?: string;
  createdAt?: string;
  updatedAt?: string;
}

// Workflow 22's "Learning Assignment" record — the batch decision itself
// (who/what group/why/by when), separate from the Enrollment rows it
// produces. See courses.module.ts's LearningAssignment entity.
export interface LearningAssignment {
  assignmentId: string;
  courseId: string;
  targetType: AssignmentTargetType;
  targetValue: string;
  assignmentType: AssignmentType;
  dueDate: string;
  reason: string;
  assignedBy?: string;
  assignedByDisplayName?: string;
  affectedUsers: number;
  createdAt: string;
}

export interface Program {
  programId: string;
  name: string;
  objectives?: string;
  createdBy?: string;
  createdAt?: string;
  courseCount: number;
  publishedCourseCount?: number;
}

export interface LearningTrack {
  trackId: string;
  name: string;
  objectives?: string;
  programId?: string;
  // Workflow 9 ("Program, Level และ Track") — Level ที่ track นี้สังกัด (ถ้ามี)
  level?: CourseLevel;
  createdBy?: string;
  createdAt?: string;
  courseCount: number;
}

export interface Announcement {
  announcementId: string;
  authorId: string;
  authorDisplayName?: string;
  title: string;
  body: string;
  recipientCount: number;
  createdAt?: string;
}

export interface SystemSettings {
  id: string;
  orgName: string;
  orgLogoUrl?: string;
  primaryColor: string;
  notificationChannelsEnabled: { inApp: boolean; email: boolean; line: boolean };
  otpSetupEnabled: boolean;
  updatedBy?: string;
  updatedAt?: string;
}

export interface CourseRating {
  ratingId: string;
  userId: string;
  courseId: string;
  rating: number;
  comment?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CourseRatingSummary {
  courseId: string;
  average: number;
  count: number;
}

export interface ImportJob {
  jobId: string;
  fileName: string;
  totalRows: number;
  successCount: number;
  failCount: number;
  // temporaryPassword only ever appears on the response to the POST that
  // just performed the import (see api.bulkImport.upload below) — it is
  // never persisted server-side, so GET /import-jobs (history) rows never
  // have it. Show it once, then it's gone from the app entirely.
  results: { row: number; username: string; ok: boolean; error?: string; temporaryPassword?: string }[];
  importedBy: string;
  createdAt?: string;
}

export interface UserDeletionSummary {
  userId: string;
  status: "pending" | "processing";
  requestedAt: string;
  scheduledFor: string;
}

export interface EmployeeAccountStatus {
  userId: string;
  enabled: boolean;
  deletionStatus?: "pending" | "processing";
  deletionScheduledFor?: string;
}

// Mirrors backend/src/org-structure/org-unit.entity.ts — real org-chart
// nodes (slugs like "project-delivery-team"), NOT the flat Department enum.
// Used to populate the create-employee form's org-unit dropdown from real
// data instead of a hand-typed list that can drift from org_units.
export type OrgUnitType = "board" | "committee" | "division" | "department" | "team" | "office";

export interface OrgUnit {
  orgUnitId: string;
  name: string;
  nameTh?: string;
  unitType: OrgUnitType;
  parentId?: string;
  headTitle?: string;
  sortOrder: number;
  isActive: boolean;
}

// Response shape of POST /org-units/employees (single-user create) — carries
// the exact temporary password createUser() actually set on the Keycloak
// account, so the UI can show the admin what to tell the new hire rather
// than guessing/hardcoding the password rule separately.
export interface CreateEmployeeResult {
  userId: string;
  username: string;
  roleLevel: RoleTier;
  department: Department;
  orgUnitId: string;
  temporaryPassword: string;
}

// GET /org-units/employees/pending-sso — Keycloak accounts the "microsoft"
// Entra ID SSO broker auto-created on first login, which never got a
// user_department row (so they're invisible on the directory below and
// unauthorized for almost everything until an admin resolves them via
// api.bulkImport.claimPendingSsoUser). See bulk-import.module.ts's
// listPendingSsoUsers() for the full background.
export interface PendingSsoUser {
  userId: string;
  username: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  createdAt?: string;
  isFederated: boolean;
  identityProvider?: string;
}

// Response shape of POST /org-units/employees/:userId/claim — same idea as
// CreateEmployeeResult, minus temporaryPassword (no new Keycloak account is
// created; the person already has one from SSO).
export interface ClaimPendingSsoUserResult {
  userId: string;
  roleLevel: RoleTier;
  department: Department;
  position?: string;
  orgUnitId: string;
}

export interface TeamMembership {
  userId: string;
  userDisplayName?: string;
  managerId: string;
  managerDisplayName?: string;
  position?: string;
  mentorId?: string;
  mentorDisplayName?: string;
}

export interface Badge {
  id: string;
  label: string;
  description: string;
  earned: boolean;
  status: "LOCKED" | "UNLOCKED";
  progressCurrent: number;
  progressRequired: number;
  earnedAt?: string;
}

export interface ProfileSummary {
  quarterlyGoalText?: string;
  weeklyHoursGoal: number;
  weeklyHoursActual: number;
  // Real elapsed time tracked while reading Documents/watching Videos —
  // see backend ProfileService.getSummary's same-named field.
  actualLearningHours: number;
  videosCompleted: number;
  videosTotal: number;
  points: number;
  level: number;
  currentLevelThreshold: number;
  nextLevelThreshold: number;
  badges: Badge[];
  latestBadge?: Badge;
  avgScore: number;
  attemptCount: number;
  avgPracticalScore: number | null;
  teamInfo?: {
    position?: string;
    managerId?: string;
    managerDisplayName?: string;
    mentorId?: string;
    mentorDisplayName?: string;
  };
}

export type DevelopmentPlanStatus = "not_started" | "in_progress" | "completed";
export type DevelopmentPlanGoalType = "COURSE_COMPLETION" | "CERTIFICATION_PREP" | "SKILL_DEVELOPMENT" | "CUSTOM";

export interface DevelopmentPlanItemView {
  itemId: string;
  title: string;
  description?: string;
  responsibleDisplayName?: string;
  goalType?: DevelopmentPlanGoalType;
  relatedCourseId?: string;
  relatedCourseTitle?: string;
  deadline?: string;
  mentorId?: string;
  mentorDisplayName?: string;
  status: DevelopmentPlanStatus;
  progressPercent: number;
  createdBy?: string;
  createdAt: string;
}

export type FeedbackAuthorRole = "manager" | "mentor";

export interface FeedbackNote {
  feedbackId: string;
  authorId: string;
  authorDisplayName?: string;
  authorRole: FeedbackAuthorRole;
  recipientId: string;
  text: string;
  acknowledged: boolean;
  acknowledgedAt?: string;
  createdAt: string;
}

export interface ResetGate {
  selfResetsUsed: number;
  canSelfReset: boolean;
  limit: number;
}

export interface SkillBreakdownEntry {
  skill: string;
  subSkill: string;
  correct: boolean;
}

export interface SkillSummaryEntry {
  skill: string;
  subSkill: string;
  correctCount: number;
  totalCount: number;
  ratio: number;
}

export interface SkillSummary {
  strengths: SkillSummaryEntry[];
  gaps: SkillSummaryEntry[];
}

export interface ReadinessSummary {
  coursesPassed: number;
  coursesTotal: number;
  coursesPassedRate: number;
  certificatesEarned: number;
  complianceRate: number | null;
  metCriteria: string[];
  pendingCriteria: string[];
  overallStatus: "NOT_READY" | "IN_PROGRESS" | "READY_FOR_REVIEW" | "APPROVED";
  criteria: Array<{
    key: "PROJECT_EXPERIENCE" | "CAREER_COURSES" | "MANAGER_REVIEW";
    status: "NOT_CONFIGURED" | "PENDING" | "IN_PROGRESS" | "MET";
    owner: "HR" | "MANAGER" | "EMPLOYEE";
    requirement: string;
    currentValue: string;
    nextAction: string;
  }>;
  careerGoal?: {
    targetPosition: string;
    requiredCourseIds: string[];
    coursesRequired: number;
    coursesPassedForGoal: number;
    readinessPercent: number;
    managerApproved: boolean;
    setByManagerDisplayName?: string;
  };
}

export interface CareerGoal {
  goalId: string;
  userId: string;
  targetPosition: string;
  requiredCourseIds: string[];
  setByManagerId?: string;
  setByManagerDisplayName?: string;
  managerApproved: boolean;
  approvedAt?: string;
  createdAt: string;
}

export interface ExternalLearningRecord {
  recordId: string;
  userId: string;
  institution: string;
  subject: string;
  startDate: string;
  endDate?: string;
  notes?: string;
  certificateFileName?: string;
  certificateMimeType?: string;
  createdAt: string;
}

export interface UserGoal {
  userId: string;
  quarterlyGoalText?: string;
  weeklyHoursGoal: number;
}

// Admin "เลือกชุดข้อสอบรายคน" — GET /courses/:id/quiz/sets. setIndex is
// 0-based (0 = ชุด A); null = no pin, the learner gets the random draw.
export interface QuizSetLearner {
  userId: string;
  userDisplayName?: string;
  enrollmentStatus: string;
  assignedSetIndex: number | null;
  attemptCount: number;
  lastSetIndex: number | null;
  lastAttemptedAt: string | null;
  lastScore: number | null;
}

export interface QuizSetAssignments {
  courseId: string;
  questionsPerSet: number;
  totalSets: number;
  learners: QuizSetLearner[];
}

export interface QuizAttemptDetail {
  tabSwitchCount: number | null;
  quizAttemptId: string;
  userId: string;
  courseId: string;
  score: number;
  passed: boolean;
  attemptedAt: string;
  detailAvailable: boolean;
  skillBreakdown: { skill: string; subSkill: string; correct: boolean; weight?: number }[] | null;
  items: {
    no: number;
    questionText: string;
    choices: string[];
    selectedIndex: number | null;
    correctIndex: number;
    correct: boolean;
    points: number;
  }[];
}

export interface SkillAssessmentQuery {
  courseId: string;
  from?: string;
  to?: string;
  search?: string;
  result?: "passed" | "failed";
  skillStatus?: "strong" | "partial" | "gap" | "insufficient";
}

export interface SkillAssessmentCourseOption {
  courseId: string;
  code?: string;
  title: string;
  attemptCount: number;
  evidenceAttemptCount: number;
  evidenceAvailable: boolean;
}

export interface SkillAssessmentResponse {
  course: { courseId: string; code?: string; title: string };
  summary: { peopleAttempted: number; passed: number; failed: number; passRate: number; gaps: number };
  learners: Array<{ quizAttemptId: string; userId: string; employeeName: string; email?: string; score: number; passed: boolean; attemptedAt: string; tabSwitchCount: number | null; evidenceAvailable: boolean; evidence: import("./skill-assessment").SkillEvidenceGroup[]; counts: Record<"strong" | "partial" | "gap" | "insufficient", number> }>;
  skills: Array<{ skill: string; subSkill: string; learnersAssessed: number; averagePercentage: number; strong: number; partial: number; gap: number; insufficient: number; gapRate: number }>;
  attemptsByUser: Record<string, Array<QuizAttemptRecord & { skillBreakdown: { skill: string; subSkill: string; correct: boolean; weight?: number }[] | null; evidence: import("./skill-assessment").SkillEvidenceGroup[] }>>;
}

export interface QuizAttemptRecord {
  quizAttemptId: string;
  userId: string;
  courseId: string;
  enrollmentId: string;
  score: number;
  passed: boolean;
  attemptedAt: string;
}

// Admin "สรุปผลการเรียน/ผลสอบพนักงาน" — one row per employee x enrolled
// course (GET /admin/learning-results). exam honors the course quiz's
// keepBestScore setting.
export type LearningStatus = "in-progress" | "passed" | "overdue" | "withdrawn";
export type LearningExamResult = "passed" | "failed" | "not-attempted";

export interface LearningResultRow {
  userId: string;
  employeeName: string;
  email?: string;
  department?: string;
  position?: string;
  courseId: string;
  courseCode?: string;
  courseTitle: string;
  enrollmentType: "self" | "assigned";
  assignmentType?: string;
  status: LearningStatus;
  progressPercent: number;
  enrolledAt: string;
  dueDate?: string;
  attemptsCount: number;
  latestScore?: number;
  bestScore?: number;
  passScore?: number;
  exam: LearningExamResult;
  lastAttemptAt?: string;
  /** attemptedAt ของครั้งแรกที่สอบผ่าน (ว่างถ้าไม่เคยผ่าน) */
  passedAt?: string;
  certificateNumber?: string;
  certificateIssuedAt?: string;
  /** สรุปความเรียบร้อยของการสอบจากเหตุการณ์ระหว่างสอบ (ว่าง = ไม่มีข้อมูล) */
  examIntegrity?: ExamIntegritySummary;
}

export interface ExamIntegritySummary {
  tabSwitches: number;
  fullscreenExits: number;
  copyAttempts: number;
  multiScreen: boolean;
  events: number;
  level: "ok" | "watch" | "review";
}

export interface QuizEventRecord {
  eventId: string;
  type: string;
  counted: boolean;
  detail?: string;
  questionNo?: number;
  occurredAt: string;
}

export interface LearningResultsQuery {
  department?: string;
  courseId?: string;
  userId?: string;
  q?: string;
  status?: LearningStatus;
  exam?: LearningExamResult;
  dateField?: "enrolled" | "attempted";
  from?: string;
  to?: string;
}

export interface LearningResultsResponse {
  rows: LearningResultRow[];
  summary: { employees: number; enrollments: number; passed: number; inProgress: number; overdue: number; examPassed: number; examFailed: number; attempts: number; attemptsPassed: number; attemptsFailed: number; attemptPassRate: number | null };
  options: {
    departments: string[];
    courses: { courseId: string; title: string }[];
    employees: { userId: string; name: string; email?: string; department?: string }[];
  };
}

export type AnalyticsDateRange = "last-month" | "last-quarter" | "last-year" | "all";
export interface AnalyticsQuery { dateRange?: AnalyticsDateRange; department?: string }
export interface AnalyticsKpi { value: number; previous: number | null }
export type AnalyticsComplianceStatus = "passed" | "overdue" | "due-soon" | "in-progress" | "not-started";
export type AnalyticsActivityStatus = "active" | "stalled" | "not-started" | "completed" | "no-enrollment";
export interface AdminAnalytics {
  generatedAt: string;
  dateRange: AnalyticsDateRange;
  department?: string;
  period: { from: string | null; to: string };
  options: { departments: string[] };
  overview: {
    kpis: Record<
      "employees" | "activeLearners" | "enrollments" | "completions" | "examAttempts" | "examPassRate" | "avgScore" | "learningHours" | "certificates",
      AnalyticsKpi
    >;
    monthly: { month: string; enrollments: number; completions: number; examAttempts: number; examPasses: number; activeLearners: number; learningHours: number }[];
    activityMix: Record<AnalyticsActivityStatus, number>;
  };
  compliance: {
    summary: { required: number; passed: number; inProgress: number; notStarted: number; overdue: number; dueSoon: number; rate: number | null };
    departments: { department: string; employees: number; required: number; passed: number; outstanding: number; overdue: number; notStarted: number; rate: number | null }[];
    courses: { courseId: string; title: string; required: number; passed: number; overdue: number; rate: number | null }[];
    items: {
      userId: string; name: string; department: string; courseId: string; courseTitle: string; mandatory: boolean;
      dueDate?: string; daysLeft: number | null; status: AnalyticsComplianceStatus; progressPercent: number; lastActivityAt?: string;
    }[];
  };
  courses: {
    rows: {
      courseId: string; code?: string; title: string; tag?: string; status: string;
      learners: number; inProgress: number; passed: number; stalled: number; completionRate: number | null;
      examTakers: number; attempts: number; passRate: number | null; firstAttemptPassRate: number | null; avgScore: number | null; passScore?: number;
      chapters: { chapterId: string; title: string; order: number; lessons: number; started: number; completed: number }[];
      biggestDropChapter?: string; flags: string[];
    }[];
    weakSkills: { courseId: string; courseTitle: string; skill: string; subSkill: string; answered: number; wrong: number; wrongRate: number }[];
    zeroLearnerCount: number;
  };
  people: {
    rows: {
      userId: string; name: string; email?: string; department: string; position?: string;
      enrolled: number; inProgress: number; passed: number; overdue: number; requiredOutstanding: number;
      examAttempts: number; avgScore: number | null; learningHours: number;
      lastActivityAt?: string; lastSeenAt?: string; activity: AnalyticsActivityStatus;
    }[];
  };
}

function toQueryString(query: object): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v) params.set(k, String(v));
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export type NotificationType =
  | "due_soon"
  | "overdue"
  | "manager_overdue"
  | "course_assigned"
  | "discussion_reply"
  | "discussion_mention"
  | "discussion_verified"
  | "discussion_more_info_requested"
  | "discussion_followed_product_new_topic"
  | "discussion_sla_breach"
  | "discussion_kb_promoted"
  | "discussion_content_moderated"
  | "announcement"
  // Workflow 28 ("การประเมินโดยหัวหน้า") — พนักงานเรียนจบหลักสูตรแล้ว, แจ้งหัวหน้างานให้เปิด Manager Assessment
  | "course_completed_manager"
  // Workflow 30 ("Content Review") — มีคนส่งวิชาให้คุณตรวจ (ผู้รับ = reviewer ที่ถูกเลือก)
  | "content_review_requested"
  // Workflow 30 — ผล Review ออกแล้ว (ผู้รับ = Course Owner ที่ส่ง review)
  | "content_review_result"
  // Workflow 29 ("การออก Certificate") ขั้นตอน "แจ้งผู้เรียน" — ผู้รับคือผู้เรียนเอง
  | "certificate_issued"
  // Onsite Training Sessions (ONSITE_TRAINING_SESSION_DESIGN.md §4.3) — จอง/
  // เข้าคิว/เลื่อนจากคิว/ยกเลิกรอบอบรม
  | "training_session_booked"
  | "training_session_waitlisted"
  | "training_session_promoted"
  | "training_session_cancelled";

export interface Notification {
  notificationId: string;
  userId: string;
  type: NotificationType;
  message: string;
  courseId?: string;
  topicId?: string;
  replyId?: string;
  relatedUserId?: string;
  relatedUserDisplayName?: string;
  read: boolean;
  createdAt: string;
}

// The only two notification types a user can actually silence (see
// backend's NotificationsService.TOGGLEABLE_TYPES) — everything else always
// fires regardless of this.
export interface NotificationPreferences {
  newCourseAssigned: boolean;
  discussionReply: boolean;
}

export type EnrollmentRequestStatus = "pending" | "approved" | "rejected";

export interface EnrollmentRequest {
  requestId: string;
  userId: string;
  userDisplayName?: string;
  courseId: string;
  managerId: string;
  reason?: string;
  status: EnrollmentRequestStatus;
  rejectReason?: string;
  requestedAt: string;
  decidedAt?: string;
}

export type MemberHealth = "normal" | "watch" | "at-risk" | "urgent";

// Group Score (TEAM_GROUP_SCORING_DESIGN.md) — a bounded, name-attached list
// of the members actually dragging a team/department's Group Score down.
// Only ever present on manager/executive-scoped responses (TeamDashboardSummary,
// ExecutiveSummary's managerSummary[]/departmentPerformance[]) — never on any
// employee/profile-facing type.
export interface AtRiskMember {
  userId: string;
  name: string;
  health: "at-risk" | "urgent";
  courseTitle: string;
  daysOverdue?: number;
  pointsLost: number;
}

export interface TeamDashboardSummary {
  teamSize: number;
  members: { userId: string; userDisplayName?: string; position?: string }[];
  completionRate: number;
  activeLearners: number;
  overdueCount: number;
  mandatoryCompliance: { rate: number; notPassed: number };
  avgScore: number;
  learningHours: number;
  availableProducts: { code: string; title: string }[];
  monthlyCompletion: { month: string; completionRate: number | null }[];
  trends?: {
    completionRate: number;
    learningHours: number;
    activeLearners: number;
    mandatoryComplianceRate: number;
    avgScore: number;
  };
  skillCoverage: { skillTag: string; coveragePct: number; membersCovered: number }[];
  productReadiness: { tag: string; passedCount: number; completionRate: number }[];
  learningFunnel: { assigned: number; attempted: number; passed: number };
  healthSummary: Record<MemberHealth, number>;
  // Exact roster behind the "พนักงานต้องติดตาม" card (watch/at-risk/urgent),
  // each with only the courses that made them non-normal.
  watchList?: {
    userId: string;
    userDisplayName?: string;
    position?: string;
    health: MemberHealth;
    courses: {
      courseId: string;
      courseCode: string;
      courseTitle: string;
      health: MemberHealth;
      progressPercent: number;
      failedAttempts: number;
      dueDate?: string;
      daysOverdue?: number;
    }[];
  }[];
  // Group Score (TEAM_GROUP_SCORING_DESIGN.md) — this manager's own team,
  // computed with the exact same shared formula the executive sees for this
  // same team in ExecutiveSummary's managerSummary[]. null = nobody on the
  // team has any real mandatory (assigned) course yet (show "ยังไม่มีวิชาบังคับ",
  // not a fake 100 — see design doc §7).
  groupScore: number | null;
  groupScoreModel: "hybrid";
  passedMemberCount: number; // "X" of "X/Y คนสถานะปกติ" (no overdue/repeat-fail penalty; NOT "passed every mandatory course")
  mandatoryMemberCount: number; // "Y" of "X/Y คนสถานะปกติ"
  atRiskMembers: AtRiskMember[];
  individualProgress: {
    enrollmentId: string;
    userId: string;
    userDisplayName?: string;
    position?: string;
    courseId: string;
    courseCode: string;
    courseTitle: string;
    progressPercent: number;
    // Workflow 27 ("Course Progress") — Overall Progress ถ่วงน้ำหนัก
    // (Lesson Completion 30% / Assessment 30% / Lab 30% / Manager Assessment
    // 10% เป็นค่า default ต่อวิชา) โชว์คู่กับ progressPercent เดิม ไม่ได้
    // แทนที่: เกณฑ์ผ่านวิชา/certificate จริงยังใช้ progressPercent/status เดิม
    weightedOverallProgress: number;
    latestScore?: number;
    bestScore?: number;
    passScore?: number;
    dueDate?: string;
    type: "self" | "assigned";
    status: "overdue" | "in-progress" | "passed";
    health: MemberHealth;
    // "เกินกำหนด/สอบตกครั้งนี้ทำให้ทีมเสียไป N คะแนน" — only set for
    // at-risk/urgent rows (see design doc §5.3 point 3).
    pointsLost?: number;
    totalAttempts: number;
    attemptsPassed: number;
    attemptsFailed: number;
    resetCount: number;
    updatedAt: string;
  }[];
  alerts: { severity: "critical" | "warning"; message: string }[];
  pendingRequests: {
    requestId: string;
    userId: string;
    userDisplayName?: string;
    courseId: string;
    courseCode: string;
    courseTitle: string;
    reason?: string;
    requestedAt: string;
  }[];
}

export interface SkillGap {
  competencyId: string;
  competencyName: string;
  category?: string;
  gapScore: number; // 0-100, higher = bigger gap
  // Populated only after certified evidence and approved policy are available.
  proficiencyScore: number;
  targetLevel: number;
}

export interface IndividualSkillStatus {
  status: "NOT_CONFIGURED" | "NOT_ASSESSED" | "NO_GAP" | "HAS_GAP";
  readinessAverage: number | null;
  nextAction: string;
  gaps: SkillGap[];
}

export interface TeamSkillGapSummary {
  userId: string;
  verificationStatus: "VERIFIED" | "UNVERIFIED";
  worstGapScore: number | null;
  bucket: "สูง" | "ปานกลาง" | "ต่ำ" | null;
  unavailableReason?: string;
}

export interface RecommendedCourse {
  courseId: string;
  competencyName: string;
  gapScore: number;
}

// Workflow 21 — "แนะนำ Course หรือ Learning Path": recommendCourses() grouped
// into ordered tracks (CourseMeta.learningTrack), sorted by course level.
export interface LearningPathStep {
  courseId: string;
  titleTh?: string;
  startDate?: string;
  endDate?: string;
  level: string;
  competencyName: string;
  gapScore: number;
}

export interface LearningPath {
  trackName: string;
  steps: LearningPathStep[];
}

// Workflow 21 — "ดึงผลประเมินจากหัวหน้า": structured per-skill rating a
// manager gives a direct report, distinct from FeedbackNote's free text.
export interface ManagerSkillEvaluation {
  evaluationId: string;
  userId: string;
  evaluatorId: string;
  evaluatorDisplayName?: string;
  skillName: string;
  score: number; // 0-100
  comment?: string;
  evaluatedAt: string;
}

// Workflow 27 ("Course Progress") "ดึงผลประเมินจากหัวหน้า" + Workflow 28
// ("การประเมินโดยหัวหน้า") เต็มรูปแบบ: structured per-COURSE rating a manager
// gives a direct report across 3 dimensions, feeding 10% of the Overall
// Progress formula via `score` (= average of the 3). Distinct from
// ManagerSkillEvaluation above (per-SKILL, feeds the Skill Gap Engine
// instead) — deliberately not merged.
export interface ManagerCourseEvaluation {
  evaluationId: string;
  userId: string;
  courseId: string;
  evaluatorId: string;
  evaluatorDisplayName?: string;
  applicationScore: number; // 0-100 — การนำไปใช้งานจริง
  qualityScore: number; // 0-100 — คุณภาพงาน
  behaviorScore: number; // 0-100 — พฤติกรรมหรือการทำงาน
  score: number; // 0-100 — derived: average of the 3 above
  comment?: string;
  evaluatedAt: string;
}

export interface OverallProgressComponent {
  percent: number;
  weight: number;
  applicable: boolean;
}

export interface OverallProgressBreakdown {
  lesson: OverallProgressComponent;
  assessment: OverallProgressComponent;
  lab: OverallProgressComponent;
  manager: OverallProgressComponent;
  overallPercent: number;
  requiredActivityPercent: number;
}

// Workflow 21 — "เปรียบเทียบกับ Target Level": admin-authored target
// proficiency per (position, skill) pair.
export interface SkillTargetLevel {
  targetId: string;
  position: string;
  skillName: string;
  targetLevel: number; // 0-100
  setBy?: string;
  createdAt: string;
}

// Skill Workspace (/admin/skill-workspace) — see backend/src/skill-workspace.
// Mirrors SkillEvidence/SkillHistory/DepartmentSkillRule entities.
export interface SkillEvidence {
  evidenceId: string;
  employeeId: string;
  skillName: string;
  source: string;
  label: string;
  score: number;
  weight: number;
  occurredAt: string;
  refType?: string;
  refId?: string;
  // true = derived at read time from quiz/practical/course/manager data
  // (Skill Workspace Phase 2), false = a row stored in skill_evidence
  derived?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface SkillHistoryPoint {
  historyId: string;
  employeeId: string;
  skillName: string;
  score: number;
  reason?: string;
  changedAt: string;
}

export interface DepartmentSkillRule {
  id: string;
  department: string;
  passScore: number;
  requiredCovered: number;
  reassessMonths: number;
  managerWeight: number;
  mustHave: string[];
  note?: string;
  createdAt?: string;
  updatedAt?: string;
  createdBy?: string;
  updatedBy?: string;
}

export type SkillSuggestionSource = "position_target" | "mandatory_course" | "team_learning" | "team_assessed";

export interface SkillSuggestion {
  skillName: string;
  sources: SkillSuggestionSource[];
}

export interface SkillLearningPlanCourse {
  courseId: string;
  title: string;
  level?: string;
  levelNumber: number; // 101 -> 1 ... 501 -> 5
  hours?: number;
  weight: number;
  status: "passed" | "in-progress" | "overdue" | "not-enrolled";
  // skill level (L0–L5) after passing this course, by the same rules as the
  // real level; null when already passed or levels are not visible
  projectedLevel: number | null;
}

export type SkillLayer = "core" | "department" | "management" | "role";

export interface SkillLearningPlan {
  employeeId: string;
  skillName: string;
  verificationStatus: "VERIFIED" | "UNVERIFIED" | "POLICY_APPLIED";
  unavailableReason?: string;
  targetLevel: number | null;
  isMustHave: boolean;
  layer: SkillLayer | null;
  currentLevel: number | null;
  managerLevel: number | null;
  courses: SkillLearningPlanCourse[];
  projectedIfAllCompleted: number | null;
}

export interface ProfileSkill {
  skillName: string;
  layer: SkillLayer;
  targetLevel: number;
}

// Skill Workspace levels (backend skill-score-policy.ts): L0–L5; learning
// evidence alone reaches at most L3, the latest manager evaluation is final.
export interface SkillLevel {
  skillName: string;
  layer: SkillLayer | null;
  level: number;
  targetLevel: number | null;
  basis: "manager" | "learning" | "none";
  managerLevel: number | null;
  learningLevel: number;
  signals: { quizPercent?: number; courseLevel?: number; practicalPercent?: number; externalLevel?: number };
  evidenceCount: number;
  lastEvidenceAt: string | null;
  stale: boolean;
  passed: boolean;
  score: number; // level × 20
}

export interface SkillLevelSummary {
  skills: SkillLevel[];
  passedCount: number;
  requiredCovered: number;
  mustHaveMissing: string[];
  coreMissing: string[];
  positionMissing?: string[];
  ready: boolean;
  windowStart: string;
}

export interface SkillWorkspaceData {
  employeeId: string;
  department?: string | null;
  position?: string | null;
  evidence: SkillEvidence[];
  history: SkillHistoryPoint[];
  isMock: boolean;
  // POLICY_APPLIED only when the employee's department has an admin-approved
  // department_skill_rules row (and, for an employee viewing themself, after
  // their manager's first assessment); otherwise UNVERIFIED and scores is null.
  // department policy, or — when the department has none — the employee's
  // position Target Levels (skill_target_levels) on their own.
  verificationStatus: "VERIFIED" | "UNVERIFIED" | "POLICY_APPLIED";
  policySource?: "department" | "position" | null;
  policy?: (Omit<DepartmentSkillRule, "id"> & { approvedBy: string | null; approvedAt: string | null }) | null;
  profileSkills?: ProfileSkill[];
  scores?: SkillLevelSummary | null;
  unavailableReason?: string;
}

export interface TeamSkillRow {
  userId: string;
  userDisplayName: string;
  department?: string | null;
  position?: string | null;
  verificationStatus: SkillWorkspaceData["verificationStatus"];
  unavailableReason?: string;
  ready: boolean | null;
  skills: { skillName: string; layer: SkillLayer | null; level: number; targetLevel: number | null; passed: boolean; stale: boolean; basis: SkillLevel["basis"] }[];
}

// แอดมิน: ผลทักษะพนักงานทุกคน (GET /skill-workspace/admin/summary)
export type SkillSummaryStatus = "ok" | "no_department" | "no_policy";
export interface SkillSummaryRow {
  userId: string;
  name: string;
  email?: string;
  department: string | null;
  position: string | null;
  status: SkillSummaryStatus;
  reason?: string;
  ready: boolean | null;
  atTarget: number;
  profileSize: number;
  avgLevel: number | null;
  managerAssessed: boolean;
  evidenceCount: number;
  mustHaveMissing: string[];
  missingSkills: string[];
  skills: { skillName: string; layer: SkillLayer | null; level: number; targetLevel: number | null; passed: boolean; basis: string }[];
}

// คอร์ส → ทักษะที่ได้เมื่อเรียนผ่าน (Skill Mapping + แท็กทักษะของข้อสอบ)
export interface CourseSkillGrant {
  skillName: string;
  via: ("mapping" | "quiz")[];
  questionCount: number;
}
export interface CourseSkillEntry {
  courseId: string;
  title: string;
  level?: string;
  hours?: number;
  skills: CourseSkillGrant[];
}
export type LearnedCourseStatus = "passed" | "in-progress" | "overdue";
export interface LearnedCourse extends CourseSkillEntry {
  status: LearnedCourseStatus;
  progressPercent?: number;
  updatedAt: string;
}
export interface SkillLearningMapData {
  employeeId: string;
  department: string | null;
  levelsVisible: boolean;
  unavailableReason?: string;
  // ระดับจากผลการเรียนล้วน (คอร์ส/แบบทดสอบ/งานปฏิบัติ, สูงสุด L3) — null = ยังไม่เปิดให้เห็น
  learnedSkills: {
    skillName: string;
    learningLevel: number | null;
    level: number | null;
    targetLevel: number | null;
    signals: { quizPercent?: number; courseLevel?: number; practicalPercent?: number; externalLevel?: number };
    sources: string[];
  }[];
  courses: LearnedCourse[];
  skillsGained: { skillName: string; fromCourses: string[]; level: number | null }[];
  missing: {
    skillName: string;
    layer: SkillLayer;
    targetLevel: number;
    level: number | null;
    courses: { courseId: string; title: string; level?: string; hours?: number; via: ("mapping" | "quiz")[]; status: LearnedCourseStatus | "not-enrolled" }[];
  }[];
}
export interface SkillSummaryResponse {
  generatedAt: string;
  totals: { employees: number; ok: number; noDepartment: number; noPolicy: number; ready: number };
  departmentsWithoutPolicy: string[];
  rows: SkillSummaryRow[];
}

export interface DepartmentSkillOverview {
  department: string;
  policyApproved: boolean;
  memberCount: number;
  assessedCount: number;
  skills: { skillName: string; layer: SkillLayer | null; targetLevel: number | null; atTarget: number; atL3: number; withEvidence: number; atRisk: boolean }[];
}

export interface ExecutiveSummary {
  completionRate: number;
  learningHours: number;
  skillGapAvg: number;
  trainingRoi: number;
  compliance: number;
  activeLearners: { active: number; total: number };
  mandatoryCompliance: { rate: number; notPassed: number };
  assessmentPassRate: number;
  firstAttemptPassRate: number;
  overdueLearners: number;
  // Exact roster behind overdueLearners (one entry per person) — shown when
  // the executive clicks the "ผู้เรียนที่เกินกำหนด" card.
  overdueLearnerList?: {
    userId: string;
    name: string;
    department?: string;
    managerName?: string;
    accountDeleted?: boolean;
    excludedFromReports?: boolean;
    courses: { courseId: string; title: string; dueDate: string; daysOverdue: number }[];
  }[];
  certification: { active: number; expiring: number; expired: number };
  departmentPerformance: {
    department: string;
    employeeCount: number;
    enrollmentCount: number;
    completionRate: number;
    avgScore: number;
    attemptCount: number;
    learningHours: number;
    mandatoryComplianceRate: number;
    assignedCount: number;
    // Group Score (TEAM_GROUP_SCORING_DESIGN.md) — same shared formula as
    // managerSummary[] below, rolled up to every real employee in this
    // department. null = nobody in the department has any real mandatory
    // course yet (show "ยังไม่มีวิชาบังคับ", not a fake 100).
    groupScore: number | null;
    groupScoreModel: "hybrid";
    passedMemberCount: number;
    mandatoryMemberCount: number;
    atRiskMembers: AtRiskMember[];
  }[];
  employeeResults: {
    userId: string;
    name: string;
    department?: string;
    managerName?: string;
    coursesAssigned: number;
    coursesPassed: number;
    avgScore: number;
    complianceStatus: "compliant" | "overdue" | "no-mandatory";
  }[];
  managerSummary: {
    managerId: string;
    name: string;
    department?: string;
    teamSize: number;
    teamCompletionRate: number;
    teamComplianceRate: number;
    teamAvgScore: number;
    teamLearningHours: number;
    teamOverdue: number;
    // Group Score — same field set/meaning as departmentPerformance above,
    // scoped to this manager's real reports.
    groupScore: number | null;
    groupScoreModel: "hybrid";
    passedMemberCount: number;
    mandatoryMemberCount: number;
    atRiskMembers: AtRiskMember[];
  }[];
  productReadiness: { tag: string; passedCount: number; completionRate: number }[];
  departmentProductMatrix: { department: string; product: string; completionRate: number | null; enrollmentCount: number }[];
  availableProducts: string[];
  monthlyCompletion: { month: string; completionRate: number | null }[];
  trends?: {
    completionRate: number;
    learningHours: number;
    activeLearners: number;
    mandatoryComplianceRate: number;
    assessmentPassRate: number;
  };
  coursePerformance: {
    courseId: string;
    code: string;
    title: string;
    learners: number;
    completionRate: number;
    passRate: number;
  }[];
  learningFunnel: { assigned: number; attempted: number; passed: number };
  alerts: { severity: "critical" | "warning"; message: string }[];
}

// Read-only summary for the v2 admin home (GET /admin/overview).
export interface AdminOverview {
  generatedAt: string;
  queue: {
    overduePeople: number;
    topicsOverSla: number;
    usersWithoutCourses: number;
    draftCourses: number;
    pendingEnrollmentRequests: number;
    practicalToReview: number;
    /** PDPA data-subject requests still pending or in progress (legal response deadline). */
    pendingPdpaRequests: number;
  };
  health: {
    duplicateUsers: { name: string; count: number; userIds: string[] }[];
    unflaggedTestAccounts: { userId: string; name: string }[];
    programsWithoutCourses: { programId: string; name: string }[];
    tracksWithMissingCodes: { trackId: string; name: string; missingCodes: string[] }[];
    employeesWithoutManager: { userId: string; name: string }[];
  };
  pipeline: Record<"draft" | "review" | "needs_revision" | "ready" | "published", number>;
}

export interface ExecutiveAlertSettings {
  id: string;
  completionRateThreshold: number;
  passRateThreshold: number;
}

// Group Score formula weights (TEAM_GROUP_SCORING_DESIGN.md §5.4/§8.2) —
// admin-editable, same singleton-settings pattern as ExecutiveAlertSettings.
export interface TeamScoringSettings {
  id: string;
  groupScoreModel: "pass-rate" | "deduction" | "hybrid";
  penaltyAtRisk: number;
  penaltyUrgent: number;
  penaltyPerWeek: number;
  penaltyPerWeekCap: number;
}

// ---- Course structure + content upload (Section 1-5 of the content-upload plan) ----

export interface Chapter {
  chapterId: string;
  courseId: string;
  title: string;
  objective?: string;
  order: number;
}

export type LessonType =
  | "Video" | "Document" | "Slide" | "Article" | "Image" | "Demo"
  | "Lab" | "Workshop" | "Assignment" | "Quiz" | "ExternalLink";

// session_attendance — Onsite Training Sessions (ONSITE_TRAINING_SESSION_DESIGN.md)
// — see the api.trainingSessions namespace below.
export type CompletionRule = "manual" | "watch_percent" | "quiz_score" | "submit_required" | "session_attendance";

export interface Lesson {
  lessonId: string;
  chapterId: string;
  title: string;
  type: LessonType;
  durationMinutes?: number;
  completionRule: CompletionRule;
  completionThreshold?: number;
  order: number;
}

// ---- Onsite Training Sessions (ONSITE_TRAINING_SESSION_DESIGN.md) ----
// Mirrors backend/src/training-sessions/*.entity.ts. A Workshop Lesson with
// completionRule "session_attendance" shows a session picker instead of
// normal lesson content (see learning/[id]/page.tsx) — the learner books a
// seat or joins a waitlist on one of these real, dated/located rounds, and
// passing the Lesson requires an admin marking that booking "attended"
// after the fact.
export type TrainingSessionStatus = "scheduled" | "cancelled";
export type TrainingSessionBookingStatus = "confirmed" | "waitlisted" | "cancelled" | "attended" | "no_show";

export interface TrainingSession {
  sessionId: string;
  courseId: string;
  lessonId: string;
  title: string;
  startAt: string;
  endAt?: string;
  location: string;
  capacity: number;
  // ผู้สอน — free-text, optional (older rounds predate this field).
  instructor?: string;
  status: TrainingSessionStatus;
  createdBy: string;
  createdByDisplayName?: string;
  createdAt: string;
}

// GET /training-sessions?lessonId= response shape — real-time seat counts
// plus (only) the caller's own booking, never anyone else's (backend
// deliberately excludes the roster here — see §6 "ไม่โชว์รายชื่อคนอื่น").
export interface TrainingSessionWithCounts extends TrainingSession {
  confirmedCount: number;
  waitlistCount: number;
  seatsRemaining: number;
  myBooking: { bookingId: string; status: TrainingSessionBookingStatus; waitlistPosition?: number } | null;
}

// GET /training-sessions/:id/bookings (admin roster) response shape — real
// names, every status, so the admin UI can group confirmed/waitlisted/
// cancelled and only enable mark-attended/no_show once startAt has passed.
export interface TrainingSessionBooking {
  bookingId: string;
  sessionId: string;
  userId: string;
  userDisplayName?: string;
  status: TrainingSessionBookingStatus;
  bookedAt: string;
  promotedAt?: string;
  decidedAt?: string;
}

export type ContentType = "Video" | "Document" | "Slide" | "Lab" | "H5P";
export type DocumentType =
  | "Manual"
  | "Guide"
  | "Worksheet"
  | "Reference"
  | "Policy"
  | "Installation Guide"
  | "Lab Document"
  | "Course Slide";
export type ContentLanguage = "TH" | "EN" | "TH+EN";
export type ContentStatus = "ready" | "need_review" | "error";
// "learner" = visible to every enrolled learner once published (the only
// behavior that existed before this field). "facilitator_only" hides the
// row from ordinary learners regardless of published/isFreePreview — admin
// only for now (see backend content-file.entity.ts's ContentVisibility
// comment for the full reasoning on that call).
export type ContentVisibility = "learner" | "facilitator_only";

export interface ContentFile {
  contentFileId: string;
  lessonId: string;
  fileName: string;
  contentType: ContentType;
  documentType?: DocumentType;
  language: ContentLanguage;
  title: string;
  description?: string;
  characterCount?: number;
  product?: string;
  category?: string;
  level?: CourseLevel;
  targetAudience?: string[];
  tags?: string[];
  version: string;
  ownerUserId?: string;
  reviewerUserId?: string;
  contentExpiresAt?: string;
  storageKey?: string;
  fileSizeBytes?: number;
  mimeType?: string;
  externalLink?: string;
  status: ContentStatus;
  videoDurationSeconds?: number;
  videoResolution?: string;
  thumbnailStorageKey?: string;
  subtitleStorageKey?: string;
  subtitleFileName?: string;
  requireSequential: boolean;
  isFreePreview: boolean;
  requireReadAcknowledgment: boolean;
  published: boolean;
  visibility: ContentVisibility;
  uploadedBy?: string;
  uploadedAt: string;
}

// ---- Workflow 25: การติดตามวิดีโอ ----
export interface VideoWatchProgress {
  userId: string;
  lessonId: string;
  courseId: string;
  durationSeconds?: number;
  lastPositionSeconds: number;
  watchedSeconds: number;
  watchPercent: number;
  status: "in_progress" | "completed";
  startedAt: string;
  updatedAt: string;
}

// ---- Workflow 26: การอ่านเอกสาร ----
export interface DocumentReadProgress {
  userId: string;
  contentFileId: string;
  lessonId: string;
  courseId: string;
  openCount: number;
  readSeconds: number;
  readPercent: number;
  status: "in_progress" | "completed";
  firstOpenedAt: string;
  lastOpenedAt: string;
}

// ---- File version history (Workflow 14: การแก้ไข Version ของไฟล์) ----

export interface ContentFileVersion {
  versionId: string;
  contentFileId: string;
  versionNumber: string;
  changeSummary?: string;
  fileName: string;
  storageKey: string;
  fileSizeBytes?: number;
  mimeType?: string;
  isCurrent: boolean;
  supersededAt?: string;
  reviewStatus: ReviewStatus;
  reviewComment?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  uploadedBy?: string;
  createdAt: string;
}

// ---- Discussion (Q&A / Knowledge-sharing) ----

export type DiscussionTopicType = "question" | "sharing" | "announcement";
export type DiscussionUrgency = "low" | "normal" | "high";
export type DiscussionVisibility =
  | "public_company"
  | "department"
  | "team"
  | "course"
  | "product_group"
  | "private_support"
  | "management"
  | "admin_only";
export type DiscussionTopicStatus =
  | "draft"
  | "unanswered"
  | "under_review"
  | "answered"
  | "verified"
  | "needs_expert"
  | "resolved"
  | "closed";
export type DiscussionAnswerType =
  | "verification_approach"
  | "solution"
  | "concept_explanation"
  | "project_experience"
  | "reference_doc"
  | "need_more_info";
export type DiscussionConfidenceLabel = "confirmed" | "hypothesis" | "experimental" | "needs_verification" | "version_specific";
export type DiscussionVerificationTier = "community" | "helpful" | "verified";
export type DiscussionAttachmentType = "screenshot" | "log" | "config" | "diagram" | "repro_steps_doc" | "video" | "other";
export type DiscussionReportReason = "off_topic" | "personal_data_leak" | "secret_leak" | "harassment" | "spam" | "duplicate" | "other";

export interface DiscussionCategorySummary {
  categoryId: string;
  key: string;
  name: string;
  description?: string;
  topicCount: number;
  replyCount: number;
  unansweredCount: number;
  latestTopicTitle?: string;
  latestTopicAt?: string;
}

export interface DiscussionTopic {
  topicId: string;
  title: string;
  categoryId: string;
  topicType: DiscussionTopicType;
  authorId: string;
  authorDisplayName?: string;
  authorPosition?: string;
  authorDepartment?: string;
  authorManagerId?: string;
  courseId?: string;
  chapterId?: string;
  productTag?: string;
  relatedSkill?: string;
  urgency: DiscussionUrgency;
  visibility: DiscussionVisibility;
  status: DiscussionTopicStatus;
  isPinned: boolean;
  acceptedReplyId?: string;
  acceptedBy?: string;
  acceptedByDisplayName?: string;
  acceptedAt?: string;
  rootCauseSummary?: string;
  promotedToKnowledgeBase: boolean;
  promotedToKBBy?: string;
  promotedToKBByDisplayName?: string;
  promotedToKBAt?: string;
  body?: string;
  problem?: string;
  desiredOutcome?: string;
  alreadyTried?: string;
  envProduct?: string;
  envVersion?: string;
  envOS?: string;
  envDatabase?: string;
  envNetwork?: string;
  envBrowserClient?: string;
  envDeploymentType?: string;
  ownHypothesis?: string;
  aiAssisted: boolean;
  aiAssistedExplanation?: string;
  confirmedRedacted: boolean;
  confirmedSearchedDuplicates: boolean;
  confirmedNoCustomerData: boolean;
  confirmedAiChecked: boolean;
  confirmedSensitiveReview: boolean;
  viewCount: number;
  replyCount: number;
  createdAt: string;
  updatedAt: string;
  lastActivityAt?: string;
  closedBy?: string;
  closedAt?: string;
  closeReason?: string;
  isRedactedRequested: boolean;
  redactReason?: string;
  isHidden: boolean;
  hiddenReason?: string;
  hiddenBy?: string;
  hiddenByDisplayName?: string;
  hiddenAt?: string;
}

export interface DiscussionReply {
  replyId: string;
  topicId: string;
  parentReplyId?: string;
  authorId: string;
  authorDisplayName?: string;
  authorPosition?: string;
  authorDepartment?: string;
  body: string;
  answerType: DiscussionAnswerType;
  confidenceLabel: DiscussionConfidenceLabel;
  verificationTier: DiscussionVerificationTier;
  helpfulVotes: number;
  verifiedBy?: string;
  verifiedByDisplayName?: string;
  verifiedByProductTag?: string;
  verifiedAt?: string;
  aiAssisted: boolean;
  aiAssistedExplanation?: string;
  mentionedUserIds?: string[];
  reportCount: number;
  isHidden: boolean;
  hiddenReason?: string;
  hiddenBy?: string;
  hiddenByDisplayName?: string;
  hiddenAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DiscussionAttachment {
  attachmentId: string;
  topicId?: string;
  replyId?: string;
  storageKey: string;
  fileName: string;
  mimeType?: string;
  fileSizeBytes?: number;
  attachmentType: DiscussionAttachmentType;
  uploadedBy: string;
  uploadedByDisplayName?: string;
  flaggedForSensitiveInfo: boolean;
  createdAt: string;
}

export interface DiscussionReport {
  reportId: string;
  topicId?: string;
  replyId?: string;
  reportedBy: string;
  reportedByDisplayName?: string;
  reason: DiscussionReportReason;
  details?: string;
  status: "open" | "actioned" | "dismissed";
  resolvedBy?: string;
  resolvedByDisplayName?: string;
  resolvedAt?: string;
  resolutionNote?: string;
  createdAt: string;
}

export interface DiscussionFollowRow {
  id: string;
  userId: string;
  followType: "topic" | "product";
  topicId?: string;
  productTag?: string;
  createdAt: string;
}

export interface DiscussionSavedReplyRow {
  id: string;
  userId: string;
  replyId: string;
  createdAt: string;
}

export interface DiscussionScore {
  points: number;
  breakdown: Record<string, number>;
}

export interface DiscussionManagerDashboard {
  teamSize: number;
  totalQuestions: number;
  unansweredCount: number;
  overSlaCount: number;
  topSkills: { key: string; count: number }[];
  topProducts: { key: string; count: number }[];
  topAnswerers: { userId: string; displayName?: string; count: number }[];
  repeatAskers: { userId: string; displayName?: string; count: number }[];
  kbCandidates: { topicId: string; title: string }[];
  verifiedCount: number;
}

export interface DiscussionModerationLog {
  logId: string;
  targetType: "topic" | "reply" | "user";
  topicId?: string;
  replyId?: string;
  targetUserId?: string;
  action: "hide" | "restore" | "edit" | "suspend_user" | "reopen" | "close" | "delete_attachment" | "redact";
  reason: string;
  actedBy: string;
  actedByDisplayName?: string;
  createdAt: string;
}

export interface DiscussionUserSuspension {
  id: string;
  userId: string;
  suspendedUntil?: string;
  reason: string;
  suspendedBy: string;
  suspendedByDisplayName?: string;
  createdAt: string;
}

export interface DiscussionExecutiveInsights {
  totalTopics: number;
  unansweredCount: number;
  topFrequentTopics: { topicId: string; title: string; viewCount: number }[];
  topSkillGaps: { skill: string; count: number }[];
  topProductIssues: { product: string; count: number }[];
  avgResponseHours: number | null;
  topContributors: { userId: string; displayName?: string; count: number }[];
}

export interface CreateDiscussionTopicInput {
  title: string;
  categoryId: string;
  topicType?: DiscussionTopicType;
  body?: string;
  authorDisplayName?: string;
  courseId?: string;
  chapterId?: string;
  productTag?: string;
  relatedSkill?: string;
  urgency?: DiscussionUrgency;
  visibility?: DiscussionVisibility;
  problem?: string;
  desiredOutcome?: string;
  alreadyTried?: string;
  envProduct?: string;
  envVersion?: string;
  envOS?: string;
  envDatabase?: string;
  envNetwork?: string;
  envBrowserClient?: string;
  envDeploymentType?: string;
  ownHypothesis?: string;
  aiAssisted?: boolean;
  aiAssistedExplanation?: string;
  confirmedRedacted?: boolean;
  confirmedSearchedDuplicates?: boolean;
  confirmedNoCustomerData?: boolean;
  confirmedAiChecked?: boolean;
  confirmedSensitiveReview?: boolean;
  asDraft?: boolean;
}

export interface CreateDiscussionReplyInput {
  body: string;
  answerType: DiscussionAnswerType;
  confidenceLabel: DiscussionConfidenceLabel;
  parentReplyId?: string;
  authorDisplayName?: string;
  authorPosition?: string;
  authorDepartment?: string;
  aiAssisted?: boolean;
  aiAssistedExplanation?: string;
  mentionedUserIds?: string[];
}

// ---- Question Bank (Workflow 15: การสร้าง Question Bank) ----
// Independent, reusable-across-courses questions — distinct from
// AdminQuizQuestion/AdminQuiz above, which stays embedded 1:1 on one course's
// Quiz row. Reuses QuestionType/QuestionDifficulty (already defined above)
// for consistency with the quiz builder's own enums.

export type QuestionBankStatus = "draft" | "pending_review" | "approved" | "rejected";

export interface Product {
  productId: string;
  name: string;
  description?: string;
  status: "active" | "deprecated";
}

export interface QuestionBankItem {
  questionId: string;
  questionCode: string;
  productId: string;
  questionType: QuestionType;
  questionText: string;
  choices: string[];
  correctIndex: number;
  explanation?: string;
  difficulty: QuestionDifficulty;
  skillId?: string;
  weight?: number;
  tags?: string[];
  status: QuestionBankStatus;
  createdBy: string;
  reviewerComment?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateQuestionBankItemInput {
  productId: string;
  questionType: QuestionType;
  questionText: string;
  choices: string[];
  correctIndex: number;
  explanation?: string;
  difficulty: QuestionDifficulty;
  skillId?: string;
  weight?: number;
  tags?: string[];
}

// Mirrors backend/src/pdpa/data-subject-request.entity.ts — a PDPA
// access/erasure/rectification request a person filed for their own data.
export type PdpaRequestType = "access" | "erasure" | "rectification";
export type PdpaRequestStatus = "pending" | "in_progress" | "completed" | "rejected";

export interface PdpaDataSubjectRequest {
  requestId: string;
  userId: string;
  requestType: PdpaRequestType;
  status: PdpaRequestStatus;
  details?: string;
  erasureChecklist?: { table: string; done: boolean }[];
  requestedAt: string;
  handledBy?: string;
  handledAt?: string;
  resolutionNote?: string;
}

// ---- Endpoints (mirrors LMS_Project_Readiness_Package.docx section 1) ----


export interface QuizProtectionEvent {
  type: string;
  questionNo?: number;
  counted?: boolean;
  detail?: string;
  at?: number;
}

export const api = {
  pdpa: {
    getMyConsent: () => request<{
      consentId: string;
      userId: string;
      recordType: "privacy_notice_acknowledgement";
      noticeVersion?: string;
      consentType: "data_processing";
      granted: boolean;
      source?: string;
      createdAt: string;
    } | null>("/pdpa/consent/mine"),
    acknowledgePrivacyNotice: (noticeVersion: string) =>
      request<{ consentId: string; granted: boolean; source?: string; createdAt: string }>("/pdpa/consent", {
        method: "POST",
        body: JSON.stringify({
          granted: true,
          recordType: "privacy_notice_acknowledgement",
          noticeVersion,
          source: `privacy-notice:${noticeVersion}`,
        }),
      }),
    // ยื่นคำขอใช้สิทธิ PDPA ของตัวเอง — ทุก role ยื่นได้ (backend ไม่มี @Roles
    // guard บน route นี้ เพราะเป็นสิทธิ์ของทุกคนที่มีข้อมูลอยู่ในระบบ).
    createRequest: (requestType: PdpaRequestType, details?: string) =>
      request<PdpaDataSubjectRequest>("/pdpa/requests", { method: "POST", body: JSON.stringify({ requestType, details }) }),
    listMine: () => request<PdpaDataSubjectRequest[]>("/pdpa/requests/mine"),
    // Admin-only ด้านล่าง (ดู @Roles("admin") บน backend controller)
    listRequests: (status?: PdpaRequestStatus) =>
      request<PdpaDataSubjectRequest[]>(`/pdpa/requests${status ? `?status=${status}` : ""}`),
    getRequest: (requestId: string) => request<PdpaDataSubjectRequest>(`/pdpa/requests/${requestId}`),
    updateRequest: (
      requestId: string,
      data: { status?: PdpaRequestStatus; resolutionNote?: string; checklistTable?: string }
    ) => request<PdpaDataSubjectRequest>(`/pdpa/requests/${requestId}`, { method: "PATCH", body: JSON.stringify(data) }),
    // Access-request export — เฉพาะคำขอ type "access" ที่สถานะ "in_progress"
    // เท่านั้น (backend enforce ซ้ำ) คืนเป็น JSON ก้อนเดียว ไม่ใช่ไฟล์ที่ backend
    // สร้างไว้ล่วงหน้า จึงห่อเป็นไฟล์ดาวน์โหลดฝั่ง client เอง
    exportRequestData: (requestId: string) => request<Record<string, unknown>>(`/pdpa/requests/${requestId}/export`),
  },
  courses: {
    list: (userId?: string) => request<Course[]>(`/courses${userId ? `?userId=${encodeURIComponent(userId)}` : ""}`).then(prioritizePdpaExam),
    get: (courseId: string, userId?: string) => request<Course>(`/courses/${courseId}${userId ? `?userId=${encodeURIComponent(userId)}` : ""}`),
  },
  enrollments: {
    create: (data: {
      userId: string;
      userDisplayName?: string;
      courseId: string;
      type: "self" | "assigned";
      assignedBy?: string;
    }) => request<Enrollment>("/enrollments", { method: "POST", body: JSON.stringify(data) }),
    mine: (userId: string) => request<Enrollment[]>(`/enrollments?userId=${userId}`),
    assignedByMe: (managerId: string) => request<Enrollment[]>(`/enrollments?assignedBy=${managerId}`),
    markFailed: (enrollmentId: string) => request<void>(`/enrollments/${enrollmentId}/fail`, { method: "PATCH" }),
    markPassed: (enrollmentId: string) => request<void>(`/enrollments/${enrollmentId}/pass`, { method: "PATCH" }),
    updateDueDate: (enrollmentId: string, dueDate: string) =>
      request<Enrollment>(`/enrollments/${enrollmentId}/due-date`, { method: "PATCH", body: JSON.stringify({ dueDate }) }),
    withdraw: (enrollmentId: string, reason?: string) =>
      request<Enrollment>(`/enrollments/${enrollmentId}/withdraw`, { method: "POST", body: JSON.stringify({ reason }) }),
    // "กำหนดวันครบกำหนดของใบรับรอง" widget — examTargetDate: null clears a
    // previously-set date (see EnrollmentsService.updateExamTargetDate).
    updateExamTargetDate: (enrollmentId: string, examTargetDate: string | null) =>
      request<Enrollment>(`/enrollments/${enrollmentId}/exam-target-date`, {
        method: "PATCH",
        body: JSON.stringify({ examTargetDate }),
      }),
  },
  skillGap: {
    forUser: (userId: string) => request<SkillGap[]>(`/skill-gap/${userId}`),
    status: (userId: string) => request<IndividualSkillStatus>(`/skill-gap/${userId}/status`),
    recommendations: (userId: string) => request<RecommendedCourse[]>(`/skill-gap/${userId}/recommendations`),
    learningPath: (userId: string) => request<LearningPath[]>(`/skill-gap/${userId}/learning-path`),
    teamSummary: (managerId: string) =>
      request<TeamSkillGapSummary[]>(`/skill-gap/team/${managerId}`),
    departmentSummary: (department: string) =>
      request<{ competencyName: string; category: string; avgReadiness: number; employeeCount: number }[]>(
        `/skill-gap/department/${department}`
      ),
  },
  skillEvaluations: {
    listForUser: (userId: string) => request<ManagerSkillEvaluation[]>(`/skill-evaluations/${userId}`),
    create: (data: { userId: string; skillName: string; score: number; comment?: string }) =>
      request<ManagerSkillEvaluation>("/skill-evaluations", { method: "POST", body: JSON.stringify(data) }),
  },
  contentReviews: {
    listForCourse: (courseId: string) => request<ContentReview[]>(`/content-reviews/course/${courseId}`),
    submitForReview: (data: { courseId: string; submittedByDisplayName?: string; reviewerId?: string; reviewerDisplayName?: string }) =>
      request<ContentReview>("/content-reviews", { method: "POST", body: JSON.stringify(data) }),
    updateChecklist: (reviewId: string, checklist: Record<string, boolean>) =>
      request<ContentReview>(`/content-reviews/${reviewId}/checklist`, { method: "PATCH", body: JSON.stringify({ checklist }) }),
    submitResult: (reviewId: string, data: { status: ReviewStatus; comment?: string }) =>
      request<ContentReview>(`/content-reviews/${reviewId}/result`, { method: "PATCH", body: JSON.stringify(data) }),
  },
  courseRevisions: {
    listForCourse: (courseId: string) => request<CourseRevision[]>(`/course-revisions/course/${courseId}`),
    create: (courseId: string) => request<CourseRevision>("/course-revisions", { method: "POST", body: JSON.stringify({ courseId }) }),
    updateChangeSummary: (revisionId: string, changeSummary: string) =>
      request<CourseRevision>(`/course-revisions/${revisionId}/change-summary`, { method: "PATCH", body: JSON.stringify({ changeSummary }) }),
    submitForReview: (revisionId: string, data: { reviewerId?: string; reviewerDisplayName?: string }) =>
      request<CourseRevision>(`/course-revisions/${revisionId}/submit-review`, { method: "POST", body: JSON.stringify(data) }),
    publish: (revisionId: string, effectiveDate: string) =>
      request<CourseRevision>(`/course-revisions/${revisionId}/publish`, { method: "POST", body: JSON.stringify({ effectiveDate }) }),
  },
  progress: {
    overall: (userId: string, courseId: string) =>
      request<OverallProgressBreakdown>(`/progress/overall/${userId}/${courseId}`),
    courseEvaluations: (userId: string, courseId: string) =>
      request<ManagerCourseEvaluation[]>(`/progress/course-evaluations/${userId}/${courseId}`),
    createCourseEvaluation: (data: {
      userId: string;
      courseId: string;
      applicationScore: number;
      qualityScore: number;
      behaviorScore: number;
      comment?: string;
      skillScores?: { skillName: string; score: number }[];
    }) => request<ManagerCourseEvaluation>("/progress/course-evaluations", { method: "POST", body: JSON.stringify(data) }),
  },
  skillTargetLevels: {
    list: (position?: string) => request<SkillTargetLevel[]>(`/skill-target-levels${position ? `?position=${encodeURIComponent(position)}` : ""}`),
    set: (data: { position: string; skillName: string; targetLevel: number }) =>
      request<SkillTargetLevel>("/skill-target-levels", { method: "POST", body: JSON.stringify(data) }),
    remove: (targetId: string) => request<void>(`/skill-target-levels/${targetId}`, { method: "DELETE" }),
  },
  manager: {
    assignCourse: (
      courseId: string,
      targetType: AssignmentTargetType,
      targetValue: string,
      assignmentType: AssignmentType,
      dueDate: string,
      reason: string,
      assignedBy: string,
      assignedByDisplayName?: string
    ) =>
      request<{ assignmentId: string; affectedUsers: number; skipped: { userId: string; reason: string }[] }>(`/courses/${courseId}/assign`, {
        method: "POST",
        body: JSON.stringify({ targetType, targetValue, assignmentType, dueDate, reason, assignedBy, assignedByDisplayName }),
      }),
    listAssignments: (courseId: string) => request<LearningAssignment[]>(`/courses/${courseId}/assignments`),
    deleteAssignment: (assignmentId: string) =>
      request<{ revokedEnrollments: number }>(`/courses/assignments/${assignmentId}`, { method: "DELETE" }),
  },
  team: {
    setMembership: (
      userId: string,
      managerId: string,
      position?: string,
      userDisplayName?: string,
      managerDisplayName?: string,
      mentorId?: string,
      mentorDisplayName?: string,
      changedByDisplayName?: string
    ) =>
      request<TeamMembership>(`/team/members/${userId}`, {
        method: "PUT",
        body: JSON.stringify({
          managerId,
          position,
          userDisplayName,
          managerDisplayName,
          mentorId,
          mentorDisplayName,
          changedByDisplayName,
        }),
      }),
    getMembership: (userId: string) => request<TeamMembership | null>(`/team/members/${userId}`),
    listAllMemberships: () => request<TeamMembership[]>("/team/members"),
    listTeam: (managerId: string) => request<TeamMembership[]>(`/team/managers/${managerId}/members`),
    listManagers: () => request<{ managerId: string; managerDisplayName?: string; teamSize: number }[]>("/team/managers"),
    listEmployees: () => request<{ userId: string; userDisplayName?: string; position?: string }[]>("/team/employees"),
    // Admin: people who signed in for the first time lately + what is missing.
    newLogins: (days = 14) =>
      request<
        {
          userId: string;
          name: string;
          email: string | null;
          firstLoginAt: string;
          role: string | null;
          department: string | null;
          supervisor: string | null;
          rosterEmpId: string | null;
          issues: string[];
        }[]
      >(`/staff-roster/new-logins?days=${days}`),
    // Atomic "แต่งตั้งเป็นหัวหน้างาน" workflow — sets the Keycloak role tier
    // to manager AND assigns >=1 direct report in one call (see
    // backend/src/team/team.service.ts's appointManagerWithReports for why
    // this exists as one action instead of 3 separate form boxes).
    appointManager: (
      userId: string,
      data: { reportUserIds: string[]; managerDisplayName?: string; changedByDisplayName?: string }
    ) =>
      request<{ managerId: string; managerDisplayName?: string; reports: TeamMembership[] }>(
        `/team/managers/${userId}/appoint`,
        { method: "POST", body: JSON.stringify(data) }
      ),
    getDashboard: (managerId: string, dateRange: string, product?: string, status?: string) => {
      const params = new URLSearchParams({ managerId, dateRange });
      if (product) params.set("product", product);
      if (status) params.set("status", status);
      return request<TeamDashboardSummary>(`/team/dashboard?${params.toString()}`);
    },
  },
  profile: {
    getSummary: (userId: string) => request<ProfileSummary>(`/profile/${userId}/summary`),
    getGoal: (userId: string) => request<UserGoal>(`/profile/${userId}/goal`),
    setGoal: (userId: string, data: { quarterlyGoalText?: string; weeklyHoursGoal?: number }) =>
      request<UserGoal>(`/profile/${userId}/goal`, { method: "PUT", body: JSON.stringify(data) }),
    getReadiness: (userId: string) => request<ReadinessSummary>(`/profile/${userId}/readiness`),
    listDevelopmentPlan: (userId: string) => request<DevelopmentPlanItemView[]>(`/profile/${userId}/development-plan`),
    createDevelopmentPlanItem: (data: {
      userId: string;
      title: string;
      description?: string;
      responsibleDisplayName?: string;
      goalType?: DevelopmentPlanGoalType;
      relatedCourseId?: string;
      deadline?: string;
      mentorId?: string;
      mentorDisplayName?: string;
      createdBy?: string;
      status?: DevelopmentPlanStatus;
    }) => request<DevelopmentPlanItemView>("/profile/development-plan", { method: "POST", body: JSON.stringify(data) }),
    updateDevelopmentPlanItem: (itemId: string, data: { status?: DevelopmentPlanStatus; title?: string; description?: string; responsibleDisplayName?: string; deadline?: string }) =>
      request<DevelopmentPlanItemView>(`/profile/development-plan/${itemId}`, { method: "PATCH", body: JSON.stringify(data) }),
    deleteDevelopmentPlanItem: (itemId: string) =>
      request<{ itemId: string; deleted: boolean }>(`/profile/development-plan/${itemId}`, { method: "DELETE" }),
    listFeedback: (userId: string) => request<FeedbackNote[]>(`/profile/${userId}/feedback`),
    createFeedback: (data: {
      authorId: string;
      authorDisplayName?: string;
      authorRole: FeedbackAuthorRole;
      recipientId: string;
      text: string;
    }) => request<FeedbackNote>("/profile/feedback", { method: "POST", body: JSON.stringify(data) }),
    acknowledgeFeedback: (feedbackId: string) =>
      request<FeedbackNote>(`/profile/feedback/${feedbackId}/acknowledge`, { method: "PATCH" }),
    listDevelopmentPlanForTeam: (managerId: string) =>
      request<(DevelopmentPlanItemView & { userId: string; userDisplayName?: string })[]>(`/profile/team/${managerId}/development-plan`),
    listFeedbackForTeam: (managerId: string) =>
      request<(FeedbackNote & { recipientDisplayName?: string })[]>(`/profile/team/${managerId}/feedback`),
    updateFeedback: (feedbackId: string, text: string) =>
      request<FeedbackNote>(`/profile/feedback/${feedbackId}`, { method: "PATCH", body: JSON.stringify({ text }) }),
    deleteFeedback: (feedbackId: string) => request<void>(`/profile/feedback/${feedbackId}`, { method: "DELETE" }),
    getSkillSummary: (userId: string, courseId?: string) =>
      request<SkillSummary>(`/profile/${userId}/skill-summary${courseId ? `?courseId=${courseId}` : ""}`),
    getSkillSummaryForTeam: (managerId: string) =>
      request<(SkillSummary & { userId: string; userDisplayName?: string })[]>(`/profile/team/${managerId}/skill-summary`),
    getSkillSummaryForDepartment: (department: string) =>
      request<SkillSummary & { employeeCount: number }>(`/profile/department/${department}/skill-summary`),
    getCareerGoal: (userId: string) => request<CareerGoal | null>(`/profile/${userId}/career-goal`),
    setCareerGoal: (data: { userId: string; targetPosition: string; requiredCourseIds: string[]; setByManagerId?: string; setByManagerDisplayName?: string }) =>
      request<CareerGoal>("/profile/career-goal", { method: "POST", body: JSON.stringify(data) }),
    approveCareerGoal: (userId: string) =>
      request<CareerGoal>(`/profile/career-goal/${userId}/approve`, { method: "PATCH" }),
    listExternalLearning: (userId: string) => request<ExternalLearningRecord[]>(`/profile/${userId}/external-learning`),
    createExternalLearning: (data: { userId: string; institution: string; subject: string; startDate: string; endDate?: string; notes?: string }) =>
      request<ExternalLearningRecord>("/profile/external-learning", { method: "POST", body: JSON.stringify(data) }),
    updateExternalLearning: (
      recordId: string,
      data: { institution?: string; subject?: string; startDate?: string; endDate?: string; notes?: string }
    ) => request<ExternalLearningRecord>(`/profile/external-learning/${recordId}`, { method: "PATCH", body: JSON.stringify(data) }),
    deleteExternalLearning: (recordId: string) =>
      request<{ recordId: string; deleted: boolean }>(`/profile/external-learning/${recordId}`, { method: "DELETE" }),
    uploadExternalLearningCertificate: (recordId: string, form: FormData) =>
      requestForm<ExternalLearningRecord>(`/profile/external-learning/${recordId}/certificate`, form),
    downloadExternalLearningCertificate: (recordId: string) => requestBlob(`/profile/external-learning/${recordId}/certificate`),
  },
  quizAttempts: {
    forUserCourse: (userId: string, courseId: string) =>
      request<QuizAttemptRecord[]>(`/quiz-attempts?userId=${userId}&courseId=${courseId}`),
    detail: (attemptId: string) => request<QuizAttemptDetail>(`/quiz-attempts/${attemptId}/detail`),
    correct: (attemptId: string, data: { score?: number; passed?: boolean }) =>
      request<QuizAttemptRecord>(`/quiz-attempts/${attemptId}`, { method: "PATCH", body: JSON.stringify(data) }),
    setAssignments: (courseId: string) => request<QuizSetAssignments>(`/courses/${courseId}/quiz/sets`),
    assignSet: (courseId: string, userId: string, setIndex: number | null) =>
      request<{ userId: string; courseId: string; assignedSetIndex: number | null }>(
        `/courses/${courseId}/quiz/sets/${encodeURIComponent(userId)}`,
        { method: "PUT", body: JSON.stringify({ setIndex }) }
      ),
  },
  learningResults: {
    list: (query: LearningResultsQuery) => request<LearningResultsResponse>(`/admin/learning-results${toQueryString(query)}`),
    exportXlsx: (query: LearningResultsQuery) => requestBlob(`/admin/learning-results/export${toQueryString(query)}`),
  },
  skillAssessments: {
    courses: () => request<SkillAssessmentCourseOption[]>(`/admin/skill-assessments/courses`),
    get: (query: SkillAssessmentQuery) => request<SkillAssessmentResponse>(`/admin/skill-assessments${toQueryString(query)}`),
    exportXlsx: (query: SkillAssessmentQuery) => requestBlob(`/admin/skill-assessments/export${toQueryString(query)}`),
  },
  analytics: {
    get: (query: AnalyticsQuery) => request<AdminAnalytics>(`/admin/analytics${toQueryString(query)}`),
    exportXlsx: (query: AnalyticsQuery) => requestBlob(`/admin/analytics/export${toQueryString(query)}`),
  },
  notifications: {
    forUser: (userId: string) =>
      request<{ items: Notification[]; unreadCount: number }>(`/notifications/${userId}`),
    markRead: (notificationId: string) =>
      request<Notification>(`/notifications/${notificationId}/read`, { method: "PATCH" }),
    getPreferences: (userId: string) =>
      request<NotificationPreferences>(`/notifications/preferences/${userId}`),
    updatePreferences: (userId: string, dto: Partial<NotificationPreferences>) =>
      request<NotificationPreferences>(`/notifications/preferences/${userId}`, {
        method: "PATCH",
        body: JSON.stringify(dto),
      }),
  },
  enrollmentRequests: {
    create: (userId: string, courseId: string, reason?: string, userDisplayName?: string) =>
      request<EnrollmentRequest>("/enrollment-requests", {
        method: "POST",
        body: JSON.stringify({ userId, courseId, reason, userDisplayName }),
      }),
    mine: (userId: string) => request<EnrollmentRequest[]>(`/enrollment-requests?userId=${userId}`),
    forManager: (managerId: string, status?: string) =>
      request<EnrollmentRequest[]>(
        `/enrollment-requests?managerId=${managerId}${status ? `&status=${status}` : ""}`
      ),
    // Admin-only, org-wide queue (no managerId/userId filter) — approval
    // authority moved from manager to admin, see EnrollmentRequestController.
    all: (status?: string) => request<EnrollmentRequest[]>(`/enrollment-requests${status ? `?status=${status}` : ""}`),
    approve: (requestId: string) => request<EnrollmentRequest>(`/enrollment-requests/${requestId}/approve`, { method: "PATCH" }),
    reject: (requestId: string, reason: string) =>
      request<EnrollmentRequest>(`/enrollment-requests/${requestId}/reject`, {
        method: "PATCH",
        body: JSON.stringify({ reason }),
      }),
  },
  dashboard: {
    executive: (dateRange: string, departmentId?: string, product?: string, category?: string) => {
      const params = new URLSearchParams({ dateRange });
      if (departmentId) params.set("department", departmentId);
      if (product) params.set("product", product);
      if (category) params.set("category", category);
      return request<ExecutiveSummary>(`/dashboard/executive?${params.toString()}`);
    },
    getAlertSettings: () => request<ExecutiveAlertSettings>("/dashboard/alert-settings"),
    updateAlertSettings: (data: { completionRateThreshold?: number; passRateThreshold?: number }) =>
      request<ExecutiveAlertSettings>("/dashboard/alert-settings", { method: "PATCH", body: JSON.stringify(data) }),
    getTeamScoringSettings: () => request<TeamScoringSettings>("/dashboard/team-scoring-settings"),
    updateTeamScoringSettings: (data: {
      groupScoreModel?: "pass-rate" | "deduction" | "hybrid";
      penaltyAtRisk?: number;
      penaltyUrgent?: number;
      penaltyPerWeek?: number;
      penaltyPerWeekCap?: number;
    }) => request<TeamScoringSettings>("/dashboard/team-scoring-settings", { method: "PATCH", body: JSON.stringify(data) }),
  },
  admin: {
    createCourse: (data: {
      shortname: string;
      fullname: string;
      level: CourseLevel;
      summary?: string;
      skillTags?: string[];
      passScore?: number;
      hours?: number;
      prerequisiteCourseId?: string;
      status?: CourseStatus;
      category?: CourseCategory;
      targetAudience?: string[];
      durationUnit?: "hours" | "days";
      formats?: LearningFormat[];
      ownerUserId?: string;
      reviewerUserId?: string;
      version?: string;
      origin?: CourseOrigin;
      provider?: string;
      externalUrl?: string;
      topics?: string[];
      program?: string;
      learningTrack?: string;
      objectives?: string;
      learningOutcome?: string;
    }) => request<{ id: number; shortname: string }>("/courses", { method: "POST", body: JSON.stringify(data) }),
    listAllCourses: () => request<Course[]>("/courses/admin").then(prioritizePdpaExam),
    overview: () => request<AdminOverview>("/admin/overview"),
    updateCourseDetails: (
      courseId: string,
      data: {
        fullname?: string;
        summary?: string;
        titleTh?: string;
        hours?: number;
        durationUnit?: "hours" | "days";
        passScore?: number;
        category?: CourseCategory;
        targetAudience?: string[];
        formats?: LearningFormat[];
        objectives?: string;
        learningOutcome?: string;
        startDate?: string;
        endDate?: string;
      }
    ) => request<Course>(`/courses/${courseId}/details`, { method: "PATCH", body: JSON.stringify(data) }),
    updateCourseSkillTags: (courseId: string, skillTags: string[]) =>
      request<{ courseId: string; skillTags: string[] }>(`/courses/${courseId}/skill-tags`, {
        method: "PATCH",
        body: JSON.stringify({ skillTags }),
      }),
    setCourseStatus: (courseId: string, status: CourseStatus) =>
      request<{ courseId: string; status: CourseStatus }>(`/courses/${courseId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    // หยุดเผยแพร่รายวิชาที่ published อยู่ (เหตุผลไม่บังคับ) — ซ่อนจากแคตตาล็อก
    unpublishCourse: (courseId: string, reason?: string) =>
      request<{ courseId: string; status: CourseStatus; paused: boolean }>(`/courses/${courseId}/unpublish`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      }),
    // เผยแพร่คืนรายวิชาที่หยุดเผยแพร่ไว้ — กดทีเดียว ไม่ผ่านการตรวจเนื้อหาใหม่
    resumeCourse: (courseId: string) =>
      request<{ courseId: string; status: CourseStatus; paused: boolean }>(`/courses/${courseId}/resume`, { method: "POST" }),
    // Workflow 9 ("Program, Level และ Track") — แก้ level/learningTrack/
    // prerequisiteCourseId ของรายวิชาที่มีอยู่แล้วได้ (เดิมตั้งได้แค่ตอนสร้าง)
    updateCurriculumPlacement: (courseId: string, data: { level?: CourseLevel; learningTrack?: string; prerequisiteCourseId?: string }) =>
      request<Course>(`/courses/${courseId}/curriculum-placement`, { method: "PATCH", body: JSON.stringify(data) }),
    setCourseVisibility: (courseId: string, visibility: CourseVisibility, visibleDepartments?: string[]) =>
      request<{ courseId: string; visibility: CourseVisibility; visibleDepartments?: string[] }>(
        `/courses/${courseId}/visibility`,
        { method: "PATCH", body: JSON.stringify({ visibility, visibleDepartments }) }
      ),
    checkPublishReadiness: (courseId: string) => request<PublishReadiness>(`/courses/${courseId}/publish-readiness`),
    publishCourse: (courseId: string) =>
      request<{ courseId: string; status: CourseStatus; version: string; publication: PublicationHistoryEntry }>(
        `/courses/${courseId}/publish`,
        { method: "POST" }
      ),
    getPublicationHistory: (courseId: string) => request<PublicationHistoryEntry[]>(`/courses/${courseId}/publication-history`),
    saveCourseReview: (
      courseId: string,
      data: { checklist?: Record<string, boolean>; comment?: string; status?: ReviewStatus }
    ) =>
      request<{
        reviewChecklist?: Record<string, boolean>;
        reviewComment?: string;
        reviewStatus: ReviewStatus;
        reviewedBy?: string;
        reviewedAt?: string;
      }>(`/courses/${courseId}/review`, { method: "PATCH", body: JSON.stringify(data) }),
    saveQuiz: (
      courseId: string,
      data: {
        passScore: number;
        questions: AdminQuizQuestion[];
        chapterId?: string;
        lessonId?: string;
        examType?: ExamType;
        language?: ContentLanguage;
        title?: string;
        description?: string;
        product?: string;
        level?: CourseLevel;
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
        requireManagerApproval?: boolean;
        protectionLevel?: "off" | "light" | "full";
        secondsPerQuestion?: number | null;
      }
    ) => request<void>(`/courses/${courseId}/quiz`, { method: "POST", body: JSON.stringify(data) }),
    setUserDepartment: (userId: string, department: Department, position?: string, changedByDisplayName?: string) =>
      request<void>(`/departments/users/${userId}`, {
        method: "PUT",
        body: JSON.stringify({ department, position, changedByDisplayName }),
      }),
    getUserDepartment: (userId: string) => request<{ userId: string; department: Department; position?: string } | null>(`/departments/users/${userId}`),
    listAllUserDepartments: () => request<{ userId: string; department: Department; position?: string }[]>("/departments/users"),
    listMandatoryRules: () => request<MandatoryLearningRule[]>("/mandatory-rules"),
    createMandatoryRule: (data: Omit<MandatoryLearningRule, "ruleId" | "createdAt">) =>
      request<MandatoryLearningRule>("/mandatory-rules", { method: "POST", body: JSON.stringify(data) }),
  },
  content: {
    listChapters: (courseId: string) => request<Chapter[]>(`/chapters?courseId=${courseId}`),
    createChapter: (courseId: string, title: string, objective?: string) =>
      request<Chapter>("/chapters", { method: "POST", body: JSON.stringify({ courseId, title, objective }) }),
    updateChapter: (chapterId: string, data: { title?: string; objective?: string }) =>
      request<Chapter>(`/chapters/${chapterId}`, { method: "PATCH", body: JSON.stringify(data) }),
    moveChapter: (chapterId: string, direction: "up" | "down") =>
      request<Chapter[]>(`/chapters/${chapterId}/move`, { method: "POST", body: JSON.stringify({ direction }) }),
    listLessons: (chapterId: string) => request<Lesson[]>(`/lessons?chapterId=${chapterId}`),
    createLesson: (
      chapterId: string,
      title: string,
      type?: LessonType,
      durationMinutes?: number,
      completionRule?: CompletionRule,
      completionThreshold?: number
    ) =>
      request<Lesson>("/lessons", {
        method: "POST",
        body: JSON.stringify({ chapterId, title, type, durationMinutes, completionRule, completionThreshold }),
      }),
    updateLesson: (
      lessonId: string,
      data: { title?: string; type?: LessonType; durationMinutes?: number; completionRule?: CompletionRule; completionThreshold?: number }
    ) => request<Lesson>(`/lessons/${lessonId}`, { method: "PATCH", body: JSON.stringify(data) }),
    moveLesson: (lessonId: string, direction: "up" | "down") =>
      request<Lesson[]>(`/lessons/${lessonId}/move`, { method: "POST", body: JSON.stringify({ direction }) }),
    listFiles: (lessonId: string) => request<ContentFile[]>(`/content-files?lessonId=${lessonId}`),
    listFilesForCourse: (courseId: string, userId?: string) =>
      request<ContentFile[]>(`/content-files/by-course?courseId=${courseId}${userId ? `&userId=${userId}` : ""}`),
    getChapterProgress: (userId: string, courseId: string) =>
      request<string[]>(`/chapters/progress?userId=${userId}&courseId=${courseId}`),
    markChapterComplete: (chapterId: string, userId: string, courseId: string) =>
      request<void>(`/chapters/${chapterId}/complete`, { method: "POST", body: JSON.stringify({ userId, courseId }) }),
    getLessonProgress: (userId: string, courseId: string) =>
      request<string[]>(`/lessons/progress?userId=${userId}&courseId=${courseId}`),
    updateLessonProgress: (lessonId: string, userId: string, courseId: string, watchPercent?: number) =>
      request<{ completed: boolean; blockedReason?: string }>(`/lessons/${lessonId}/progress`, {
        method: "POST",
        body: JSON.stringify({ userId, courseId, watchPercent }),
      }),
    // Round 2: server says whether this learner passed/was certified in the course before.
    getSkipEligibility: (userId: string, courseId: string) =>
      request<{ eligible: boolean }>(`/lessons/skip-eligibility?userId=${userId}&courseId=${courseId}`),
    markLessonPreviouslyCompleted: (lessonId: string, userId: string, courseId: string) =>
      request<{ completed: boolean; blockedReason?: string }>(`/lessons/${lessonId}/mark-previously-completed`, {
        method: "POST",
        body: JSON.stringify({ userId, courseId }),
      }),
    // Workflow 26 (การอ่านเอกสาร)
    recordDocumentOpen: (contentFileId: string, userId: string, lessonId: string, courseId: string) =>
      request<DocumentReadProgress>(`/content-files/${contentFileId}/open`, {
        method: "POST",
        body: JSON.stringify({ userId, lessonId, courseId }),
      }),
    recordReadProgress: (contentFileId: string, userId: string, lessonId: string, courseId: string, deltaSeconds: number) =>
      request<DocumentReadProgress>(`/content-files/${contentFileId}/read-progress`, {
        method: "POST",
        body: JSON.stringify({ userId, lessonId, courseId, deltaSeconds }),
      }),
    getReadProgress: (contentFileId: string, userId: string, courseId: string) =>
      request<DocumentReadProgress | null>(`/content-files/${contentFileId}/read-progress?userId=${userId}&courseId=${courseId}`),
    recordWatchProgress: (
      lessonId: string,
      userId: string,
      courseId: string,
      positionSeconds: number,
      deltaWatchedSeconds: number,
      durationSeconds?: number
    ) =>
      request<VideoWatchProgress>(`/lessons/${lessonId}/watch-progress`, {
        method: "POST",
        body: JSON.stringify({ userId, courseId, positionSeconds, deltaWatchedSeconds, durationSeconds }),
      }),
    getWatchProgress: (lessonId: string, userId: string, courseId: string) =>
      request<VideoWatchProgress | null>(`/lessons/${lessonId}/watch-progress?userId=${userId}&courseId=${courseId}`),
    resetChapterProgress: (userId: string, courseId: string, adminOverride = false) =>
      request<{ userId: string; courseId: string; reset: boolean; reason: "manual_admin" | "self_service" }>("/chapters/reset", {
        method: "POST",
        body: JSON.stringify({ userId, courseId, adminOverride }),
      }),
    getResetStatus: (userId: string, courseId: string) =>
      request<ResetGate>(`/chapters/reset-status?userId=${userId}&courseId=${courseId}`),
    upload: (form: FormData) => requestForm<ContentFile>("/content-files", form),
    uploadVersion: (contentFileId: string, file: File, versionNumber: string, changeSummary?: string) => {
      const form = new FormData();
      form.append("file", file);
      form.append("versionNumber", versionNumber);
      if (changeSummary) form.append("changeSummary", changeSummary);
      return requestForm<ContentFileVersion>(`/content-files/${contentFileId}/versions`, form);
    },
    listVersions: (contentFileId: string) => request<ContentFileVersion[]>(`/content-files/${contentFileId}/versions`),
    reviewVersion: (versionId: string, reviewStatus: ReviewStatus, reviewComment?: string) =>
      request<ContentFileVersion>(`/content-files/versions/${versionId}/review`, {
        method: "PATCH",
        body: JSON.stringify({ reviewStatus, reviewComment }),
      }),
    promoteVersion: (versionId: string) =>
      request<ContentFile>(`/content-files/versions/${versionId}/promote`, { method: "POST" }),
    setStatus: (contentFileId: string, status: ContentStatus) =>
      request<ContentFile>(`/content-files/${contentFileId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    remove: (contentFileId: string) =>
      request<{ contentFileId: string; deleted: boolean }>(`/content-files/${contentFileId}`, { method: "DELETE" }),
    download: (contentFileId: string) => requestBlob(`/content-files/${contentFileId}/download`),
    // Presigned MinIO URL — used by the video player (learning/[id]/page.tsx)
    // instead of download() above: the browser then talks to MinIO directly
    // (Range-request seeking, no proxying through this backend). Access
    // control happens server-side at the point this URL is generated, same
    // check as download() — see ContentController.presignedUrl.
    getPresignedUrl: (contentFileId: string) =>
      request<{ url: string; expiresInSeconds: number; file: ContentFile }>(`/content-files/${contentFileId}/presigned-url`),
    downloadThumbnail: (contentFileId: string) => requestBlob(`/content-files/${contentFileId}/thumbnail`),
    downloadSubtitle: (contentFileId: string) => requestBlob(`/content-files/${contentFileId}/subtitle`),
    setPublished: (contentFileId: string, published: boolean) =>
      request<ContentFile>(`/content-files/${contentFileId}/publish`, { method: "PATCH", body: JSON.stringify({ published }) }),
    setVisibility: (contentFileId: string, visibility: ContentVisibility) =>
      request<ContentFile>(`/content-files/${contentFileId}/visibility`, { method: "PATCH", body: JSON.stringify({ visibility }) }),
    acknowledge: (contentFileId: string) =>
      request<{ ackId: string; contentFileId: string; userId: string; acknowledgedAt: string }>(
        `/content-files/${contentFileId}/acknowledge`,
        { method: "POST" }
      ),
    getAcknowledgment: (contentFileId: string) =>
      request<{ ackId: string; contentFileId: string; userId: string; acknowledgedAt: string } | null>(
        `/content-files/${contentFileId}/acknowledge`
      ),
  },
  quiz: {
    myScores: (userId: string) => request<Record<string, number>>(`/quiz-attempts/${userId}/scores`),
    forAdmin: (courseId: string) => request<AdminQuiz | null>(`/courses/${courseId}/quiz/admin`),
    forLearner: (courseId: string, userId?: string) =>
      request<{
        quizId: string;
        title?: string;
        examType?: ExamType;
        passScore: number;
        timeLimitMinutes?: number;
        maxAttempts?: number;
        attemptsUsed?: number;
        showScoreImmediately: boolean;
        preventBacktrack: boolean;
        isScenarioBased: boolean;
        requireLessonComplete: boolean;
        protectionLevel?: "off" | "light" | "full";
        secondsPerQuestion?: number;
        questionOrder: number[];
        questions: QuizQuestion[];
      } | null>(`/courses/${courseId}/quiz${userId ? `?userId=${userId}` : ""}`),
    // Starts (or resumes) an in-progress Assessment Attempt — same shape as
    // forLearner() above, plus draftId + answers already autosaved so a
    // refresh/reopen restores exactly where the learner left off.
    start: (courseId: string, userId: string) =>
      request<{
        quizId: string;
        title?: string;
        examType?: ExamType;
        passScore: number;
        timeLimitMinutes?: number;
        maxAttempts?: number;
        attemptsUsed?: number;
        showScoreImmediately: boolean;
        preventBacktrack: boolean;
        isScenarioBased: boolean;
        requireLessonComplete: boolean;
        protectionLevel?: "off" | "light" | "full";
        secondsPerQuestion?: number;
        questionOrder: number[];
        questions: QuizQuestion[];
        draftId: string;
        answers: number[];
      } | null>(`/courses/${courseId}/quiz/start`, { method: "POST", body: JSON.stringify({ userId }) }),
    // Autosaves one answered question (Section: "บันทึกคำตอบชั่วคราว") — fired
    // on every choice change so a closed tab/refresh never loses answers
    // already picked, without waiting for the final submit().
    saveDraftAnswer: (courseId: string, userId: string, questionIndex: number, choiceIndex: number) =>
      request<{ saved: true }>(`/courses/${courseId}/quiz/draft`, {
        method: "PATCH",
        body: JSON.stringify({ userId, questionIndex, choiceIndex }),
      }),
    // Browser-observed exam events (tab switch, copy attempt, ...) — review signal only,
    // never affects the score. The server ignores PDPA and protection-off quizzes.
    recordEvents: (courseId: string, data: { userId: string; draftId?: string; events: QuizProtectionEvent[] }) =>
      request<{ stored: number }>(`/courses/${courseId}/quiz/events`, { method: "POST", body: JSON.stringify(data) }),
    // Admin only: the exam-event log of one learner in one course (read-only).
    events: (courseId: string, userId: string) =>
      request<QuizEventRecord[]>(`/courses/${courseId}/quiz/events?userId=${encodeURIComponent(userId)}`),
    // Learner closed the quiz modal without submitting — discards the
    // in-progress draft so the next open draws a fresh question/choice
    // shuffle instead of resuming the same frozen order (see backend
    // QuizService.abandonDraft's comment for why this is a separate signal
    // from an accidental page refresh, which should keep resuming).
    abandon: (courseId: string, userId: string) =>
      request<{ ok: true }>(`/courses/${courseId}/quiz/abandon`, { method: "POST", body: JSON.stringify({ userId }) }),
    submit: (
      courseId: string,
      data: {
        userId: string;
        userDisplayName: string;
        courseTitle: string;
        enrollmentId: string;
        answers: number[];
        presentedIndices?: number[];
        tabSwitchCount?: number;
      }
    ) =>
      request<{
        score: number;
        passed: boolean;
        certificateId?: string;
        // Workflow 29 ขั้นตอน "แสดงสิ่งที่ยังขาด" — set only when passed but
        // no certificateId came back (something else still gates the cert).
        certificatePending?: boolean;
        certificateBlockedReasons?: string[];
        correctAnswers?: number[];
        explanations?: (string | undefined)[];
        skillBreakdown?: SkillBreakdownEntry[];
        quizAttemptId?: string;
      }>(`/courses/${courseId}/quiz/submit`, { method: "POST", body: JSON.stringify(data) }),
    // Workflow 16 ขั้นตอน 12 "Publish Assessment" — distinct from saveQuiz
    // (admin.saveQuiz below), which never changes publish status on its own.
    publish: (courseId: string) => request<AdminQuiz>(`/courses/${courseId}/quiz/publish`, { method: "PATCH" }),
    unpublish: (courseId: string) => request<AdminQuiz>(`/courses/${courseId}/quiz/unpublish`, { method: "PATCH" }),
  },
  knowledgeCheck: {
    // Returns null when none exists yet OR it's still 'draft' — same
    // "absence = don't render" contract as api.quiz.forLearner.
    forLearner: (lessonId: string) => request<KnowledgeCheck | null>(`/lessons/${lessonId}/knowledge-check`),
    forAdmin: (lessonId: string) => request<KnowledgeCheck | null>(`/lessons/${lessonId}/knowledge-check/admin`),
    upsert: (lessonId: string, data: { questions: KnowledgeCheckQuestion[]; courseId?: string; title?: string }) =>
      request<KnowledgeCheck>(`/lessons/${lessonId}/knowledge-check`, { method: "POST", body: JSON.stringify(data) }),
    publish: (lessonId: string) => request<KnowledgeCheck>(`/lessons/${lessonId}/knowledge-check/publish`, { method: "PATCH" }),
    unpublish: (lessonId: string) => request<KnowledgeCheck>(`/lessons/${lessonId}/knowledge-check/unpublish`, { method: "PATCH" }),
    remove: (lessonId: string) => request<void>(`/lessons/${lessonId}/knowledge-check`, { method: "DELETE" }),
  },
  certificates: {
    mine: () => request<Certificate[]>("/certificates/mine"),
    forPreview: (userId: string) => request<Certificate[]>(`/certificates/for-user/${encodeURIComponent(userId)}`),
    downloadPdf: (certificateId: string) => requestBlob(`/certificates/${certificateId}/pdf`),
    // Workflow 29 (การออก Certificate) ขั้นตอน "สร้าง Verification Code" —
    // @Public() on the backend, called from the unauthenticated /verify/[code]
    // page, so this goes through plain fetch rather than request() (which
    // would try to read a NextAuth session that a truly anonymous visitor
    // never has — harmless either way since accessToken is simply omitted,
    // but this makes the "no login needed" contract explicit at the call site).
    verify: async (code: string) => {
      const res = await fetch(`/api/certificates/verify/${encodeURIComponent(code)}`);
      if (!res.ok) {
        const body = await res.text();
        throw new Error(parseErrorMessage(body));
      }
      return res.json() as Promise<{
        valid: boolean;
        // A certificate pulled back by CertificatesService.revokeForCourseReset
        // (learner was reset to chapter 1 after this was issued) — distinct
        // from `expired`, so the verify page can tell the two apart instead
        // of both just collapsing into "invalid".
        revoked: boolean;
        certificateNumber: string;
        userDisplayName: string;
        courseTitle: string;
        issuedAt: string;
        expiresAt: string;
        expired: boolean;
      }>;
    },
    // Confirmed engineering decision (2026-08-26): a learner passing no
    // longer issues a real certificate instantly — it queues a pending-
    // approval row instead (see backend's CertificatesService), shown here
    // on the admin's employee-profile page ("อนุมัติใบประกาศนียบัตร"
    // section) with an approve action. Both routes are @Roles("admin") on
    // the backend — same enforcement boundary as forPreview above.
    pendingApprovalsForUser: (userId: string) =>
      request<CertificateApproval[]>(`/certificates/pending-approvals/${encodeURIComponent(userId)}`),
    pendingApprovals: () => request<CertificateApproval[]>("/certificates/pending-approvals"),
    approve: (approvalId: string) =>
      request<Certificate>(`/certificates/approvals/${encodeURIComponent(approvalId)}/approve`, { method: "POST" }),
  },
  // ขั้น "ปฏิบัติจริง" — hands-on assessment gate between quiz pass and
  // certificate issuance (mirrors backend/src/practical/practical.module.ts).
  practical: {
    listForCourse: (courseId: string) => request<PracticalAssessment[]>(`/practical/courses/${courseId}`),
    createAssessment: (data: {
      courseId: string;
      title: string;
      instructions: string;
      deliverables: string;
      passCriteria?: string;
      expectedResult?: string;
      maxScore?: number;
      rubric?: PracticalRubricItem[];
      isRequired?: boolean;
      sortOrder?: number;
      skillTags?: string[];
    }) => request<PracticalAssessment>("/practical/assessments", { method: "POST", body: JSON.stringify(data) }),
    updateAssessment: (
      assessmentId: string,
      data: Partial<Omit<PracticalAssessment, "assessmentId" | "courseId" | "createdAt" | "createdBy" | "isPublished" | "publishedAt">>
    ) => request<PracticalAssessment>(`/practical/assessments/${assessmentId}`, { method: "PATCH", body: JSON.stringify(data) }),
    deleteAssessment: (assessmentId: string) =>
      request<void>(`/practical/assessments/${assessmentId}`, { method: "DELETE" }),
    publish: (assessmentId: string) =>
      request<PracticalAssessment>(`/practical/assessments/${assessmentId}/publish`, { method: "POST" }),
    unpublish: (assessmentId: string) =>
      request<PracticalAssessment>(`/practical/assessments/${assessmentId}/unpublish`, { method: "POST" }),
    submit: (assessmentId: string, data: { submissionText?: string; submissionLink?: string }) =>
      request<PracticalAttempt>(`/practical/assessments/${assessmentId}/submit`, { method: "POST", body: JSON.stringify(data) }),
    myAttempts: (courseId?: string) =>
      request<PracticalAttempt[]>(`/practical/attempts/mine${courseId ? `?courseId=${courseId}` : ""}`),
    pendingAttempts: () => request<PracticalAttempt[]>("/practical/attempts/pending"),
    myScore: (courseId?: string) =>
      request<PracticalScoreSummary[]>(`/practical/score/mine${courseId ? `?courseId=${courseId}` : ""}`),
    review: (
      attemptId: string,
      data: { status: "passed" | "failed"; comment?: string; score?: number; rubricScores?: PracticalRubricScore[] }
    ) => request<PracticalAttempt>(`/practical/attempts/${attemptId}/review`, { method: "PATCH", body: JSON.stringify(data) }),
    attachments: {
      list: (attemptId: string) => request<PracticalAttemptAttachment[]>(`/practical/attempts/${attemptId}/attachments`),
      upload: (attemptId: string, form: FormData) => requestForm<PracticalAttemptAttachment>(`/practical/attempts/${attemptId}/attachments`, form),
      download: (attachmentId: string) => requestBlob(`/practical/attachments/${attachmentId}/download`),
      remove: (attachmentId: string) => request<void>(`/practical/attachments/${attachmentId}`, { method: "DELETE" }),
    },
  },
  competency: {
    list: () => request<CompetencySkill[]>("/competency-skills"),
    addSkill: (competencyId: string, name: string) =>
      request<CompetencySkill>("/competency-skills", { method: "POST", body: JSON.stringify({ competencyId, name }) }),
    listCompetencies: () => request<Competency[]>("/competencies"),
    createCompetency: (name: string, description?: string) =>
      request<Competency>("/competencies", { method: "POST", body: JSON.stringify({ name, description }) }),
    updateCompetency: (competencyId: string, data: { name?: string; description?: string; status?: CompetencyStatus }) =>
      request<Competency>(`/competencies/${competencyId}`, { method: "PATCH", body: JSON.stringify(data) }),
  },
  library: {
    listProducts: () => request<Product[]>("/library/products"),
  },
  skillMapping: {
    getForCourse: (courseId: string) => request<CourseSkillWeight[]>(`/skill-mapping/courses/${courseId}/skills`),
    setForCourse: (courseId: string, weights: { skillName: string; weight: number }[]) =>
      request<CourseSkillWeight[]>(`/skill-mapping/courses/${courseId}/skills`, {
        method: "PUT",
        body: JSON.stringify({ weights }),
      }),
    overview: () => request<CourseSkillOverview>("/skill-mapping/overview"),
    setProductTemplate: (product: string, weights: { skillName: string; weight: number }[]) =>
      request<unknown>(`/skill-mapping/products/${encodeURIComponent(product)}/template`, {
        method: "PUT",
        body: JSON.stringify({ weights }),
      }),
    getTotalForSkill: (skillName: string) =>
      request<{ skillName: string; total: number }>(`/skill-mapping/skills/${encodeURIComponent(skillName)}/total`),
  },
  questionBank: {
    create: (data: CreateQuestionBankItemInput) =>
      request<QuestionBankItem>("/question-bank", { method: "POST", body: JSON.stringify(data) }),
    list: (filters?: { status?: string; productId?: string; skillId?: string; difficulty?: string }) => {
      const params = new URLSearchParams();
      if (filters?.status) params.set("status", filters.status);
      if (filters?.productId) params.set("productId", filters.productId);
      if (filters?.skillId) params.set("skillId", filters.skillId);
      if (filters?.difficulty) params.set("difficulty", filters.difficulty);
      const qs = params.toString();
      return request<QuestionBankItem[]>(`/question-bank${qs ? `?${qs}` : ""}`);
    },
    get: (id: string) => request<QuestionBankItem>(`/question-bank/${id}`),
    update: (id: string, data: Partial<CreateQuestionBankItemInput>) =>
      request<QuestionBankItem>(`/question-bank/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    submit: (id: string) => request<QuestionBankItem>(`/question-bank/${id}/submit`, { method: "POST" }),
    decide: (id: string, status: "approved" | "rejected", reviewerComment?: string) =>
      request<QuestionBankItem>(`/question-bank/${id}/decide`, { method: "PATCH", body: JSON.stringify({ status, reviewerComment }) }),
    remove: (id: string) => request<void>(`/question-bank/${id}`, { method: "DELETE" }),
  },
  roleTiers: {
    list: () => request<RoleTierDefinition[]>("/role-tiers"),
    addPosition: (roleTier: RoleTier, position: string) =>
      request<RoleTierDefinition>(`/role-tiers/${roleTier}/positions`, { method: "POST", body: JSON.stringify({ roleTier, position }) }),
    // Workflow 7 ("Role และ Permission") ขั้นตอน "กำหนด Permission Default"
    updatePermissions: (roleTier: RoleTier, permissions: string[]) =>
      request<RoleTierDefinition>(`/role-tiers/${roleTier}/permissions`, { method: "PATCH", body: JSON.stringify({ permissions }) }),
  },
  permissions: {
    listUsers: () =>
      request<{ userId: string; userDisplayName: string; roleTier: RoleTier; roles: RoleTier[]; enabled: boolean; online: boolean }[]>(
        "/permissions/users"
      ),
    getEffective: (userId: string, roleTier: RoleTier) =>
      request<EffectivePermissions>(`/permissions/${userId}?roleTier=${roleTier}`),
    setOverride: (
      userId: string,
      data: { permissionKey: string; granted: boolean; userDisplayName?: string; setByAdminDisplayName?: string }
    ) => request<void>(`/permissions/${userId}`, { method: "POST", body: JSON.stringify(data) }),
    removeOverride: (userId: string, permissionKey: string) =>
      request<void>(`/permissions/${userId}/${encodeURIComponent(permissionKey)}`, { method: "DELETE" }),
    getRoleTier: (userId: string) => request<{ roleTier?: RoleTier }>(`/permissions/${userId}/role-tier`),
    // Role tier this user held before any admin-driven change (see
    // permissions.controller.ts) — undefined means it's never been changed
    // via this app, i.e. the current value already IS the original.
    getOriginalRoleTier: (userId: string) =>
      request<{ originalRoleTier?: RoleTier }>(`/permissions/${userId}/role-tier/original`),
    setRoleTier: (
      userId: string,
      data: { roleTier: RoleTier; changedByDisplayName?: string; targetUserDisplayName?: string }
    ) => request<void>(`/permissions/${userId}/role-tier`, { method: "POST", body: JSON.stringify(data) }),
    resetPassword: (userId: string) =>
      request<{ temporaryPassword: string }>(`/permissions/${userId}/reset-password`, { method: "POST" }),
  },
  // Real-time "online" status (see components/PresenceHeartbeat.tsx) — a
  // Postgres last-seen heartbeat, not Redis/WebSocket. Every logged-in role
  // sends this, not just admin, so the admin directory can see everyone
  // else's status (see permissions.listUsers()'s `online` field).
  presence: {
    heartbeat: () => request<{ ok: true }>("/presence/heartbeat", { method: "POST" }),
  },
  audit: {
    listForUser: (userId: string) =>
      request<
        {
          logId: string;
          targetUserId: string;
          targetUserDisplayName?: string;
          field: "department" | "position" | "managerId" | "mentorId" | "role" | "accountStatus";
          oldValue?: string;
          newValue?: string;
          changedBy: string;
          changedByDisplayName?: string;
          createdAt: string;
        }[]
      >(`/audit/users/${userId}`),
    // Logged once per "view as employee" switch (see
    // frontend/lib/useEffectiveUserId.ts) — not on every subsequent API call
    // made while previewing that employee.
    logImpersonation: (data: {
      targetUserId: string;
      targetDisplayName?: string;
      adminDisplayName?: string;
      route?: string;
    }) => request<void>("/audit/impersonation", { method: "POST", body: JSON.stringify(data) }),
    listImpersonation: () =>
      request<
        {
          logId: string;
          adminUserId: string;
          adminDisplayName?: string;
          targetUserId: string;
          targetDisplayName?: string;
          route?: string;
          createdAt: string;
        }[]
      >("/audit/impersonation"),
  },
  discussion: {
    categories: {
      list: () => request<DiscussionCategorySummary[]>("/discussion/categories"),
      create: (key: string, name: string, description?: string) =>
        request<DiscussionCategorySummary>("/discussion/categories", {
          method: "POST",
          body: JSON.stringify({ key, name, description }),
        }),
      remove: (categoryId: string) => request<void>(`/discussion/categories/${categoryId}`, { method: "DELETE" }),
    },
    topics: {
      similar: (title: string) =>
        request<{ topicId: string; title: string; status: DiscussionTopicStatus }[]>(
          `/discussion/topics/similar?title=${encodeURIComponent(title)}`
        ),
      list: (filters: { categoryId?: string; courseId?: string; productTag?: string; mine?: boolean; q?: string } = {}) => {
        const params = new URLSearchParams();
        if (filters.categoryId) params.set("categoryId", filters.categoryId);
        if (filters.courseId) params.set("courseId", filters.courseId);
        if (filters.productTag) params.set("productTag", filters.productTag);
        if (filters.mine) params.set("mine", "true");
        if (filters.q?.trim()) params.set("q", filters.q.trim());
        const qs = params.toString();
        return request<DiscussionTopic[]>(`/discussion/topics${qs ? `?${qs}` : ""}`);
      },
      get: (id: string) => request<DiscussionTopic>(`/discussion/topics/${id}`),
      create: (data: CreateDiscussionTopicInput) =>
        request<DiscussionTopic>("/discussion/topics", { method: "POST", body: JSON.stringify(data) }),
      setStatus: (id: string, status: DiscussionTopicStatus) =>
        request<DiscussionTopic>(`/discussion/topics/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
      resolve: (id: string, rootCauseSummary: string, acceptedReplyId: string) =>
        request<DiscussionTopic>(`/discussion/topics/${id}/resolve`, {
          method: "POST",
          body: JSON.stringify({ rootCauseSummary, acceptedReplyId }),
        }),
      close: (id: string, closeReason: string, userDisplayName?: string) =>
        request<DiscussionTopic>(`/discussion/topics/${id}/close`, {
          method: "POST",
          body: JSON.stringify({ closeReason, userDisplayName }),
        }),
      reopen: (id: string) => request<DiscussionTopic>(`/discussion/topics/${id}/reopen`, { method: "POST" }),
      // Workflow 33 ("Discussion") ขั้นตอน "เผยแพร่หัวข้อ"
      publish: (id: string) => request<DiscussionTopic>(`/discussion/topics/${id}/publish`, { method: "POST" }),
      pin: (id: string, isPinned: boolean) =>
        request<DiscussionTopic>(`/discussion/topics/${id}/pin`, { method: "POST", body: JSON.stringify({ isPinned }) }),
      promoteToKb: (id: string, userDisplayName?: string) =>
        request<DiscussionTopic>(`/discussion/topics/${id}/promote-to-kb`, {
          method: "POST",
          body: JSON.stringify({ userDisplayName }),
        }),
    },
    replies: {
      list: (topicId: string) => request<DiscussionReply[]>(`/discussion/topics/${topicId}/replies`),
      create: (topicId: string, data: CreateDiscussionReplyInput) =>
        request<DiscussionReply>(`/discussion/topics/${topicId}/replies`, { method: "POST", body: JSON.stringify(data) }),
      voteHelpful: (id: string) => request<DiscussionReply>(`/discussion/replies/${id}/vote-helpful`, { method: "POST" }),
      verify: (id: string, userDisplayName?: string) =>
        request<DiscussionReply>(`/discussion/replies/${id}/verify`, { method: "POST", body: JSON.stringify({ userDisplayName }) }),
      unverify: (id: string) => request<DiscussionReply>(`/discussion/replies/${id}/unverify`, { method: "POST" }),
      accept: (id: string) => request<DiscussionReply>(`/discussion/replies/${id}/accept`, { method: "POST" }),
    },
    attachments: {
      list: (topicId?: string, replyId?: string) => {
        const params = new URLSearchParams();
        if (topicId) params.set("topicId", topicId);
        if (replyId) params.set("replyId", replyId);
        return request<DiscussionAttachment[]>(`/discussion/attachments?${params.toString()}`);
      },
      upload: (form: FormData) => requestForm<DiscussionAttachment>("/discussion/attachments", form),
      download: (attachmentId: string) => requestBlob(`/discussion/attachments/${attachmentId}/download`),
      remove: (attachmentId: string) => request<void>(`/discussion/attachments/${attachmentId}`, { method: "DELETE" }),
    },
    follow: {
      followedTopics: () => request<DiscussionFollowRow[]>("/discussion/me/followed-topics"),
      followTopic: (topicId: string) => request<void>(`/discussion/topics/${topicId}/follow`, { method: "POST" }),
      unfollowTopic: (topicId: string) => request<void>(`/discussion/topics/${topicId}/follow`, { method: "DELETE" }),
      followProduct: (tag: string) => request<void>(`/discussion/products/${encodeURIComponent(tag)}/follow`, { method: "POST" }),
      unfollowProduct: (tag: string) => request<void>(`/discussion/products/${encodeURIComponent(tag)}/follow`, { method: "DELETE" }),
      savedReplies: () => request<DiscussionSavedReplyRow[]>("/discussion/me/saved-replies"),
      saveReply: (replyId: string) => request<void>(`/discussion/replies/${replyId}/save`, { method: "POST" }),
      unsaveReply: (replyId: string) => request<void>(`/discussion/replies/${replyId}/save`, { method: "DELETE" }),
    },
    moderation: {
      createReport: (data: { topicId?: string; replyId?: string; reason: DiscussionReportReason; details?: string; reportedByDisplayName?: string }) =>
        request<DiscussionReport>("/discussion/reports", { method: "POST", body: JSON.stringify(data) }),
      listReports: (status?: "open" | "actioned" | "dismissed") =>
        request<DiscussionReport[]>(`/discussion/reports${status ? `?status=${status}` : ""}`),
      resolveReport: (id: string, status: "actioned" | "dismissed", resolvedByDisplayName?: string, resolutionNote?: string) =>
        request<DiscussionReport>(`/discussion/reports/${id}/resolve`, {
          method: "POST",
          body: JSON.stringify({ status, resolvedByDisplayName, resolutionNote }),
        }),
      hideReply: (id: string, reason: string, actedByDisplayName?: string) =>
        request<void>(`/discussion/replies/${id}/hide`, { method: "POST", body: JSON.stringify({ reason, actedByDisplayName }) }),
      restoreReply: (id: string, reason: string, actedByDisplayName?: string) =>
        request<void>(`/discussion/replies/${id}/restore`, { method: "POST", body: JSON.stringify({ reason, actedByDisplayName }) }),
      // Workflow 33 ขั้นตอน "ซ่อนหรือลบ" — the topic-level counterpart to hideReply/restoreReply above
      hideTopic: (id: string, reason: string, actedByDisplayName?: string) =>
        request<void>(`/discussion/topics/${id}/hide`, { method: "POST", body: JSON.stringify({ reason, actedByDisplayName }) }),
      deleteTopic: (id: string, reason: string, actedByDisplayName?: string) =>
        request<void>(`/discussion/topics/${id}`, { method: "DELETE", body: JSON.stringify({ reason, actedByDisplayName }) }),
      restoreTopic: (id: string, reason: string, actedByDisplayName?: string) =>
        request<void>(`/discussion/topics/${id}/restore`, { method: "POST", body: JSON.stringify({ reason, actedByDisplayName }) }),
      suspendUser: (userId: string, reason: string, suspendedByDisplayName?: string, days?: number) =>
        request<void>(`/discussion/users/${userId}/suspend`, {
          method: "POST",
          body: JSON.stringify({ reason, suspendedByDisplayName, days }),
        }),
      liftSuspension: (userId: string, reason: string, actedByDisplayName?: string) =>
        request<void>(`/discussion/users/${userId}/lift-suspension`, {
          method: "POST",
          body: JSON.stringify({ reason, actedByDisplayName }),
        }),
      score: (userId: string) => request<DiscussionScore>(`/discussion/score/${userId}`),
      managerDashboard: (managerId: string) => request<DiscussionManagerDashboard>(`/discussion/manager-dashboard?managerId=${managerId}`),
      executiveInsights: () => request<DiscussionExecutiveInsights>("/discussion/executive-insights"),
      moderationLogs: () => request<DiscussionModerationLog[]>("/discussion/moderation-logs"),
      suspensions: () => request<DiscussionUserSuspension[]>("/discussion/suspensions"),
    },
  },
  ratings: {
    rate: (courseId: string, rating: number, comment?: string) =>
      request<CourseRating>("/ratings", { method: "POST", body: JSON.stringify({ courseId, rating, comment }) }),
    mine: (courseId: string) => request<CourseRating | null>(`/ratings/mine?courseId=${courseId}`),
    summary: (courseId: string) => request<CourseRatingSummary>(`/courses/${courseId}/ratings/summary`),
  },
  bulkImport: {
    // Single-user create (admin/users "add one employee" form) — same
    // /org-units/employees resource the CSV upload below posts a batch to,
    // just one row at a time with server-side validation instead of a file.
    createEmployee: (data: {
      username: string;
      firstName?: string;
      lastName?: string;
      email?: string;
      roleLevel: RoleTier;
      orgUnitId: string;
      department: Department;
      position?: string;
      createdByDisplayName?: string;
    }) => request<CreateEmployeeResult>("/org-units/employees", { method: "POST", body: JSON.stringify(data) }),
    getEmployeeStatus: (userId: string) => request<EmployeeAccountStatus>(`/org-units/employees/${userId}/status`),
    listPendingDeletions: () => request<UserDeletionSummary[]>("/org-units/employees/deletions/pending"),
    scheduleDeletion: (userId: string, data?: { changedByDisplayName?: string; targetUserDisplayName?: string }) =>
      request<UserDeletionSummary>(`/org-units/employees/${userId}/schedule-deletion`, {
        method: "POST",
        body: JSON.stringify(data ?? {}),
      }),
    cancelDeletion: (userId: string, data?: { changedByDisplayName?: string; targetUserDisplayName?: string }) =>
      request<{ userId: string; enabled: boolean; status: "cancelled" }>(`/org-units/employees/${userId}/cancel-deletion`, {
        method: "POST",
        body: JSON.stringify(data ?? {}),
      }),
    // Legacy immediate disable/reactivate actions remain available for
    // account suspension, but employee deletion now uses the 15-day queue.
    deactivateEmployee: (userId: string, data?: { changedByDisplayName?: string; targetUserDisplayName?: string }) =>
      request<{ userId: string; enabled: boolean }>(`/org-units/employees/${userId}/deactivate`, {
        method: "POST",
        body: JSON.stringify(data ?? {}),
      }),
    reactivateEmployee: (userId: string, data?: { changedByDisplayName?: string; targetUserDisplayName?: string }) =>
      request<{ userId: string; enabled: boolean }>(`/org-units/employees/${userId}/reactivate`, {
        method: "POST",
        body: JSON.stringify(data ?? {}),
      }),
    upload: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return requestForm<ImportJob>("/org-units/employees/bulk-import", form);
    },
    jobs: () => request<ImportJob[]>("/org-units/employees/import-jobs"),
    downloadTemplate: () => requestBlob("/org-units/employees/import-template"),
    // Pending-SSO-user queue (admin/users page banner) — see
    // PendingSsoUser's header comment above.
    listPendingSso: () => request<PendingSsoUser[]>("/org-units/employees/pending-sso"),
    claimPendingSsoUser: (
      userId: string,
      data: {
        roleLevel: RoleTier;
        orgUnitId: string;
        department: Department;
        position?: string;
        changedByDisplayName?: string;
      }
    ) =>
      request<ClaimPendingSsoUserResult>(`/org-units/employees/${userId}/claim`, {
        method: "POST",
        body: JSON.stringify(data),
      }),
  },
  orgUnits: {
    // GET /org-units has no @Roles guard (any logged-in user can read the
    // tree), but this client fn is only actually called from admin-gated UI.
    list: () => request<OrgUnit[]>("/org-units"),
  },
  announcements: {
    create: (title: string, body: string, authorDisplayName?: string) =>
      request<Announcement>("/announcements", { method: "POST", body: JSON.stringify({ title, body, authorDisplayName }) }),
    mine: () => request<Announcement[]>("/announcements/mine"),
    forMe: () => request<Announcement[]>("/announcements/for-me"),
  },
  programs: {
    list: () => request<Program[]>("/programs"),
    create: (programId: string, name: string, objectives?: string) =>
      request<Program>("/programs", { method: "POST", body: JSON.stringify({ programId, name, objectives }) }),
    curriculum: (programId: string) =>
      request<{
        programId: string;
        programName: string;
        levels: { level: CourseLevel; label: string; tracks: { track: string | null; courses: Course[] }[] }[];
      }>(`/programs/${programId}/curriculum`),
  },
  learningTracks: {
    list: () => request<LearningTrack[]>("/learning-tracks"),
    create: (name: string, programId?: string, objectives?: string, level?: CourseLevel) =>
      request<LearningTrack>("/learning-tracks", { method: "POST", body: JSON.stringify({ name, programId, objectives, level }) }),
  },
  systemSettings: {
    get: () => request<SystemSettings>("/system-settings"),
    // Identity providers (e.g. "microsoft") linked to the signed-in account.
    // null = the server could not check (Keycloak admin lookup failed).
    myLogin: () =>
      request<{ identityProviders: string[] | null; hasPassword: boolean | null }>("/system-settings/my-login"),
    update: (data: {
      orgName?: string;
      orgLogoUrl?: string;
      primaryColor?: string;
      notifyInApp?: boolean;
      notifyEmail?: boolean;
      notifyLine?: boolean;
      otpSetupEnabled?: boolean;
    }) => request<SystemSettings>("/system-settings", { method: "PATCH", body: JSON.stringify(data) }),
  },
  // Onsite Training Sessions (ONSITE_TRAINING_SESSION_DESIGN.md §6) — every
  // endpoint the design doc's API table lists.
  trainingSessions: {
    // Admin — create a new round for a Workshop Lesson.
    create: (data: {
      courseId: string;
      lessonId: string;
      title: string;
      startAt: string;
      endAt?: string;
      location: string;
      capacity: number;
      instructor?: string;
      createdByDisplayName?: string;
    }) => request<TrainingSession>("/training-sessions", { method: "POST", body: JSON.stringify(data) }),
    // Admin — edit a round's fields, or cancel the whole round
    // (status:"cancelled" auto-cancels every active booking under it).
    update: (
      sessionId: string,
      data: Partial<{ title: string; startAt: string; endAt: string | null; location: string; capacity: number; instructor: string; status: "cancelled" }>
    ) => request<TrainingSession>(`/training-sessions/${sessionId}`, { method: "PATCH", body: JSON.stringify(data) }),
    // Admin — real hard delete, only for rounds already status:"cancelled"
    // (backend enforces this; call update(...,{status:"cancelled"}) first
    // for a still-scheduled round).
    deleteSession: (sessionId: string) => request<void>(`/training-sessions/${sessionId}`, { method: "DELETE" }),
    // Any logged-in user — open rounds for a Lesson, with real-time seat
    // counts and (only) the caller's own booking status folded in.
    listForLesson: (lessonId: string) => request<TrainingSessionWithCounts[]>(`/training-sessions?lessonId=${lessonId}`),
    // Any logged-in user — every round across every Workshop Lesson under a
    // course at once (same shape as listForLesson), so the course detail
    // page can show a "จัดการรอบอบรม (Onsite/Blended)" section before the
    // learner drills into a specific Lesson in the player.
    listForCourse: (courseId: string) => request<TrainingSessionWithCounts[]>(`/training-sessions?courseId=${courseId}`),
    // Admin landing page â€” scheduled rounds across every course, ordered by
    // start time, so an existing open round can be selected automatically.
    listOpenForAdmin: () => request<TrainingSessionWithCounts[]>("/training-sessions/admin/open"),
    // Book a seat / join the waitlist on a round.
    book: (sessionId: string, userDisplayName?: string) =>
      request<TrainingSessionBooking>(`/training-sessions/${sessionId}/book`, {
        method: "POST",
        body: JSON.stringify({ userDisplayName }),
      }),
    // Cancel the caller's own booking — auto-promotes the next waitlisted
    // person if the cancelled booking held a confirmed seat.
    cancelBooking: (sessionId: string) => request<void>(`/training-sessions/${sessionId}/book`, { method: "DELETE" }),
    // Admin — full roster for a round (real names, every status).
    listBookings: (sessionId: string) => request<TrainingSessionBooking[]>(`/training-sessions/${sessionId}/bookings`),
    // Admin — mark a confirmed booking attended/no_show (only once startAt
    // has passed — enforced server-side too, not just a disabled button).
    markAttendance: (sessionId: string, bookingId: string, status: "attended" | "no_show") =>
      request<TrainingSessionBooking>(`/training-sessions/${sessionId}/bookings/${bookingId}/attendance`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
  },
  // Skill Workspace (/admin/skill-workspace) — real endpoints backed by
  // skill_evidence/skill_history/department_skill_rules (backend/src/skill-workspace).
  // evidence = stored skill_evidence rows + evidence derived at read time from
  // quiz/practical/course-completion/manager-evaluation data; history also
  // folds in manager_skill_evaluations. Scores are computed only under an
  // admin-approved department policy (rules endpoints below).
  skillWorkspace: {
    learningMap: (employeeId: string) => request<SkillLearningMapData>(`/skill-workspace/${employeeId}/learning-map`),
    courseSkills: () => request<CourseSkillEntry[]>("/skill-workspace/course-skills"),
    adminSummary: () => request<SkillSummaryResponse>("/skill-workspace/admin/summary"),
    exportAdminSummary: () => requestBlob("/skill-workspace/admin/summary/export"),
    getWorkspace: (employeeId: string) => request<SkillWorkspaceData>(`/skill-workspace/${employeeId}`),
    recordAssessment: (employeeId: string, data: { skillName: string; score: number; comment?: string }) =>
      request<ManagerSkillEvaluation>(`/skill-workspace/${employeeId}/assessments`, { method: "POST", body: JSON.stringify(data) }),
    listRules: () => request<DepartmentSkillRule[]>("/skill-workspace/rules"),
    upsertRule: (department: string, data: Partial<DepartmentSkillRule>) =>
      request<DepartmentSkillRule>(`/skill-workspace/rules/${encodeURIComponent(department)}`, { method: "PUT", body: JSON.stringify(data) }),
    team: (managerId?: string) =>
      request<TeamSkillRow[]>(`/skill-workspace/team${managerId ? `?managerId=${encodeURIComponent(managerId)}` : ""}`),
    departmentOverview: (department: string) =>
      request<DepartmentSkillOverview>(`/skill-workspace/departments/${encodeURIComponent(department)}/overview`),
    learningPlan: (employeeId: string, skillName: string) =>
      request<SkillLearningPlan>(`/skill-workspace/${employeeId}/learning-plan/${encodeURIComponent(skillName)}`),
    suggestedSkills: (department: string) =>
      request<SkillSuggestion[]>(`/skill-workspace/rules/${encodeURIComponent(department)}/suggested-skills`),
    deleteRule: (department: string) =>
      request<{ deleted: boolean }>(`/skill-workspace/rules/${encodeURIComponent(department)}`, { method: "DELETE" }),
  },
};
