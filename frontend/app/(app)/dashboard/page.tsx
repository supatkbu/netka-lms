"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle, AlertTriangle, Award, Bell, Calendar, CheckCircle2, ChevronDown, ChevronRight, Clock,
  ClipboardCheck, LayoutGrid, Lock, MessageSquare, Pencil, Play, Plus, Rocket, Route, Sparkles, Star, Target, Video,
} from "lucide-react";
import { PolarAngleAxis, PolarGrid, Radar, RadarChart, ResponsiveContainer } from "recharts";
import {
  api, Certificate, Course, DevelopmentPlanItemView, Enrollment, FeedbackNote,
  IndividualSkillStatus, LearningPath, ProfileSummary, ReadinessSummary, RecommendedCourse, SkillGap, SkillSummary,
} from "@/lib/api";
import { Pill } from "@/components/ui/Pill";
import { LoopBanner } from "@/components/ui/LoopBanner";
import { Skeleton, SkeletonCards, SkeletonRows } from "@/components/ui/Skeleton";
import { useEffectiveUserId } from "@/lib/useEffectiveUserId";
import { formatDueStatusLabel, getDueStatus } from "@/lib/dueStatus";
import { averagePathProgress, bangkokDateKey, buildDashboardEnrollments, dashboardCourseHref, deriveDashboardDeadlines, finiteNumber, getAppRoles, POINTS_POLICY_TEXT, profileInitials, safePercent } from "@/lib/dashboard-model";
import { courseName } from "@/lib/course-name";
import { badgeStatusLabel, criterionStatusLabel, ownerLabel, readinessOverallLabel } from "@/lib/enum-labels";
import { ThaiDateInput } from "@/components/ui/ThaiDateInput";
import { timedAll } from "@/lib/timed";
import { useUiV2 } from "@/lib/ui-v2";
import { EmployeeDashboardV2, type CourseCardData } from "@/components/v2/EmployeeDashboardV2";
import { buildPathSteps, buildTodos, bangkokHour, greetingForHour } from "@/lib/employee-dashboard-v2";

const MONTH_NAMES_TH = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
// Same pagination pattern already used by catalog/page.tsx's "รายวิชาทั้งหมด"
// (PAGE_SIZE + slice + prev/next) — reused here rather than reinvented, for
// the two tables that used to render the full array with .map() no matter
// how many rows a learner accumulated (see NETKA_IMPROVEMENTS.md §1.1).
const DASHBOARD_TABLE_PAGE_SIZE = 10;
const WEEKDAY_TH = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];

const STATUS_LABEL: Record<DevelopmentPlanItemView["status"], string> = {
  not_started: "ยังไม่เริ่ม",
  in_progress: "กำลังดำเนินการ",
  completed: "เสร็จแล้ว",
};

function daysBetween(a: Date, b: Date): number {
  return Math.round((a.getTime() - b.getTime()) / (24 * 60 * 60 * 1000));
}

export function formatDueDateLabel(daysLeft: number, dueDate: string): string {
  return formatDueStatusLabel(daysLeft, dueDate);
}

export function formatScoreDisplay(avgScore: number, attemptCount: number): string {
  if (attemptCount === 0) return "ยังไม่มีคะแนนสอบ";
  return `${Math.round(avgScore)}%`;
}

function getDueDateMeta(dueDate: string | null, today = new Date()): { daysLeft: number; overdue: boolean; dueSoon: boolean } | null {
  const status = getDueStatus(dueDate, today);
  return status ? { daysLeft: status.daysUntilDue, overdue: status.overdue, dueSoon: status.dueSoon } : null;
}

// Merged from the previous separate /dashboard + /path pages (redesign
// approved after AskUserQuestion) — the two used to duplicate a large
// fraction of the same real data (KPIs, upcoming deadlines, compliance
// rate) across two menu items, forcing employees to check the same thing
// twice. Now one page, two tabs: "ภาพรวมของฉัน" (today — what's due, what to
// continue) and "เส้นทาง & ทักษะ" (growth — learning path, skills, career).
// The old /path route (a redirect to this page) was removed on 2026-10-20: no hits in the
// prod access log (9-day sample), and the ui_v2 dashboard has no tabs.
type Tab = "overview" | "growth";

export default function DashboardPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const uiV2 = useUiV2();
  const { userId, isPreviewing, isAdmin, employees, selected, employeeListLoading, employeeListError } = useEffectiveUserId();

  const [tab, setTab] = useState<Tab>("overview");
  // Supports /dashboard?tab=growth (v1 only)
  // without useSearchParams — that hook forces this page out of static
  // prerendering unless wrapped in <Suspense> (same workaround used
  // elsewhere in this app, e.g. admin/courses/page.tsx).
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t === "growth") setTab("growth");
  }, []);

  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [profile, setProfile] = useState<ProfileSummary | null>(null);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [recommendations, setRecommendations] = useState<RecommendedCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [partialWarnings, setPartialWarnings] = useState<string[]>([]);
  const [widgetErrors, setWidgetErrors] = useState<string[]>([]);
  const loadGeneration = useRef(0);

  const [editingGoal, setEditingGoal] = useState(false);
  const [goalText, setGoalText] = useState("");
  const [savingGoal, setSavingGoal] = useState(false);
  const [continueChapterProgress, setContinueChapterProgress] = useState<number | null>(null);

  // "เส้นทาง & ทักษะ" tab data
  const [skillGaps, setSkillGaps] = useState<SkillGap[]>([]);
  const [skillStatus, setSkillStatus] = useState<IndividualSkillStatus | null>(null);
  const [learningPath, setLearningPath] = useState<LearningPath[]>([]);
  const [planItems, setPlanItems] = useState<DevelopmentPlanItemView[]>([]);
  const [feedbackNotes, setFeedbackNotes] = useState<FeedbackNote[]>([]);
  const [readiness, setReadiness] = useState<ReadinessSummary | null>(null);
  const [quizSkillSummary, setQuizSkillSummary] = useState<SkillSummary | null>(null);
  const [inProgressPercents, setInProgressPercents] = useState<Record<string, number>>({});
  // Workflow 27 ("Course Progress") — Overall Progress ถ่วงน้ำหนัก
  // (Lesson/Assessment/Lab/Manager Assessment) ต่อ courseId, แสดงคู่กับ
  // progress แบบเดิมด้านบน ไม่ได้แทนที่
  const [overallProgressByCourse, setOverallProgressByCourse] = useState<Record<string, number>>({});
  const [skillDetailExpanded, setSkillDetailExpanded] = useState(true);
  const [enrolledPage, setEnrolledPage] = useState(1);
  const [assignedPage, setAssignedPage] = useState(1);
  // Reset back to page 1 whenever a fresh load() repopulates enrollments
  // (new user in admin preview, retry, etc.) — enrollments.length is a real
  // state value available before the early-return guards below, unlike the
  // derived activeEnrollments/assigned lists computed further down.
  useEffect(() => {
    setEnrolledPage(1);
    setAssignedPage(1);
  }, [enrollments.length]);

  const [newPlanGoalTitle, setNewPlanGoalTitle] = useState("");
  const [newPlanGoalDescription, setNewPlanGoalDescription] = useState("");
  const [newPlanGoalResponsible, setNewPlanGoalResponsible] = useState("");
  const [newPlanGoalDeadline, setNewPlanGoalDeadline] = useState("");
  const [newPlanGoalStatus, setNewPlanGoalStatus] = useState<DevelopmentPlanItemView["status"]>("not_started");
  const [savingPlanGoal, setSavingPlanGoal] = useState(false);

  const load = useCallback(async () => {
    const generation = ++loadGeneration.current;
    setLoading(true);
    setError(null);
    setPartialWarnings([]);
    setWidgetErrors([]);
    setEnrollments([]);
    setCourses([]);
    setProfile(null);
    setCertificates([]);
    setRecommendations([]);
    setSkillGaps([]);
    setSkillStatus(null);
    setLearningPath([]);
    setPlanItems([]);
    setFeedbackNotes([]);
    setReadiness(null);
    setQuizSkillSummary(null);
    setInProgressPercents({});
    setOverallProgressByCourse({});
    setContinueChapterProgress(null);
    if (!userId) {
      setLoading(false);
      return;
    }
    // Named so a slow load (> 3 s) logs which request was the slow one; the
    // page leaves the skeleton only when all of them have settled.
    const timed = await timedAll({
      enrollments: api.enrollments.mine(userId),
      courses: api.courses.list(),
      profile: api.profile.getSummary(userId),
      // NOTE: api.certificates has no `forUser` method (only `mine`/`forPreview`,
      // see lib/api.ts and app/(app)/certificates/page.tsx) — calling a nonexistent
      // method here threw synchronously before this array was even built, killing
      // the whole dashboard load (not just the certificates widget) with an
      // unhandled TypeError. Same isPreviewing-gated pattern as certificates/page.tsx
      // and course/[id]/page.tsx, so all three now agree on how to fetch this.
      certificates: isPreviewing ? api.certificates.forPreview(userId) : api.certificates.mine(),
      recommendations: api.skillGap.recommendations(userId),
      skills: api.skillGap.status(userId),
      "learning-path": api.skillGap.learningPath(userId),
      "development-plan": api.profile.listDevelopmentPlan(userId),
      feedback: api.profile.listFeedback(userId),
      readiness: api.profile.getReadiness(userId),
      "quiz-skills": api.profile.getSkillSummary(userId),
    });
    // Same order as the declaration above — the index-based handling below relies on it.
    const results = Object.values(timed) as PromiseSettledResult<unknown>[];
    if (generation !== loadGeneration.current) return;
    const rejected = results.map((result, index) => result.status === "rejected" ? index : -1).filter((index) => index >= 0);
    const criticalRejected = rejected.filter((index) => index <= 2);
    if (criticalRejected.length > 0) {
      const reason = (results[criticalRejected[0]] as PromiseRejectedResult).reason;
      const message = reason instanceof Error ? reason.message : "ไม่สามารถโหลดข้อมูลหลักได้";
      setError(/401|403|unauthor|forbidden/i.test(message) ? "UNAUTHORIZED" : message);
      setLoading(false);
      return;
    }
    const values = results.map((result) => result.status === "fulfilled" ? result.value : null);
    const [e, c, p, certs, recs, skillState, lp, plan, feedback, ready, quizSkills] = values as [
      Enrollment[], Course[], ProfileSummary, Certificate[] | null, RecommendedCourse[] | null,
      IndividualSkillStatus | null, LearningPath[] | null, DevelopmentPlanItemView[] | null,
      FeedbackNote[] | null, ReadinessSummary | null, SkillSummary | null
    ];
    const widgetByResultIndex = ["enrollments", "courses", "profile", "certificates", "recommendations", "skills", "learning-path", "development-plan", "feedback", "readiness", "quiz-skills"];
    const widgetLabel: Record<string, string> = {
      certificates: "ใบประกาศนียบัตรและ Badge", recommendations: "คำแนะนำรายวิชา", skills: "ข้อมูลทักษะ",
      "learning-path": "เส้นทางการเรียนรู้", "development-plan": "Development Plan", feedback: "Feedback", readiness: "ความพร้อมในสายอาชีพ", "quiz-skills": "สรุปทักษะจากแบบทดสอบ",
    };
    const failedWidgets = rejected.map((index) => widgetByResultIndex[index]);
    setWidgetErrors(failedWidgets);
    if (failedWidgets.length > 0) setPartialWarnings(failedWidgets.map((widget) => `ไม่สามารถโหลดข้อมูลส่วนนี้ได้: ${widgetLabel[widget] ?? "ข้อมูล Dashboard"}`));
        setEnrollments(e);
        setCourses(c);
        setProfile(p);
        setGoalText(p.quarterlyGoalText ?? "");
        setCertificates(certs ?? []);
        setRecommendations(recs ?? []);
        setSkillStatus(skillState);
        setSkillGaps(skillState?.gaps ?? []);
        setLearningPath(lp ?? []);
        setPlanItems(plan ?? []);
        setFeedbackNotes(feedback ?? []);
        setReadiness(ready);
        setQuizSkillSummary(quizSkills);

        // Real lesson-completion ratio for in-progress courses (learning
        // path tab) — enrollments only ever get progressPercent written on
        // pass (100) or reset (0), never incrementally. Ratio is against
        // total Lessons, not Chapters: every course is now authored as a
        // single Chapter holding many Lessons, so a Chapter-completion ratio
        // would only ever read 0% or 100%, never a learner's real progress
        // partway through.
        const inProgress = e.filter((en) => en.status === "in-progress");
        Promise.all(
          inProgress.map(async (en) => {
            const [chapters, completedLessons] = await Promise.all([
              api.content.listChapters(en.courseId),
              api.content.getLessonProgress(userId, en.courseId),
            ]);
            const lessonsPerChapter = await Promise.all(chapters.map((ch) => api.content.listLessons(ch.chapterId)));
            const totalLessons = lessonsPerChapter.reduce((sum, ls) => sum + ls.length, 0);
            const pct = totalLessons > 0 ? Math.round((completedLessons.length / totalLessons) * 100) : 0;
            return [en.courseId, pct] as const;
          })
        ).then((pairs) => { if (generation === loadGeneration.current) setInProgressPercents(Object.fromEntries(pairs)); })
          .catch(() => { if (generation === loadGeneration.current) setPartialWarnings((current) => [...current, "ข้อมูลความคืบหน้าบางรายวิชาไม่พร้อมใช้งาน"]); });

        // Workflow 27 — Overall Progress ถ่วงน้ำหนักของทุกวิชาที่ลงทะเบียน
        // (ไม่ใช่แค่ in-progress: วิชาที่ผ่านแล้วก็ยังอยากเห็น breakdown ได้)
        Promise.all(
          e.map(async (en) => {
            const breakdown = await api.progress.overall(userId, en.courseId).catch(() => null);
            return [en.courseId, breakdown?.requiredActivityPercent ?? null] as const;
          })
        ).then((pairs) => {
          if (generation === loadGeneration.current) setOverallProgressByCourse(
            Object.fromEntries(pairs.filter((p): p is [string, number] => p[1] !== null))
          );
        });
    setLoading(false);
  }, [userId, isPreviewing]);
  useEffect(() => {
    load();
    return () => { loadGeneration.current += 1; };
  }, [load]);

  // Same real lesson-completion ratio, but just for the "continue learning"
  // hero card's single in-progress course — kept as its own effect (same as
  // before the merge) rather than folded into inProgressPercents above,
  // since it only needs to run for one course, not every in-progress one.
  useEffect(() => {
    const cl = enrollments.find((e) => e.status === "in-progress");
    // Was gated on `cl.progressPercent != null` — but progressPercent gets
    // explicitly written to 0 on a self-reset (see EnrollmentsService
    // .resetToInProgress), and 0 is not null, so that check let a stale
    // reset-zero permanently skip this real recomputation: a learner who
    // reset once and then finished every Lesson still saw a frozen 0%
    // forever, since nothing ever told them their progressPercent was
    // meaningless. Gate on status instead — this effect's whole job is
    // computing a real ratio for whichever course is "in-progress" (see
    // this function's own comment), and progressPercent is never
    // trustworthy for that status (see courseProgress below).
    if (!userId || !cl || cl.status !== "in-progress") {
      setContinueChapterProgress(null);
      return;
    }
    api.content.listChapters(cl.courseId).then(async (chapters) => {
      const [completedLessons, lessonsPerChapter] = await Promise.all([
        api.content.getLessonProgress(userId, cl.courseId),
        Promise.all(chapters.map((ch) => api.content.listLessons(ch.chapterId))),
      ]);
      const totalLessons = lessonsPerChapter.reduce((sum, ls) => sum + ls.length, 0);
      setContinueChapterProgress(totalLessons > 0 ? Math.round((completedLessons.length / totalLessons) * 100) : 0);
    });
  }, [userId, enrollments]);

  const retryDevelopmentPlan = async () => {
    if (!userId) return;
    try {
      const plan = await api.profile.listDevelopmentPlan(userId);
      setPlanItems(plan);
      setWidgetErrors((current) => current.filter((widget) => widget !== "development-plan"));
      setPartialWarnings((current) => current.filter((warning) => !warning.includes("Development Plan")));
    } catch {
      setWidgetErrors((current) => current.includes("development-plan") ? current : [...current, "development-plan"]);
    }
  };

  const saveGoal = async () => {
    if (!userId) return;
    setSavingGoal(true);
    try {
      await api.profile.setGoal(userId, { quarterlyGoalText: goalText });
      setEditingGoal(false);
      load();
    } finally {
      setSavingGoal(false);
    }
  };

  const addPlanGoal = async () => {
    if (!userId || !newPlanGoalTitle.trim() || !newPlanGoalDescription.trim() || !newPlanGoalResponsible.trim()) return;
    setSavingPlanGoal(true);
    try {
      await api.profile.createDevelopmentPlanItem({
        userId,
        title: newPlanGoalTitle.trim(),
        description: newPlanGoalDescription.trim(),
        responsibleDisplayName: newPlanGoalResponsible.trim(),
        deadline: newPlanGoalDeadline || undefined,
        status: newPlanGoalStatus,
      });
      setNewPlanGoalTitle("");
      setNewPlanGoalDescription("");
      setNewPlanGoalResponsible("");
      setNewPlanGoalDeadline("");
      setNewPlanGoalStatus("not_started");
      load();
    } finally {
      setSavingPlanGoal(false);
    }
  };

  const advanceGoalStatus = async (item: DevelopmentPlanItemView) => {
    const next = item.status === "not_started" ? "in_progress" : "completed";
    await api.profile.updateDevelopmentPlanItem(item.itemId, { status: next });
    load();
  };

  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null);
  const [ackError, setAckError] = useState<string | null>(null);
  const acknowledgeFeedback = async (feedbackId: string) => {
    setAcknowledgingId(feedbackId);
    setAckError(null);
    try {
      await api.profile.acknowledgeFeedback(feedbackId);
      load();
    } catch (err: any) {
      setAckError(err.message ?? "ยอมรับ Feedback ไม่สำเร็จ");
    } finally {
      setAcknowledgingId(null);
    }
  };

  const enrollmentByCourse = useMemo(() => Object.fromEntries(enrollments.map((e) => [e.courseId, e])), [enrollments]);
  const passedCourseIds = useMemo(() => new Set(enrollments.filter((e) => e.status === "passed").map((e) => e.courseId)), [enrollments]);

  // Status checked BEFORE progressPercent, not after — progressPercent is
  // only ever meaningfully written on pass (100) or a self-reset (an
  // explicit 0, see EnrollmentsService.resetToInProgress); checking
  // `progressPercent != null` first treated that reset-zero as "real,
  // final progress" (0 is not null) and permanently shadowed the actual
  // lesson-based ratio below it, freezing the UI at 0% even after every
  // Lesson was completed post-reset.
  const courseProgress = (c: Course) => {
    const e = enrollmentByCourse[c.courseId];
    if (!e) return 0;
    if (e.status === "passed") return e.progressPercent ?? 100;
    if (e.status === "in-progress") return overallProgressByCourse[c.courseId] ?? inProgressPercents[c.courseId] ?? 0;
    return e.progressPercent ?? 0;
  };

  // Real "path" grouping: courses sharing the same product tag, ordered by
  // the actual number in the course code — only shown for tags the learner
  // has actually enrolled in at least one course of.
  const courseNumber = (c: Course) => {
    const match = c.code.match(/(\d+)\s*$/);
    return match ? parseInt(match[1], 10) : Number.MAX_SAFE_INTEGER;
  };
  const pathsByTag = useMemo(() => {
    const map = new Map<string, Course[]>();
    for (const c of courses) {
      const key = c.tag || "อื่นๆ";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(c);
    }
    for (const list of map.values()) {
      list.sort((a, b) => courseNumber(a) - courseNumber(b));
    }
    for (const [key, list] of Array.from(map.entries())) {
      const hasRealEnrollment = list.some((c) => enrollmentByCourse[c.courseId]);
      if (!hasRealEnrollment) map.delete(key);
    }
    return map;
  }, [courses, enrollmentByCourse]);

  const pathProgressAvg = averagePathProgress(Array.from(pathsByTag.values()).flat().map(courseProgress));
  const skillReadinessAvg = skillStatus?.readinessAverage ?? null;
  const badgesEarned = profile?.badges.filter((b) => b.earned).length ?? 0;
  const badgesTotal = profile?.badges.length ?? 0;
  const radarData = skillGaps.map((s) => ({ skill: s.competencyName, readiness: s.proficiencyScore }));
  const lowestSkills = [...skillGaps].sort((a, b) => b.gapScore - a.gapScore).slice(0, 3);

  const skillGapsByCategory = new Map<string, SkillGap[]>();
  for (const s of skillGaps) {
    const key = s.category ?? "อื่นๆ";
    if (!skillGapsByCategory.has(key)) skillGapsByCategory.set(key, []);
    skillGapsByCategory.get(key)!.push(s);
  }

  const appRoles = getAppRoles(session?.roles);
  const canViewEmployeeDashboard = appRoles.includes("employee") || appRoles.includes("admin");
  if (!canViewEmployeeDashboard) return <div role="alert" className="p-8 text-sm text-red">คุณไม่มีสิทธิ์ดูแดชบอร์ดพนักงาน</div>;
  if (isAdmin && employeeListError) return <div role="alert" className="p-8 text-sm text-red">{employeeListError}</div>;
  // Skeleton mirrors the loaded layout (greeting, KPI cards, "continue learning"
  // hero, course list) so the page doesn't read as frozen/blank while the 11
  // parallel requests in load() settle, and doesn't jump when data arrives.
  if (!userId || loading || employeeListLoading) return (
    <div className="p-4 lg:p-8 max-w-6xl mx-auto min-w-0" aria-busy="true">
      <Skeleton className="h-8 w-64 mb-2" />
      <Skeleton className="h-4 w-40 mb-6" />
      <SkeletonCards count={4} className="mb-6" />
      <Skeleton className="h-40 w-full rounded-2xl mb-6" />
      <SkeletonRows count={5} />
    </div>
  );
  if (error)
    return (
      <div role="alert" className="p-8 text-sm text-red">
        {error === "UNAUTHORIZED" ? "คุณไม่มีสิทธิ์เข้าถึงข้อมูลของผู้ใช้นี้" : <>โหลดข้อมูลไม่สำเร็จ: {error}</>}
        <button type="button" onClick={load} className="block mt-3 rounded-lg border px-3 py-2 font-semibold">ลองใหม่</button>
      </div>
    );
  if (!profile) return <div role="status" className="p-8 text-sm text-muted">ไม่พบข้อมูลโปรไฟล์</div>;

  const now = new Date();
  const today = bangkokDateKey(now);

  const courseById = Object.fromEntries(courses.map((c) => [c.courseId, c]));

  // Every KPI/notice/overdue count below is scoped to enrollments whose
  // course actually resolves — an orphaned enrollment (courseId renamed/
  // deleted out from under it, e.g. the "assigned" row pointing at the
  // long-gone courseId 42 seen for real on this account) has no title, no
  // code, nothing to show, and can never be completed. Left in the raw
  // list, it silently dragged "ปฏิบัติตามบังคับ" down to a permanent 0%
  // and "ยังไม่ผ่าน 1 รายวิชา" that no admin action could ever clear,
  // while the enrolled-courses list below (which already filtered on
  // resolvability) showed the truth. Both must agree.
  const normalized = buildDashboardEnrollments(enrollments, courses, now);
  const resolvedEnrollments = normalized.items;
  const deadlineModel = deriveDashboardDeadlines(resolvedEnrollments);

  const passed = resolvedEnrollments.filter((e) => e.status === "passed");
  const assigned = resolvedEnrollments.filter((e) => e.type === "assigned");
  const mandatoryAssignments = deadlineModel.mandatory;
  const mandatoryPassed = mandatoryAssignments.filter((e) => e.status === "passed");
  const deadlineEnrollments = resolvedEnrollments.filter((e) => e.status !== "passed" && e.status !== "withdrawn" && e.dueDate);
  const { overdue, dueSoon } = deadlineModel;
  const overdueIds = new Set(overdue.map((e) => e.enrollmentId));
  const inProgress = resolvedEnrollments.filter((e) => e.status === "in-progress");
  const continueLearning = inProgress[0];
  const continueCourse = continueLearning ? courseById[continueLearning.courseId] : undefined;

  // Every real enrollment worth showing the learner, regardless of type
  // (self vs assigned) or how many are in-progress — previously the only
  // things on this tab were a single "continue learning" hero (just
  // inProgress[0], so a 2nd/3rd in-progress course was invisible) and a
  // table scoped to type==="assigned" only, so a self-enrolled course never
  // appeared anywhere on this tab at all. courseById[e.courseId] can still
  // come back undefined for enrollment rows created before EnrollmentsService
  // .create() started validating courseId existence — filtered out here
  // rather than shown as a broken row.
  const activeEnrollments = enrollments
    .filter((e) => e.status !== "withdrawn")
    .map((e) => ({ enrollment: e, course: courseById[e.courseId] }))
    .filter((x): x is { enrollment: Enrollment; course: Course } => !!x.course);
  // continueLearning is always inProgress[0] (status "in-progress" by
  // construction, see above) — its progressPercent is therefore never
  // trustworthy (same reasoning as courseProgress above), so this only
  // ever reads the real lesson-ratio computed by the effect above.
  const continueProgress = continueLearning ? overallProgressByCourse[continueLearning.courseId] ?? continueChapterProgress ?? 0 : 0;
  const complianceRate = mandatoryAssignments.length ? Math.round((mandatoryPassed.length / mandatoryAssignments.length) * 1000) / 10 : null;

  const kpis: { icon: any; label: string; v: string; sub?: string; tone?: "red" | "amber" }[] = [
    { icon: Star, label: "Level / คะแนนสะสม", v: `Level ${finiteNumber(profile.level, 1)}`, sub: `${finiteNumber(profile.points).toLocaleString()} แต้ม · คะแนนสอบ/ปฏิบัติไม่เพิ่มแต้มโดยตรง` },
    {
      icon: Clock,
      label: "ชั่วโมงเรียนสะสมทั้งหมด",
      v: `${finiteNumber(profile.actualLearningHours)} ชม.`,
      sub:
        profile.avgPracticalScore !== null
          ? `คะแนนสอบ: ${formatScoreDisplay(profile.avgScore, profile.attemptCount)} · คะแนนปฏิบัติ: ${profile.avgPracticalScore}%`
          : `คะแนนสอบ: ${formatScoreDisplay(profile.avgScore, profile.attemptCount)} · ยังไม่มีคะแนนปฏิบัติ`,
    },
    {
      icon: CheckCircle2,
      label: "รายวิชาบังคับ",
      v: complianceRate === null ? "ไม่มีรายวิชาบังคับ" : `${complianceRate}%`,
      sub: mandatoryAssignments.length > 0 && mandatoryAssignments.length - mandatoryPassed.length > 0 ? `ยังไม่ผ่าน ${mandatoryAssignments.length - mandatoryPassed.length} รายวิชา` : mandatoryAssignments.length === 0 ? "ยังไม่มีรายวิชาบังคับที่ได้รับมอบหมาย" : undefined,
    },
    { icon: AlertTriangle, label: "เกินกำหนด / ใกล้ครบ", v: `${overdue.length} / ${dueSoon.length}`, tone: overdue.length > 0 ? "red" : dueSoon.length > 0 ? "amber" : undefined },
  ];

  // Real, computed "notifications" — no push/email delivery infra exists,
  // so this is a live-computed list from the same data the rest of the
  // page reads. Merged with course recommendations into one prioritized
  // feed (previously two separate full-width sections repeating "here's
  // something for you to look at").
  type Notice = { tone: "red" | "amber" | "teal"; text: string; href?: string };
  const notices: Notice[] = [];
  // Falls back to a Thai placeholder, not the bare Moodle courseId — a raw
  // number like "42" (see the courseId-42 orphaned-enrollment incident)
  // means the course itself never resolved, so there's no code or title to
  // show at all; the numeric id is meaningless to a learner and reads like
  // debug output leaking through.
  const COURSE_UNRESOLVED = "รายวิชาที่ไม่พบข้อมูล";
  for (const e of overdue) {
    const meta = getDueDateMeta(e.dueDate!, now);
    notices.push({ tone: "red", text: `${courseById[e.courseId]?.title ?? COURSE_UNRESOLVED} เกินกำหนด ${Math.abs(meta?.daysLeft ?? 0)} วัน — เรียนต่อ`, href: `/learning/${e.courseId}` });
  }
  for (const e of dueSoon) notices.push({ tone: "amber", text: `${courseById[e.courseId]?.title ?? COURSE_UNRESOLVED} ใกล้ครบกำหนดส่ง (${e.dueDate})` });
  for (const e of assigned) {
    if (e.status === "passed" || !e.createdAt) continue;
    if (daysBetween(now, new Date(e.createdAt)) <= 3) {
      notices.push({ tone: "teal", text: `หัวหน้างานมอบหมายรายวิชาใหม่: ${courseById[e.courseId]?.title ?? COURSE_UNRESOLVED}` });
    }
  }
  const THREE_MONTHS_MS = 90 * 24 * 60 * 60 * 1000;
  const in30Days = now.getTime() + 30 * 24 * 60 * 60 * 1000;
  for (const c of certificates) {
    const expiresAt = new Date(c.issuedAt).getTime() + THREE_MONTHS_MS;
    if (expiresAt > now.getTime() && expiresAt <= in30Days) {
      notices.push({ tone: "amber", text: `ใบประกาศนียบัตร ${c.courseTitle} ใกล้หมดอายุ` });
    }
  }

  const [year, bangkokMonth, bangkokToday] = today.split("-").map(Number);
  const month = bangkokMonth - 1;
  const firstDayIndex = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const dueDatesThisMonth = new Map<number, "red" | "amber">();
  for (const event of deadlineModel.calendar) {
    const [eventYear, eventMonth, eventDay] = event.dueDate.slice(0, 10).split("-").map(Number);
    if (eventYear === year && eventMonth - 1 === month) {
      dueDatesThisMonth.set(eventDay, event.overdue ? "red" : "amber");
    }
  }
  const calendarCells: (number | null)[] = [
    ...Array(firstDayIndex).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  // The grid's colored dots only ever said "something's due this day" — no
  // course name, no "how many days left" without doing the date math
  // yourself. This is the same real dueDate data, just also spelled out as
  // a readable list under the grid.
  const upcomingDeadlines = [...deadlineModel.calendar]
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const levelPct = safePercent(profile.points, profile.currentLevelThreshold, profile.nextLevelThreshold);
  const weeklyPct = safePercent(profile.weeklyHoursActual, 0, Math.max(1, finiteNumber(profile.weeklyHoursGoal, 1)));

  const recommendedCourses = recommendations
    .map((r) => (courseById[r.courseId] ? { ...r, course: courseById[r.courseId] } : null))
    .filter((r): r is RecommendedCourse & { course: Course } => !!r);
  const effectiveDisplayName = isPreviewing ? employees.find((e) => e.userId === selected)?.userDisplayName : session?.user?.name;

  if (uiV2) {
    const mandatoryIds = new Set(mandatoryAssignments.map((e) => e.enrollmentId));
    const awaitingOf = (e: Enrollment, c: Course) => e.status === "in-progress" && courseProgress(c) >= 100;
    const cardStatus = (e: Enrollment, c: Course): CourseCardData["status"] =>
      e.status === "passed" ? "passed" : awaitingOf(e, c) ? "awaiting-quiz" : courseProgress(c) > 0 ? "in-progress" : "not-started";
    const courseCards: CourseCardData[] = activeEnrollments.map(({ enrollment: e, course: c }) => ({
      courseId: c.courseId, code: c.code, hours: c.hours, title: courseName(c), progress: courseProgress(c),
      status: cardStatus(e, c), mandatory: mandatoryIds.has(e.enrollmentId), href: dashboardCourseHref(c.courseId, e.status),
    }));
    const pathTag = continueCourse?.tag ?? Array.from(pathsByTag.keys())[0];
    const pathCourses = pathTag ? pathsByTag.get(pathTag) ?? [] : [];
    const titleOf = (id: string) => (courseById[id] ? courseName(courseById[id]) : COURSE_UNRESOLVED);
    const todos = buildTodos({
      overdue: overdue.map((e) => ({ courseId: e.courseId, title: titleOf(e.courseId), daysOverdue: Math.abs(getDueDateMeta(e.dueDate!, now)?.daysLeft ?? 0) })),
      dueSoon: dueSoon.map((e) => ({ courseId: e.courseId, title: titleOf(e.courseId), dueDate: e.dueDate! })),
      awaitingQuiz: activeEnrollments.filter(({ enrollment: e, course: c }) => awaitingOf(e, c) && !overdueIds.has(e.enrollmentId)).map(({ course: c }) => ({ courseId: c.courseId, title: courseName(c) })),
      expiringCertificates: certificates.filter((c) => { const at = new Date(c.issuedAt).getTime() + THREE_MONTHS_MS; return at > now.getTime() && at <= in30Days; }).map((c) => ({ title: c.courseTitle })),
      newAssignments: assigned.filter((e) => e.status !== "passed" && e.createdAt && daysBetween(now, new Date(e.createdAt)) <= 3).map((e) => ({ courseId: e.courseId, title: titleOf(e.courseId) })),
      notStarted: activeEnrollments.filter(({ enrollment: e, course: c }) => e.status === "in-progress" && courseProgress(c) === 0 && e.enrollmentId !== continueLearning?.enrollmentId && !overdueIds.has(e.enrollmentId)).map(({ course: c }) => ({ courseId: c.courseId, title: courseName(c) })),
      weeklyHoursGoal: finiteNumber(profile.weeklyHoursGoal),
      hasManager: !!profile.teamInfo?.managerId,
    });
    return (
      <EmployeeDashboardV2
        userId={userId}
        greeting={greetingForHour(bangkokHour(now))}
        dateText={new Intl.DateTimeFormat("th-TH-u-ca-buddhist", { dateStyle: "full", timeZone: "Asia/Bangkok" }).format(now)}
        displayName={effectiveDisplayName ?? undefined}
        subtitle={profile.teamInfo?.position}
        profile={profile}
        continueCourse={continueLearning && continueCourse ? {
          courseId: continueLearning.courseId, code: continueCourse.code, title: courseName(continueCourse),
          progress: continueProgress, awaitingQuiz: continueProgress >= 100, href: dashboardCourseHref(continueLearning.courseId, continueLearning.status),
        } : undefined}
        todos={todos}
        stats={{
          learningHours: finiteNumber(profile.actualLearningHours), passedCount: passed.length, totalCount: resolvedEnrollments.length,
          avgScoreText: formatScoreDisplay(profile.avgScore, profile.attemptCount), badgesEarned, badgesTotal, levelPct,
        }}
        courseCards={courseCards}
        pathTitle={pathTag}
        pathSteps={buildPathSteps(pathCourses.map((c) => ({ courseId: c.courseId, code: c.code, title: courseName(c), locked: c.locked, lockReason: c.lockReason, passed: passedCourseIds.has(c.courseId) })))}
        skills={skillGaps}
        skillEmptyText={skillStatus?.status === "NOT_CONFIGURED" ? "ยังไม่ได้กำหนดกรอบทักษะสำหรับตำแหน่งของคุณ" : "ยังไม่ได้ประเมินทักษะ"}
        onSaveWeeklyGoal={async (hours) => { await api.profile.setGoal(userId, { weeklyHoursGoal: hours }); setProfile((cur) => (cur ? { ...cur, weeklyHoursGoal: hours } : cur)); }}
      />
    );
  }

  return (
    <div className="p-8 max-w-6xl mx-auto">
      {partialWarnings.length > 0 && (
        <div role="status" className="mb-4 rounded-xl border border-amber/30 bg-amberbg px-4 py-3 text-[14px]" style={{ color: "rgb(var(--c-amberfg))" }}>
          ข้อมูลบางส่วนไม่สมบูรณ์: {partialWarnings.join(" · ")}
        </div>
      )}
      {normalized.unresolved.length > 0 && (
        <div role="status" className="mb-4 rounded-xl border border-gray-200 bg-white px-4 py-3 text-[14px] text-muted">
          ไม่แสดงรายการลงทะเบียน {normalized.unresolved.length} รายการ เพราะไม่พบ Course ID ที่ตรงกัน
        </div>
      )}

      <div className="flex items-center justify-between mb-1 flex-wrap gap-3">
        <div>
          <h1 className="font-bold text-[24px] text-ink">
            สวัสดี{effectiveDisplayName ? <>, <span style={{ whiteSpace: "nowrap" }}>{effectiveDisplayName}</span></> : ""} 👋
          </h1>
          {profile.teamInfo && (
            <p className="text-[14px] text-muted mt-1">
              {profile.teamInfo.position && <>{profile.teamInfo.position}</>}
              {profile.teamInfo.managerDisplayName && <> · หัวหน้างาน: {profile.teamInfo.managerDisplayName}</>}
            </p>
          )}
          <div className="mt-2">
            {editingGoal ? (
              <div className="flex flex-col gap-2">
                <textarea
                  value={goalText}
                  onChange={(e) => setGoalText(e.target.value)}
                  rows={2}
                  placeholder="เช่น เรียนให้ครบ 5 รายวิชา และเพิ่ม NDPP Skill"
                  className="rounded-lg border border-gray-200 px-3 py-2 text-[14px]"
                />
                <div className="flex gap-2">
                  <button onClick={saveGoal} disabled={savingGoal} className="rounded-lg px-3 py-1.5 bg-primary text-primary-fg text-[13px] font-semibold disabled:opacity-50">
                    {savingGoal ? "กำลังบันทึก..." : "บันทึก"}
                  </button>
                  <button onClick={() => setEditingGoal(false)} className="rounded-lg px-3 py-1.5 border border-gray-200 text-[13px] font-semibold">
                    ยกเลิก
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-lg px-3 py-2 flex items-start justify-between gap-2 border" style={{ maxWidth: 420, background: "rgb(var(--c-amberbg))", borderColor: "rgb(var(--c-redbg))" }}>
                <span className="text-[14px]" style={{ color: "rgb(var(--c-amberfg))" }}>
                  {profile.quarterlyGoalText || "ยังไม่ได้ตั้งเป้าหมายไตรมาสนี้"}
                </span>
                <button onClick={() => setEditingGoal(true)} className="shrink-0 text-[13px] font-semibold text-amber flex items-center gap-1" aria-label={profile.quarterlyGoalText ? "แก้ไขเป้าหมายไตรมาสนี้" : "ตั้งเป้าหมายไตรมาสนี้"}>
                  {profile.quarterlyGoalText ? <Pencil size={13} aria-hidden="true" /> : <><Plus size={13} aria-hidden="true" /> ตั้งเป้าหมาย</>}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tabs — replaces what used to be 2 separate nav items/pages */}
      <div className="flex gap-2 my-5" style={{ maxWidth: 420 }}>
        <button
          onClick={() => setTab("overview")}
          className={`flex-1 flex items-center justify-center gap-1.5 rounded-[10px] px-4 py-2.5 text-[14px] font-bold border transition-all ${tab === "overview" ? "bg-brand-primary text-white border-brand-primary shadow-[0_4px_14px_rgba(238,41,30,0.35)]" : "bg-white text-gray-600 border-gray-200"}`}
        >
          <LayoutGrid size={14} aria-hidden="true" /> ภาพรวมของฉัน
        </button>
        <button
          onClick={() => setTab("growth")}
          className={`flex-1 flex items-center justify-center gap-1.5 rounded-[10px] px-4 py-2.5 text-[14px] font-bold border transition-all ${tab === "growth" ? "bg-brand-primary text-white border-brand-primary shadow-[0_4px_14px_rgba(238,41,30,0.35)]" : "bg-white text-gray-600 border-gray-200"}`}
        >
          <Route size={14} aria-hidden="true" /> เส้นทาง &amp; ทักษะ
        </button>
      </div>

      {tab === "overview" ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
            {kpis.map((k) => (
              <div
                key={k.label}
                title={k.label === "Level / คะแนนสะสม" ? POINTS_POLICY_TEXT : undefined}
                className={`card-surface stat-card rounded-2xl p-4 ${
                  k.tone === "red"
                    ? "bg-red-50 border-l-4 border-red-600 shadow-[0_4px_14px_rgba(220,38,38,0.15)]"
                    : "bg-white"
                }`}
              >
                <div className="flex items-center gap-1.5 mb-1 text-[13px] font-semibold text-gray-500">
                  <k.icon size={14} className={k.tone === "red" ? "text-red" : k.tone === "amber" ? "text-amber" : "text-teal"} />
                  <span>{k.label}</span>
                </div>
                <div className="text-[26px] font-extrabold leading-tight text-gray-900" style={{ color: k.tone === "red" ? "rgb(var(--c-red))" : undefined }}>{k.v}</div>
                {k.sub && <div className="text-[13px] text-muted mt-0.5">{k.sub}</div>}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 mb-8">
            <div className="lg:col-span-2 rounded-2xl p-6 flex items-center justify-between bg-[#14213D] dark:bg-[#101828] border border-line">
              {continueLearning && continueCourse ? (
                <>
                  <div>
                    {/* เรียนครบทุก Lesson แล้ว (continueProgress 100) แต่ enrollment
                        ยังไม่ "passed" จนกว่าจะทำแบบทดสอบผ่าน — ต้องแยกสถานะนี้ออกจาก
                        "กำลังเรียน" ทั่วไปให้ชัดเจน ไม่งั้นจะดู percentage เหมือนเรียนจบ/
                        ผ่านแล้วทั้งที่ยังไม่ผ่านแบบทดสอบเลย */}
                    <Pill tone={continueProgress >= 100 ? "teal" : "amber"}>
                      {continueProgress >= 100 ? "เรียนจบเนื้อหาแล้ว — รอทำแบบทดสอบ" : "เรียนต่อจากจุดที่ค้าง"}
                    </Pill>
                    <div className="text-[19px] font-semibold text-white mt-2.5">{continueCourse.title}</div>
                    <div className="text-[14px] mt-1" style={{ color: "#B8C0D4" }}>
                      {continueCourse.code} • {continueProgress >= 100 ? "เนื้อหาครบแล้ว เหลือแค่ทำแบบทดสอบ" : `เหลืออีก ${100 - continueProgress}%`}
                    </div>
                    <button
                      onClick={() => router.push(dashboardCourseHref(continueLearning.courseId, continueLearning.status))}
                      className={`flex items-center gap-2 mt-4 rounded-lg px-4 py-2 text-white text-[14px] font-bold ${
                        continueProgress >= 100 ? "bg-primary" : "bg-primary"
                      }`}
                    >
                      <Play size={15} fill="#fff" /> {continueProgress >= 100 ? "ไปทำแบบทดสอบ" : "เรียนต่อ"}
                    </button>
                  </div>
                  <div className="w-[90px] h-[90px] relative">
                    <svg width={90} height={90}>
                      <circle cx={45} cy={45} r={38} stroke="rgba(255,255,255,0.15)" strokeWidth={8} fill="none" />
                      <circle
                        cx={45} cy={45} r={38}
                        stroke={continueProgress >= 100 ? "rgb(var(--c-ok))" : "rgb(var(--c-amber))"} strokeWidth={8} fill="none"
                        strokeDasharray={2 * Math.PI * 38}
                        strokeDashoffset={2 * Math.PI * 38 * (1 - continueProgress / 100)}
                        strokeLinecap="round"
                        style={{ transform: "rotate(-90deg)", transformOrigin: "50% 50%" }}
                      />
                    </svg>
                    <div className="absolute inset-0 flex items-center justify-center text-white font-bold text-[16px]">
                      {continueProgress}%
                    </div>
                  </div>
                </>
              ) : (
                <div>
                  <div className="text-[14px] text-white">ยังไม่มีรายวิชาที่กำลังเรียน — เลือกรายวิชาใหม่จากเมนู &quot;เลือกรายวิชา&quot;</div>
                  <Link href="/catalog">
                    <button className="mt-3 bg-white text-ink font-bold text-[14px] px-4 py-2 rounded-lg shadow hover:shadow-md transition">
                      เลือกรายวิชาเลย →
                    </button>
                  </Link>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-5">

              <div className="card-surface rounded-2xl p-5 bg-white">
                <div className="flex items-center gap-2 mb-2">
                  <Target size={16} className="text-teal" />
                  <span className="text-[14px] font-bold text-ink">เวลาเรียนสัปดาห์นี้</span>
                </div>
                <div className="text-[14px] text-ink font-semibold">
                  {Math.round(finiteNumber(profile.weeklyHoursActual) * 60)} นาที / {finiteNumber(profile.weeklyHoursGoal)} ชั่วโมง
                </div>
                <div className="rounded-full h-1.5 bg-gray-100 mt-2 overflow-hidden">
                  <div className="h-full bg-brand-primary rounded-full" style={{ width: `${weeklyPct}%` }} />
                </div>
              </div>

              {profile.videosTotal > 0 && (
                <div className="card-surface rounded-2xl p-5 bg-white">
                  <div className="flex items-center gap-2 mb-2">
                    <Video size={16} className="text-teal" />
                    <span className="text-[14px] font-bold text-ink">วิดีโอที่ดูจบแล้ว</span>
                  </div>
                  <div className="text-[14px] text-ink font-semibold">
                    {profile.videosCompleted} / {profile.videosTotal} คลิป
                  </div>
                  <div className="rounded-full h-1.5 bg-gray-100 mt-2 overflow-hidden">
                    <div
                      className="h-full bg-ink rounded-full"
                      style={{ width: `${Math.round((profile.videosCompleted / profile.videosTotal) * 100)}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {activeEnrollments.length > 0 && (
            <div className="card-surface rounded-2xl bg-white overflow-hidden mb-8">
              <div className="px-5 py-3 border-b border-gray-200">
                <span className="text-[14px] font-bold text-ink">รายวิชาที่ลงทะเบียนเรียนทั้งหมด ({activeEnrollments.length})</span>
              </div>
              <div className="flex flex-col">
                {activeEnrollments.slice((enrolledPage - 1) * DASHBOARD_TABLE_PAGE_SIZE, enrolledPage * DASHBOARD_TABLE_PAGE_SIZE).map(({ enrollment: e, course: c }) => {
                  const progress = courseProgress(c);
                  // เรียนครบทุก Lesson แล้วแต่ยังไม่ "passed" (ต้องทำแบบทดสอบผ่านก่อน)
                  // ต้องแยกจากทั้ง "ผ่านแล้วจริง" และ "กำลังเรียนอยู่" ให้ชัดเจน — ไม่งั้น
                  // แถบสีเขียวเต็ม 100% จะดูเหมือนผ่านแล้วทั้งที่ยังไม่ผ่านแบบทดสอบเลย
                  const awaitingQuiz = e.status === "in-progress" && progress >= 100;
                  return (
                    <Link
                      key={e.enrollmentId}
                      href={dashboardCourseHref(c.courseId, e.status)}
                      className="flex items-center justify-between gap-3 px-5 py-3 border-b border-gray-50 last:border-0 hover:bg-gray-50"
                    >
                      <div className="min-w-0">
                        <div className="text-[14px] font-semibold text-ink truncate">{courseName(c)}</div>
                        <div className="text-[13px] text-muted mt-0.5">
                          {e.type === "assigned" ? "ได้รับมอบหมาย" : "ลงทะเบียนเอง"}
                          {e.status === "passed" && " · ผ่านแล้ว"}
                          {awaitingQuiz && " · เรียนจบเนื้อหาแล้ว รอทำแบบทดสอบ"}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="w-20 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${progress}%`,
                              background: e.status === "passed" ? "rgb(var(--c-ok))" : awaitingQuiz ? "#7C3AED" : "rgb(var(--c-amber))",
                            }}
                          />
                        </div>
                        <span className="text-[13px] text-muted w-9 text-right" title="ความคืบหน้าคำนวณจากกิจกรรมบังคับของรายวิชา เช่น วิดีโอ บทอ่าน แบบทดสอบ และ Lab">{progress}%</span>
                      </div>
                    </Link>
                  );
                })}
              </div>
              {activeEnrollments.length > DASHBOARD_TABLE_PAGE_SIZE && (
                <TablePager page={enrolledPage} setPage={setEnrolledPage} total={activeEnrollments.length} pageSize={DASHBOARD_TABLE_PAGE_SIZE} />
              )}
            </div>
          )}

          {assigned.length > 0 && (
            <div className="card-surface rounded-2xl bg-white overflow-hidden mb-8">
              <div className="px-5 py-3 border-b border-gray-200">
                <span className="text-[14px] font-bold text-ink">รายวิชาที่ได้รับมอบหมาย</span>
              </div>
              <table className="w-full text-[14px]">
                <thead>
                  <tr className="text-left text-muted border-b border-gray-100">
                    <th className="px-5 py-2">รายวิชา</th>
                    <th className="py-2">ผู้มอบหมาย</th>
                    <th className="py-2">ความคืบหน้า</th>
                    <th className="py-2">กำหนดส่ง</th>
                    <th className="py-2 pr-5">สถานะ</th>
                  </tr>
                </thead>
                <tbody>
                  {assigned.slice((assignedPage - 1) * DASHBOARD_TABLE_PAGE_SIZE, assignedPage * DASHBOARD_TABLE_PAGE_SIZE).map((e) => {
                    const c = courseById[e.courseId];
                    const isOverdue = overdueIds.has(e.enrollmentId);
                    // Real name when captured at assignment time (Workflow
                    // 22's assignedByDisplayName) — falls back to the old
                    // generic literal only for rows created before this
                    // field existed, or the silent department-policy sync.
                    const source = e.assignedByDisplayName ?? (e.assignedBy === "department-policy" ? "นโยบายแผนก" : "หัวหน้างาน");
                    const progress = e.progressPercent ?? (e.status === "passed" ? 100 : 0);
                    return (
                      <tr key={e.enrollmentId} className="border-b border-gray-50 last:border-0">
                        <td className="px-5 py-2.5 font-semibold text-ink">
                          <div className="flex items-center gap-1.5">
                            {c?.title ?? COURSE_UNRESOLVED}
                            {/* "เลือกบังคับหรือแนะนำ" (Workflow 22) */}
                            {e.assignmentType && (
                              <Pill tone={e.assignmentType === "mandatory" ? "amber" : "teal"}>
                                {e.assignmentType === "mandatory" ? "บังคับ" : "แนะนำ"}
                              </Pill>
                            )}
                          </div>
                          {/* "ระบุเหตุผลการมอบหมาย" (Workflow 22) — only set for
                              a real one-off manager/admin assignment, not
                              self-enroll or department-policy auto-sync. */}
                          {e.reason && <div className="text-[13px] text-muted font-normal mt-0.5">เหตุผล: {e.reason}</div>}
                        </td>
                        <td className="py-2.5 text-muted">{source}</td>
                        <td className="py-2.5">
                          <div className="flex items-center gap-2">
                            <div className="w-20 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                              <div className="h-full rounded-full" style={{ width: `${progress}%`, background: isOverdue ? "rgb(var(--c-red))" : progress === 100 ? "rgb(var(--c-ok))" : "rgb(var(--c-ink))" }} />
                            </div>
                            <span className="text-muted" title="ความคืบหน้าคำนวณจากกิจกรรมบังคับของรายวิชา เช่น วิดีโอ บทอ่าน แบบทดสอบ และ Lab">{progress}%</span>
                          </div>
                          {/* Workflow 27 ("Course Progress") — Overall Progress
                              ถ่วงน้ำหนัก (Lesson/Assessment/Lab/ผลประเมินหัวหน้า),
                              แสดงคู่กับความคืบหน้าด้านบน ไม่ได้แทนที่ */}
                          {overallProgressByCourse[e.courseId] != null && (
                            <div className="text-[13px] text-muted mt-0.5" title="Overall Progress ถ่วงน้ำหนัก: บทเรียน/แบบทดสอบ/งานปฏิบัติ/ผลประเมินหัวหน้า">
                              Overall {overallProgressByCourse[e.courseId]}%
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 text-muted">{e.dueDate ?? "-"}</td>
                        <td className="py-2.5 pr-5">
                          <Pill tone={isOverdue ? "red" : e.status === "passed" ? "teal" : "amber"}>
                            {isOverdue ? "เกินกำหนด" : e.status === "passed" ? "ผ่านแล้ว" : "กำลังเรียน"}
                          </Pill>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {assigned.length > DASHBOARD_TABLE_PAGE_SIZE && (
                <TablePager page={assignedPage} setPage={setAssignedPage} total={assigned.length} pageSize={DASHBOARD_TABLE_PAGE_SIZE} />
              )}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 mb-8">
            <div className="card-surface rounded-2xl bg-white p-5">
              <div className="flex items-center gap-2 mb-3">
                <Calendar size={15} className="text-teal" />
                <span className="text-[14px] font-bold text-ink">ปฏิทินการเรียน — {MONTH_NAMES_TH[month]} {year + 543}</span>
              </div>
              <div className="grid grid-cols-7 gap-1 text-center">
                {WEEKDAY_TH.map((w) => (
                  <div key={w} className="text-[13px] text-muted font-semibold pb-1">{w}</div>
                ))}
                {calendarCells.map((day, i) => (
                  <div key={i} className="relative text-[13px] py-1.5 rounded" style={{ background: day === bangkokToday ? "rgb(var(--c-amberbg))" : "transparent" }}>
                    {day ?? ""}
                    {day && dueDatesThisMonth.has(day) && (
                      <div
                        className="absolute rounded-full"
                        style={{ width: 5, height: 5, bottom: 2, left: "50%", transform: "translateX(-50%)", background: dueDatesThisMonth.get(day) === "red" ? "rgb(var(--c-red))" : "rgb(var(--c-ink))" }}
                      />
                    )}
                  </div>
                ))}
              </div>

              {upcomingDeadlines.length > 0 && (
                <div className="mt-3 pt-3 border-t border-gray-100 flex flex-col gap-1.5">
                  {upcomingDeadlines.map((d) => (
                    <div key={d.key} className="flex items-center justify-between gap-2 text-[13px]">
                      <span className="text-ink truncate">{d.title} <span className="text-muted">· {d.typeLabel}</span></span>
                      <span className={`shrink-0 font-semibold ${d.overdue ? "text-red" : d.daysLeft <= 7 ? "text-amber" : "text-muted"}`}>
                        {formatDueDateLabel(d.daysLeft, d.dueDate)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* การแจ้งเตือน + คำแนะนำ — merged into one prioritized feed
                (previously two separate full-width sections). */}
            <div className="lg:col-span-2 card-surface rounded-2xl bg-white p-5">
              <div className="flex items-center gap-2 mb-3">
                <Bell size={16} className="text-muted" />
                <span className="text-[14px] font-bold text-ink" title="สรุปสิ่งที่ต้องทำจากสถานะการเรียนปัจจุบัน ส่วนประวัติการแจ้งเตือนทั้งหมดอยู่ที่ไอคอนกระดิ่งด้านบน">สิ่งที่ต้องทำและคำแนะนำ</span>
                {notices.length > 0 && <Pill tone="red">{notices.length}</Pill>}
              </div>
              {notices.length === 0 && recommendedCourses.length === 0 ? (
                <div className="text-[14px] text-muted">ไม่มีงานที่ต้องทำหรือคำแนะนำใหม่ — ดูประวัติการแจ้งเตือนได้ที่ไอคอนกระดิ่งด้านบน</div>
              ) : (
                <div className="flex flex-col gap-2">
                  {notices.map((n, i) => (
                    <button
                      key={`n-${i}`}
                      type="button"
                      onClick={() => n.href && router.push(n.href)}
                      disabled={!n.href}
                      className="w-full text-left flex items-center gap-2 rounded-lg px-3 py-2 text-[14px] disabled:cursor-default"
                      style={{
                        background: n.tone === "red" ? "rgb(var(--c-redbg))" : n.tone === "amber" ? "rgb(var(--c-amberbg))" : "rgb(var(--c-okbg))",
                        color: n.tone === "red" ? "rgb(var(--c-red))" : n.tone === "amber" ? "rgb(var(--c-amberfg))" : "rgb(var(--c-ok))",
                      }}
                    >
                      <AlertCircle size={13} className="shrink-0" aria-hidden="true" /> {n.text}
                    </button>
                  ))}
                  {recommendedCourses.map((r) => (
                    <button
                      key={r.courseId}
                      onClick={() => router.push(`/course/${r.courseId}`)}
                      className="text-left rounded-lg border border-gray-100 px-3 py-2 hover:bg-gray-50 flex items-center gap-2"
                    >
                      <Sparkles size={13} className="text-teal shrink-0" />
                      <span className="text-[14px] text-ink">
                        <span className="font-semibold">{r.course.title}</span>{" "}
                        <span className="text-muted">— เพราะ {r.competencyName} ของคุณยังต่ำกว่าเป้าหมาย {r.gapScore}%</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <ChevronRight size={13} className="text-muted" />
            <button onClick={() => router.push("/catalog")} className="text-[14px] text-teal font-semibold underline">
              เลือกเรียนรายวิชาเพิ่มเติม
            </button>
          </div>
        </>
      ) : (
        <>
          {/* Header metric row — same real data as before, minus "ปฏิบัติตาม
              บังคับ" (already shown on the ภาพรวมของฉัน tab, no need twice). */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 mb-6">
            <div className="sm:col-span-2 card-surface rounded-2xl bg-white p-4 flex items-center gap-3">
              <div role="img" aria-label={`รูปโปรไฟล์ของ ${effectiveDisplayName ?? "ผู้ใช้"}`} className="w-11 h-11 rounded-full bg-primary text-primary-fg flex items-center justify-center font-bold text-[15px] shrink-0">
                {profileInitials(effectiveDisplayName)}
              </div>
              <div className="text-[14px] min-w-0">
                <div className="text-muted">ตำแหน่งปัจจุบัน</div>
                <div className="font-semibold text-ink truncate">{profile?.teamInfo?.position ?? "ยังไม่มีข้อมูลตำแหน่ง"}</div>
                <div className="text-muted mt-1.5">หัวหน้างาน</div>
                <div className="font-semibold text-ink">{profile?.teamInfo?.managerDisplayName ?? "ยังไม่ได้กำหนดหัวหน้างาน กรุณาติดต่อ HR หรือผู้ดูแลระบบ"}</div>
                {profile?.teamInfo?.mentorDisplayName && (
                  <>
                    <div className="text-muted mt-1.5">Mentor</div>
                    <div className="font-semibold text-ink truncate">{profile.teamInfo.mentorDisplayName}</div>
                  </>
                )}
              </div>
            </div>
            <MetricCard icon={Route} label="ความคืบหน้าเส้นทางการเรียนรู้" value={pathProgressAvg === null ? "—" : `${pathProgressAvg}%`} title="ค่าเฉลี่ยเลขคณิตของเปอร์เซ็นต์ทุกวิชาในเส้นทาง ปัดเป็นจำนวนเต็มใกล้ที่สุด" />
            <MetricCard icon={ClipboardCheck} label="ความพร้อมด้านทักษะเฉลี่ย" value={skillReadinessAvg === null ? "—" : `${skillReadinessAvg}%`} />
          </div>

          {/* Learning Path — real course steps grouped by product tag,
              ordered by level. Each step now links straight to the course
              (replaces the separate "รายวิชาในเส้นทางนี้" table below it,
              which just repeated the same rows with no extra info worth a
              whole second table). */}
          {pathsByTag.size === 0 && (
            <div className="card-surface rounded-2xl bg-white p-5 mb-6 text-center text-[14px] text-muted">
              ยังไม่มีเส้นทางการเรียนรู้ — ยังไม่ได้ลงทะเบียนเรียนรายวิชาใดเลย
            </div>
          )}
          {Array.from(pathsByTag.entries()).map(([tagName, tagCourses]) => (
            <div key={tagName} className="card-surface rounded-2xl bg-white p-5 mb-6">
              <div className="flex items-center justify-between gap-3 mb-5">
                <div className="text-[14px] font-bold text-ink">เส้นทางการเรียนรู้ ({tagName})</div>
                <div className="text-[13px] text-muted" aria-label={`ปลดล็อกแล้ว ${tagCourses.filter((course) => !course.locked).length} จาก ${tagCourses.length} รายวิชา`}>
                  ปลดล็อกแล้ว {tagCourses.filter((course) => !course.locked).length} จาก {tagCourses.length} รายวิชา
                </div>
              </div>

              <div className="flex items-start flex-wrap gap-y-5 mb-2">
                {tagCourses.map((c, i) => {
                  const e = enrollmentByCourse[c.courseId];
                  const locked = c.locked === true;
                  const passedCourse = e?.status === "passed";
                  const inProgressCourse = e?.status === "in-progress";
                  const progress = courseProgress(c);
                  const StepInner = (
                    <div className="flex flex-col items-center gap-1.5 w-[130px]">
                      <div
                        aria-label={passedCourse ? `${c.title} ผ่านแล้ว` : locked ? `${c.title} ถูกล็อก` : `ขั้นปัจจุบัน ${i + 1}: ${c.title}`}
                        className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-[14px] border-2 ${
                          passedCourse
                            ? "bg-teal border-teal text-white"
                            : inProgressCourse
                            ? "bg-white border-teal text-teal"
                            : locked
                            ? "bg-gray-100 border-gray-200 text-muted"
                            : "bg-white border-gray-300 text-muted"
                        }`}
                      >
                        {passedCourse ? <CheckCircle2 size={16} /> : locked ? <Lock size={14} /> : i + 1}
                      </div>
                      <div className="text-[13px] font-semibold text-ink text-center">{courseName(c)}</div>
                      <Pill tone={passedCourse ? "teal" : locked ? "neutral" : inProgressCourse ? "amber" : "neutral"}>
                        {passedCourse ? "ผ่านแล้ว" : inProgressCourse ? "กำลังเรียน" : locked ? "ล็อก" : "ยังไม่เริ่ม"}
                      </Pill>
                      <div className="text-[13px] text-muted">{progress}%</div>
                      {locked && c.prerequisites?.[0] && (
                        <Link href={`/course/${c.prerequisites[0].courseId}`} className="text-[13px] text-teal underline text-center" aria-label={c.lockReason}>
                          {c.lockReason ?? `ต้องผ่าน ${c.prerequisites[0].code ?? c.prerequisites[0].courseId} · ${c.prerequisites[0].title ?? ""} ก่อน`}
                        </Link>
                      )}
                    </div>
                  );
                  return (
                    <div key={c.courseId} className="flex items-start shrink-0">
                      {locked ? (
                        StepInner
                      ) : (
                        <Link href={`/course/${c.courseId}`} className="hover:opacity-80">
                          {StepInner}
                        </Link>
                      )}
                      {i < tagCourses.length - 1 && (
                        <div className={`h-0.5 w-10 mt-[18px] ${passedCourse ? "bg-ink" : "bg-gray-200"}`} style={{ borderTop: passedCourse ? undefined : "2px dashed #E5E7EB" }} />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          {/* Workflow 21 "แนะนำ Course หรือ Learning Path" — ต่างจาก
              pathsByTag ด้านบน (ซึ่งเป็นรายวิชาที่ลงทะเบียนแล้ว) บล็อกนี้คือ
              รายวิชาที่ "ยังไม่ได้ลงทะเบียน" แต่ระบบแนะนำเพราะ skill gap สูง
              จัดกลุ่มตาม Learning Track และเรียงตามระดับ (101 -> 501) */}
          {learningPath.length > 0 && (
            <div className="card-surface rounded-2xl bg-white p-5 mb-6">
              <div className="flex items-center gap-2 mb-1">
                <Sparkles size={15} className="text-teal" />
                <span className="text-[14px] font-bold text-ink">เส้นทางการเรียนรู้ที่แนะนำ (ตาม Skill Gap)</span>
              </div>
              <div className="text-[13px] text-muted mb-4">แนะนำจากทักษะที่ยังต่ำกว่าเป้าหมาย — ยังไม่ได้ลงทะเบียนเรียน</div>
              <div className="flex flex-col gap-4">
                {learningPath.map((track) => (
                  <div key={track.trackName}>
                    <div className="text-[14px] font-semibold text-ink mb-2">{track.trackName}</div>
                    <div className="flex items-center flex-wrap gap-2">
                      {track.steps.map((step, i) => (
                        <Fragment key={step.courseId}>
                          <Link
                            href={`/course/${step.courseId}`}
                            className="flex flex-col items-center gap-1 w-[120px] rounded-lg border border-gray-200 px-2 py-2 hover:bg-gray-50"
                            title={`เพราะ ${step.competencyName} ยังต่ำกว่าเป้าหมาย ${step.gapScore}%`}
                          >
                            <Pill tone="neutral">{step.level}</Pill>
                            <div className="text-[13px] font-semibold text-ink text-center line-clamp-2">
                              {step.titleTh ?? step.courseId}
                            </div>
                          </Link>
                          {i < track.steps.length - 1 && <div className="h-0.5 w-6 bg-gray-200 shrink-0" />}
                        </Fragment>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ความพร้อมทักษะ — radar+table shown by default; "ย่อ" collapses
              it to a top-3-gaps summary for anyone who wants the space back. */}
          <div className="card-surface rounded-2xl bg-white p-5 mb-6">
            <div className="flex items-center justify-between mb-3">
              <div className="text-[14px] font-bold text-ink">ความพร้อมด้านทักษะ (Competency Framework)</div>
              {skillGaps.length > 0 && (
                <button
                  onClick={() => setSkillDetailExpanded((v) => !v)}
                  className="flex items-center gap-1 text-[14px] font-semibold text-teal"
                >
                  {skillDetailExpanded ? "ย่อ" : "ดู Radar Chart แบบเต็ม"}
                  <ChevronDown size={13} className={skillDetailExpanded ? "rotate-180 transition-transform" : "transition-transform"} />
                </button>
              )}
            </div>
            {skillGaps.length === 0 ? (
              <div className="text-[14px] text-muted py-4 text-center">
                <div className="text-[18px] font-bold text-ink">—</div>
                <div>{skillStatus?.status === "NOT_CONFIGURED" ? "ยังไม่ได้กำหนดกรอบทักษะสำหรับการคำนวณ" : "ยังไม่ได้ประเมิน: ไม่มีหลักฐานทักษะที่ผ่านการรับรอง"}</div>
                <div className="mt-1">ขั้นตอนถัดไป: {skillStatus?.nextAction ?? "ตรวจสอบการตั้งค่ากรอบทักษะกับผู้ดูแลระบบ"}</div>
              </div>
            ) : !skillDetailExpanded ? (
              <div className="flex flex-col gap-2">
                <div className="text-[13px] text-muted mb-1">ทักษะที่ควรพัฒนาก่อน (ต่ำสุด 3 อันดับ)</div>
                {lowestSkills.map((s) => (
                  <div key={s.competencyId} className="flex items-center justify-between text-[14px]">
                    <span className="text-ink">{s.competencyName}</span>
                    <span className={s.gapScore > 40 ? "text-red font-semibold" : "text-muted"}>{s.proficiencyScore}% พร้อม</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid gap-4 items-center" style={{ gridTemplateColumns: "3fr 2fr" }}>
                <div style={{ height: 240 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart data={radarData} outerRadius="58%" margin={{ top: 20, right: 48, bottom: 20, left: 48 }}>
                      <PolarGrid />
                      <PolarAngleAxis
                        dataKey="skill"
                        tick={{ fontSize: 10 }}
                        tickFormatter={(v: string) => (v.length > 9 ? `${v.slice(0, 9)}…` : v)}
                      />
                      <Radar dataKey="readiness" stroke="rgb(var(--c-ok))" fill="rgb(var(--c-ok))" fillOpacity={0.35} />
                    </RadarChart>
                  </ResponsiveContainer>
                </div>
                <div className="overflow-y-auto" style={{ maxHeight: 240 }}>
                  <table className="w-full text-[14px]">
                    <thead>
                      <tr className="text-left text-muted border-b border-gray-100">
                        <th className="pb-1.5 font-medium">ทักษะ</th>
                        <th className="pb-1.5 font-medium">ความพร้อม</th>
                        <th className="pb-1.5 font-medium">ช่องว่าง</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Array.from(skillGapsByCategory.entries()).map(([category, items]) => (
                        <Fragment key={category}>
                          <tr>
                            <td colSpan={3} className="pt-2.5 pb-1 text-[13px] font-bold uppercase tracking-wide text-teal">
                              {category}
                            </td>
                          </tr>
                          {items.map((s) => (
                            <tr key={s.competencyId} className="border-b border-gray-50">
                              <td className="py-1.5">{s.competencyName}</td>
                              <td className="py-1.5" title={`เป้าหมาย ${s.targetLevel}%`}>{s.proficiencyScore}%</td>
                              <td className="py-1.5">
                                <span className={s.gapScore > 40 ? "text-red font-semibold" : "text-muted"}>{s.gapScore}%</span>
                              </td>
                            </tr>
                          ))}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            {skillGaps.some((s) => s.gapScore > 40) && (
              <div className="mt-3">
                <LoopBanner tone="amber" icon={Sparkles}>
                  Auto-Recommend: จากช่องว่างทักษะที่ยังสูง ระบบจะแนะนำรายวิชาที่เกี่ยวข้องให้คุณอัตโนมัติในหน้าเลือกรายวิชา
                </LoopBanner>
              </div>
            )}
            {quizSkillSummary && (quizSkillSummary.strengths.length > 0 || quizSkillSummary.gaps.length > 0) && (
              <div className="grid grid-cols-2 gap-4 mt-4 pt-4 border-t border-gray-100">
                <div>
                  <div className="text-[13px] font-bold text-teal mb-1">จุดเด่นจากแบบทดสอบ</div>
                  {quizSkillSummary.strengths.length === 0 ? (
                    <div className="text-[13px] text-muted">ยังไม่มีจุดที่โดดเด่นชัดเจน</div>
                  ) : (
                    <div className="flex flex-col gap-1">
                      {quizSkillSummary.strengths.map((s) => (
                        <div key={s.subSkill} className="text-[14px] text-ink">
                          {s.subSkill} <span className="text-muted">({s.correctCount}/{s.totalCount})</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <div className="text-[13px] font-bold text-red mb-1">ยังขาดจากแบบทดสอบ</div>
                  {quizSkillSummary.gaps.length === 0 ? (
                    <div className="text-[13px] text-muted">ไม่มีจุดที่ต้องพัฒนาเพิ่มตอนนี้</div>
                  ) : (
                    <div className="flex flex-col gap-1">
                      {quizSkillSummary.gaps.map((s) => (
                        <div key={s.subSkill} className="text-[14px] text-ink">
                          {s.subSkill} <span className="text-muted">({s.correctCount}/{s.totalCount})</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 mb-6 items-start">
            {/* การเติบโตในสายอาชีพ + Career Readiness — merged into one card
                (previously a small header mini-card plus a separate
                full-width checklist, both answering "am I ready for the
                next role"). */}
            <div className="lg:col-span-2 card-surface rounded-2xl bg-white p-5">
              <div className="flex items-center gap-2 mb-3">
                <Rocket size={16} className="text-teal" />
                <span className="text-[14px] font-bold text-ink">การเติบโตในสายอาชีพ</span>
              </div>
              {readiness?.careerGoal ? (
                <div className="mb-4 rounded-xl bg-surface p-3.5">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="text-[14px] font-bold text-ink">{readiness.careerGoal.targetPosition}</span>
                    {readiness.careerGoal.managerApproved && <Pill tone="teal">หัวหน้างานอนุมัติแล้ว</Pill>}
                  </div>
                  <div className="text-[13px] text-muted mt-1">
                    พร้อม {readiness.careerGoal.readinessPercent}% (ผ่านแล้ว {readiness.careerGoal.coursesPassedForGoal}/{readiness.careerGoal.coursesRequired} รายวิชา)
                  </div>
                </div>
              ) : (
                <div className="text-[14px] text-muted mb-4">{profile?.teamInfo?.managerId ? "ยังไม่ได้ตั้งเป้าหมายตำแหน่งถัดไป — ให้หัวหน้างานกำหนดในหน้าแผนพัฒนา" : "ต้องกำหนดหัวหน้างานก่อน จึงจะกำหนดและทบทวนตำแหน่งเป้าหมายได้"}</div>
              )}
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="text-[14px] font-semibold text-ink">รายการตรวจสอบความพร้อมในสายอาชีพ</div>
                {readiness && <Pill tone={readiness.overallStatus === "APPROVED" ? "teal" : readiness.overallStatus === "READY_FOR_REVIEW" ? "amber" : "neutral"}>{readinessOverallLabel(readiness.overallStatus)}</Pill>}
              </div>
              {readiness && (
                <div className="grid grid-cols-1 gap-2">
                  {readiness.criteria.map((criterion) => (
                    <div key={criterion.key} className="rounded-xl border border-gray-100 p-3 text-[13px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-ink">{criterion.requirement}</span>
                        <Pill tone={criterion.status === "MET" ? "teal" : criterion.status === "IN_PROGRESS" || criterion.status === "PENDING" ? "amber" : "neutral"}>{criterionStatusLabel(criterion.status)}</Pill>
                      </div>
                      <div className="mt-1 text-muted">ผู้รับผิดชอบ: {ownerLabel(criterion.owner)} · ปัจจุบัน: {criterion.currentValue}</div>
                      <div className="mt-1 text-ink">ขั้นตอนถัดไป: {criterion.nextAction}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card-surface rounded-2xl bg-white p-5 h-full flex flex-col">
              <div className="flex items-center gap-2 mb-3">
                <Route size={16} className="text-teal" />
                <span className="text-[14px] font-bold text-ink">Development Plan</span>
              </div>
              <div className="flex flex-col gap-2.5 mb-3 overflow-y-auto" style={{ maxHeight: 180 }}>
                {widgetErrors.includes("development-plan") ? (
                  <WidgetLoadError onRetry={retryDevelopmentPlan} />
                ) : planItems.length === 0 ? (
                  <div className="text-[13px] text-muted">ยังไม่มีเป้าหมายพัฒนา — เพิ่มด้านล่างได้เลย</div>
                ) : (
                  planItems.map((item) => (
                    <button
                      key={item.itemId}
                      onClick={() => item.status !== "completed" && advanceGoalStatus(item)}
                      className="text-left rounded-xl border border-gray-100 p-2.5 hover:bg-gray-50"
                    >
                      <div className="text-[14px] font-semibold text-ink">{item.title}</div>
                      {item.description && <div className="mt-1 text-[13px] text-muted">{item.description}</div>}
                      {item.responsibleDisplayName && <div className="mt-1 text-[13px] text-muted">ผู้รับผิดชอบ: {item.responsibleDisplayName}</div>}
                      <div className="flex items-center justify-between mt-1">
                        <Pill tone={item.status === "completed" ? "teal" : item.status === "in_progress" ? "amber" : "neutral"}>
                          {STATUS_LABEL[item.status]}
                        </Pill>
                        {item.deadline && <span className="text-[13px] text-muted">กำหนด {item.deadline}</span>}
                      </div>
                      {item.mentorDisplayName && (
                        <div className="text-[13px] text-muted mt-1">Mentor: {item.mentorDisplayName}</div>
                      )}
                      <div className="rounded-full h-1 mt-1.5" style={{ background: "rgb(var(--c-line))" }}>
                        <div className="rounded-full h-1" style={{ width: `${item.progressPercent}%`, background: "rgb(var(--c-primary))" }} />
                      </div>
                    </button>
                  ))
                )}
              </div>
              <div className="grid grid-cols-1 gap-2 mt-auto" aria-label="แบบฟอร์มเพิ่มเป้าหมายพัฒนา">
                <input
                  value={newPlanGoalTitle}
                  onChange={(e) => setNewPlanGoalTitle(e.target.value)}
                  placeholder="ชื่อเป้าหมายพัฒนา"
                  aria-label="ชื่อเป้าหมายพัฒนา"
                  className="rounded-lg border border-gray-200 px-2 py-1.5 text-[13px]"
                />
                <textarea value={newPlanGoalDescription} onChange={(e) => setNewPlanGoalDescription(e.target.value)} placeholder="รายละเอียด" aria-label="รายละเอียดเป้าหมายพัฒนา" className="rounded-lg border border-gray-200 px-2 py-1.5 text-[13px]" rows={2} />
                <input value={newPlanGoalResponsible} onChange={(e) => setNewPlanGoalResponsible(e.target.value)} placeholder="ผู้รับผิดชอบ" aria-label="ผู้รับผิดชอบเป้าหมายพัฒนา" className="rounded-lg border border-gray-200 px-2 py-1.5 text-[13px]" />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <ThaiDateInput
                  value={newPlanGoalDeadline}
                  onChange={(e) => setNewPlanGoalDeadline(e.target.value)}
                  aria-label="วันครบกำหนดเป้าหมายพัฒนา"
                  className="rounded-lg border border-gray-200 px-2 py-1.5 text-[13px]"
                />
                <select value={newPlanGoalStatus} onChange={(e) => setNewPlanGoalStatus(e.target.value as DevelopmentPlanItemView["status"])} aria-label="สถานะเป้าหมายพัฒนา" className="rounded-lg border border-gray-200 px-2 py-1.5 text-[13px]">
                  <option value="not_started">ยังไม่เริ่ม</option><option value="in_progress">กำลังดำเนินการ</option><option value="completed">เสร็จแล้ว</option>
                </select>
                </div>
                <button
                  onClick={addPlanGoal}
                  disabled={savingPlanGoal || !newPlanGoalTitle.trim() || !newPlanGoalDescription.trim() || !newPlanGoalResponsible.trim()}
                  className="rounded-lg bg-teal text-white px-2.5 py-2 disabled:opacity-50"
                  aria-label="เพิ่มเป้าหมายพัฒนา"
                >
                  <span className="inline-flex items-center justify-center gap-1"><Plus size={14} /> เพิ่มเป้าหมายพัฒนา</span>
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="hidden lg:block lg:col-span-2" />
            <div className="flex flex-col gap-4">
              <SidebarCard title="Feedback จากหัวหน้างานและ Mentor" icon={<MessageSquare size={14} className="text-teal" />}>
                {ackError && <div className="text-[13px] text-red bg-redbg rounded-lg px-2 py-1 mb-2">{ackError}</div>}
                {feedbackNotes.length === 0 ? (
                  <div className="text-[13px] text-muted">ยังไม่มี Feedback</div>
                ) : (
                  <div className="flex flex-col gap-2.5 overflow-y-auto pr-1" style={{ maxHeight: 260 }}>
                    {feedbackNotes.map((f) => (
                      <div key={f.feedbackId} className="text-[14px]">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-ink">{f.authorDisplayName ?? f.authorId}</span>
                          <Pill tone={f.authorRole === "manager" ? "amber" : "teal"}>
                            {f.authorRole === "manager" ? "หัวหน้างาน" : "Mentor"}
                          </Pill>
                        </div>
                        <div className="text-[13px] text-ink mt-0.5">{f.text}</div>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-[13px] text-muted">{new Date(f.createdAt).toLocaleDateString("th-TH")}</span>
                          <button
                            onClick={() => !f.acknowledged && acknowledgeFeedback(f.feedbackId)}
                            disabled={f.acknowledged || acknowledgingId === f.feedbackId}
                            className={`text-[13px] font-semibold rounded px-1.5 py-0.5 disabled:opacity-100 ${
                              f.acknowledged ? "text-muted bg-gray-100 cursor-default" : "text-amber underline"
                            }`}
                          >
                            {f.acknowledged ? "กดยอมรับแล้ว" : acknowledgingId === f.feedbackId ? "กำลังยืนยัน..." : "ยอมรับ"}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </SidebarCard>

              <SidebarCard title="ใบประกาศนียบัตรและ Badge" icon={<Award size={14} className="text-teal" />}>
                <div className="flex flex-col gap-2 mb-3">
                  {certificates.length === 0 ? (
                    <div className="text-[13px] text-muted">ยังไม่มีใบประกาศนียบัตร — จะได้รับเมื่อผ่านรายวิชาและเงื่อนไขการประเมินครบถ้วน</div>
                  ) : (
                    certificates.map((cert) => (
                      <div key={cert.certificateId} className="flex items-center gap-2 text-[14px]">
                        <CheckCircle2 size={13} className="text-teal shrink-0" />
                        <span className="text-ink">{cert.courseTitle}</span>
                      </div>
                    ))
                  )}
                </div>
                <div className="text-[13px] text-muted mb-1.5">
                  Badge ปลดล็อกแล้ว {badgesEarned}/{badgesTotal}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {profile?.badges.map((b) => (
                    <span
                      key={b.id}
                      aria-label={`${b.label}: ${b.status === "UNLOCKED" ? "ปลดล็อกแล้ว" : "ยังล็อก"}, ความคืบหน้า ${b.progressCurrent} จาก ${b.progressRequired}`}
                      title={b.earned && b.earnedAt ? `ได้รับเมื่อ ${new Date(b.earnedAt).toLocaleDateString("th-TH")}` : `${b.description} — ${b.progressCurrent}/${b.progressRequired}`}
                      className={`text-[13px] font-semibold px-2 py-1 rounded-full ${b.earned ? "bg-tealbg text-teal" : "bg-gray-100 text-gray-400"}`}
                    >
                      <span>{b.label}</span><span className="ml-1 text-[13px]">{b.progressRequired > 0 ? `${badgeStatusLabel(b.status)} · ${b.progressCurrent}/${b.progressRequired}` : "ยังไม่มีงานที่ต้องส่ง"}</span>
                    </span>
                  ))}
                </div>
              </SidebarCard>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// Same prev/page-numbers/next pattern as catalog/page.tsx's "รายวิชาทั้งหมด"
// pager — copied rather than reinvented (see NETKA_IMPROVEMENTS.md §1.1).
function TablePager({ page, setPage, total, pageSize }: { page: number; setPage: (p: number) => void; total: number; pageSize: number }) {
  const pageCount = Math.ceil(total / pageSize);
  return (
    <div className="flex items-center justify-center gap-2 py-3 border-t border-gray-100">
      <button
        onClick={() => setPage(Math.max(1, page - 1))}
        disabled={page === 1}
        className="rounded-lg px-3 py-1.5 border border-gray-200 text-[14px] font-semibold disabled:opacity-40"
      >
        ก่อนหน้า
      </button>
      {Array.from({ length: pageCount }, (_, i) => i + 1).map((p) => (
        <button
          key={p}
          onClick={() => setPage(p)}
          className="rounded-lg px-3 py-1.5 text-[14px] font-semibold"
          style={{ background: p === page ? "rgb(var(--c-primary))" : "transparent", color: p === page ? "#fff" : "rgb(var(--c-muted))" }}
        >
          {p}
        </button>
      ))}
      <button
        onClick={() => setPage(Math.min(pageCount, page + 1))}
        disabled={page === pageCount}
        className="rounded-lg px-3 py-1.5 border border-gray-200 text-[14px] font-semibold disabled:opacity-40"
      >
        ถัดไป
      </button>
    </div>
  );
}

function WidgetLoadError({ onRetry }: { onRetry: () => void }) {
  return <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700">
    <div>ไม่สามารถโหลดข้อมูลส่วนนี้ได้</div>
    <button type="button" onClick={onRetry} className="mt-2 rounded border border-red-300 bg-white px-2 py-1 font-semibold">ลองใหม่</button>
  </div>;
}

function MetricCard({ icon: Icon, label, value, title }: { icon: any; label: string; value: string; title?: string }) {
  return (
    <div className="card-surface rounded-2xl bg-white p-4 flex flex-col items-center justify-center text-center" title={title}>
      <Icon size={18} className="text-teal mb-1.5" />
      <div className="text-[17px] font-bold text-ink">{value}</div>
      <div className="text-[13px] text-muted mt-0.5">{label}</div>
    </div>
  );
}

function SidebarCard({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="card-surface rounded-2xl bg-white p-4">
      <div className="flex items-center gap-2 mb-2.5">
        {icon}
        <span className="text-[14px] font-bold text-ink">{title}</span>
      </div>
      {children}
    </div>
  );
}
