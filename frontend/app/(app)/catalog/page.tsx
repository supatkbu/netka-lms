"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Skeleton, SkeletonCards, SkeletonRows } from "@/components/ui/Skeleton";
import { Award, Play, Sparkles } from "lucide-react";
import { api, Course, CourseLevel, Enrollment, ProfileSummary, RecommendedCourse } from "@/lib/api";
import CourseCard, { LEVEL_COLOR, LEVEL_LABEL, getCourseCardCtaLabel, getOverviewDueLabel } from "@/components/CourseCard";
import { useEffectiveUserId } from "@/lib/useEffectiveUserId";
import { buildCatalogIndex, filterAndSortCatalog } from "@/lib/catalog-model";
import {
  CatalogItemProps,
  CatalogViewMode,
  CatalogViewToggle,
  CourseListItem,
  CourseTable,
  loadCatalogViewMode,
  saveCatalogViewMode,
} from "@/components/CourseCatalogViews";
import { courseName } from "@/lib/course-name";

const QUICK_FILTERS = ["ทั้งหมด", "แนะนำสำหรับคุณ", "ต้องเรียน", "กำลังเรียน", "จบแล้ว"] as const;
type QuickFilter = (typeof QUICK_FILTERS)[number];

const DURATION_BUCKETS = ["ทั้งหมด", "ต่ำกว่า 2 ชม.", "2-5 ชม.", "มากกว่า 5 ชม."] as const;

const STUDY_TIPS = [
  "ควรเรียนวันละ 30-45 นาที เพื่อรักษาความต่อเนื่อง",
  "ทำแบบทดสอบหลังเรียนทุกบทเพื่อวัดความเข้าใจ",
  "นำความรู้ไปใช้จริงเพื่อพัฒนาทักษะให้เร็วขึ้น",
];

export default function CatalogPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-muted">กำลังโหลดรายวิชา...</div>}>
      <CatalogContent />
    </Suspense>
  );
}

function CatalogContent() {
  const { userId, employeeListLoading, employeeListError, retryEmployeeList } = useEffectiveUserId();
  const searchParams = useSearchParams();
  const initialQ = searchParams.get("q") ?? "";

  const [courses, setCourses] = useState<Course[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [profile, setProfile] = useState<ProfileSummary | null>(null);
  const [recommendations, setRecommendations] = useState<RecommendedCourse[]>([]);
  const [inProgressPercents, setInProgressPercents] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const loadGeneration = useRef(0);

  const [search, setSearch] = useState(initialQ);
  const [quickFilter, setQuickFilter] = useState<QuickFilter>("ทั้งหมด");
  const [category, setCategory] = useState("ทั้งหมด");
  const [level, setLevel] = useState("ทั้งหมด");
  const [duration, setDuration] = useState<(typeof DURATION_BUCKETS)[number]>("ทั้งหมด");
  const [sortBy, setSortBy] = useState<"แนะนำ" | "ชื่อ A-Z" | "ระยะเวลา" | "ใหม่ล่าสุด">("แนะนำ");
  const hasActiveFilters =
    search.trim().length > 0 ||
    quickFilter !== "ทั้งหมด" ||
    category !== "ทั้งหมด" ||
    level !== "ทั้งหมด" ||
    duration !== "ทั้งหมด" ||
    sortBy !== "แนะนำ";

  // "รายวิชาทั้งหมด" pagination — 20 per page, page 2+ for the rest.
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState<CatalogViewMode>("grid");
  useEffect(() => setViewMode(loadCatalogViewMode()), []);
  const changeViewMode = (mode: CatalogViewMode) => {
    setViewMode(mode);
    saveCatalogViewMode(mode);
  };
  const PAGE_SIZE = 20;
  useEffect(() => {
    setPage(1);
  }, [search, quickFilter, category, level, duration, sortBy]);

  function clearFilters() {
    setSearch("");
    setQuickFilter("ทั้งหมด");
    setCategory("ทั้งหมด");
    setLevel("ทั้งหมด");
    setDuration("ทั้งหมด");
    setSortBy("แนะนำ");
  }

  useEffect(() => {
    const generation = ++loadGeneration.current;
    if (!userId) {
      setLoading(employeeListLoading);
      setLoadError(employeeListError);
      setCourses([]);
      setEnrollments([]);
      setProfile(null);
      setRecommendations([]);
      setInProgressPercents({});
      return;
    }

    setLoading(true);
    setLoadError(null);
    setCourses([]);
    setEnrollments([]);
    setProfile(null);
    setRecommendations([]);
    setInProgressPercents({});

    Promise.all([
      api.courses.list(userId),
      api.enrollments.mine(userId),
      api.profile.getSummary(userId),
      api.skillGap.recommendations(userId),
    ])
      .then(async ([nextCourses, nextEnrollments, nextProfile, nextRecommendations]) => {
        const inProgress = nextEnrollments.filter(
          (enrollment) => enrollment.status === "in-progress" || enrollment.status === "overdue"
        );
        const progressPairs = await Promise.all(
          inProgress.map(async (enrollment) => {
            const breakdown = await api.progress.overall(userId, enrollment.courseId);
            return [enrollment.courseId, breakdown.requiredActivityPercent] as const;
          })
        );
        if (loadGeneration.current !== generation) return;
        setCourses(nextCourses);
        setEnrollments(nextEnrollments);
        setProfile(nextProfile);
        setRecommendations(nextRecommendations);
        setInProgressPercents(Object.fromEntries(progressPairs));
      })
      .catch((error: unknown) => {
        if (loadGeneration.current !== generation) return;
        setLoadError(error instanceof Error ? error.message : "โหลดข้อมูล Course Catalog ไม่สำเร็จ");
      })
      .finally(() => {
        if (loadGeneration.current === generation) setLoading(false);
      });

    return () => {
      if (loadGeneration.current === generation) loadGeneration.current += 1;
    };
  }, [userId, employeeListLoading, employeeListError, retryToken]);

  // A withdrawn enrollment (enrollments_status_enum: in-progress|passed|
  // overdue|withdrawn) means the learner explicitly un-enrolled — it must
  // behave as if it doesn't exist for catalog purposes (course reads as
  // available/not-enrolled again), not as a pseudo-"overdue"/mandatory
  // status. Filter it out once here so every derived value below (map,
  // mandatory list, quick filters, ranking) stays consistent.
  const catalogIndex = useMemo(
    () => buildCatalogIndex(courses, enrollments, recommendations),
    [courses, enrollments, recommendations]
  );
  const {
    activeEnrollments,
    enrollmentByCourse,
    passedCourseIds,
    recommendedCourseIds,
    mandatoryEnrollments,
    stats,
  } = catalogIndex;
  const isLocked = (course: Course) =>
    course.locked ?? (!!course.prerequisiteCourseId && !passedCourseIds.has(course.prerequisiteCourseId));
  const mandatoryHoursTotal = mandatoryEnrollments.reduce((sum, e) => {
    const c = courses.find((c) => c.courseId === e.courseId);
    return sum + (c?.hours ?? 0);
  }, 0);
  const continueLearning = activeEnrollments
    .filter((e) => e.status === "in-progress" || e.status === "overdue")
    .sort((a, b) => new Date(b.updatedAt ?? 0).getTime() - new Date(a.updatedAt ?? 0).getTime())[0];
  const continueLearningCourse = continueLearning ? courses.find((c) => c.courseId === continueLearning.courseId) : null;

  const categories = ["ทั้งหมด", ...Array.from(new Set(courses.map((c) => c.tag).filter(Boolean)))];
  const levelsPresent = Array.from(new Set(courses.map((c) => c.level))).sort() as CourseLevel[];

  const sorted = filterAndSortCatalog(courses, catalogIndex, {
    search,
    quickFilter,
    category,
    level,
    duration,
    sortBy,
  });

  if (loading || employeeListLoading) return (
    <div className="p-4 lg:p-8 max-w-6xl mx-auto min-w-0" aria-busy="true">
      <Skeleton className="h-8 w-48 mb-2" />
      <Skeleton className="h-4 w-72 mb-6" />
      <SkeletonCards count={4} className="mb-6" />
      <Skeleton className="h-11 w-full mb-4" />
      <SkeletonRows count={5} />
    </div>
  );
  if (loadError || employeeListError) return (
    <div className="p-8" role="alert">
      <p className="text-sm text-red-700">โหลด Course Catalog ไม่สำเร็จ: {loadError ?? employeeListError}</p>
      <button className="mt-3 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-white" onClick={() => { retryEmployeeList(); setRetryToken((value) => value + 1); }}>ลองใหม่</button>
    </div>
  );
  if (!userId) return <div className="p-8 text-sm text-muted">ไม่มีผู้ใช้สำหรับแสดง Course Catalog</div>;

  const badgesEarned = profile?.badges.filter((b) => b.earned).length ?? 0;
  const badgesTotal = profile?.badges.length ?? 0;
  const levelPct = profile
    ? Math.min(
        100,
        Math.round(
          ((profile.points - profile.currentLevelThreshold) / Math.max(1, profile.nextLevelThreshold - profile.currentLevelThreshold)) * 100
        )
      )
    : 0;

  return (
    <div className="p-4 md:p-8 max-w-7xl mx-auto grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_300px] gap-6 items-start">
      <div>
        <h1 className="font-bold text-2xl text-ink mb-1">เลือกรายวิชา</h1>
        <p className="text-[13px] text-muted mb-5">ค้นหารายวิชาและลงทะเบียนเรียนที่เหมาะกับคุณ</p>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
          <StatCard label="แนะนำสำหรับคุณ" value={stats.recommended} tone="teal" />
          <StatCard label="ต้องเรียน" value={stats.mandatory} tone="amber" />
          <StatCard label="กำลังเรียน" value={stats.inProgress} tone="blue" />
          <StatCard label="จบแล้ว" value={stats.completed} tone="green" />
        </div>

        <label className="block text-[12px] font-semibold text-gray-700 mb-1.5" htmlFor="catalog-search">
          ค้นหารายวิชา
        </label>
        <input
          id="catalog-search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ค้นหาด้วยชื่อรายวิชา หรือรหัสวิชา"
          className="w-full rounded-xl border border-gray-200 px-4 py-2.5 text-[13px] mb-3"
        />

        <div className="flex flex-wrap gap-2 mb-4 items-center">
          <FilterSelect label="หมวดหมู่" value={category} options={categories} onChange={setCategory} />
          <LevelSegment value={level} levels={levelsPresent} onChange={setLevel} />
          <FilterSelect label="ระยะเวลา" value={duration} options={[...DURATION_BUCKETS]} onChange={(v) => setDuration(v as any)} />
          <FilterSelect
            label="เรียงตาม"
            value={sortBy}
            options={["แนะนำ", "ชื่อ A-Z", "ระยะเวลา", "ใหม่ล่าสุด"]}
            onChange={(v) => setSortBy(v as any)}
          />
          {hasActiveFilters && (
            <button
              onClick={clearFilters}
              className="ml-2 px-3.5 py-1.5 rounded-lg border border-gray-300 bg-white text-gray-700 text-[13px] hover:bg-gray-50"
            >
              ✕ ล้างตัวกรอง
            </button>
          )}
        </div>

        <div className="flex gap-2 mb-6 flex-wrap">
          {QUICK_FILTERS.map((f) => (
            <button
              key={f}
              onClick={() => setQuickFilter(f)}
              aria-pressed={quickFilter === f}
              className={`rounded-full px-4 py-1.5 text-[12.5px] font-semibold border ${
                quickFilter === f ? "bg-ink text-page border-ink" : "bg-white text-gray-600 border-gray-200"
              }`}
            >
              {f}
            </button>
          ))}
        </div>

        {mandatoryEnrollments.length > 0 && (
          <Section
            title="รายวิชาบังคับ"
            right={
              <span className="text-[11.5px] font-semibold text-amber-700">
                ต้องเรียนอีก {mandatoryEnrollments.length} วิชา รวม {mandatoryHoursTotal} ชั่วโมง
              </span>
            }
          >
            <div className="flex flex-col gap-2">
              {mandatoryEnrollments.map((e) => {
                const c = courses.find((c) => c.courseId === e.courseId);
                if (!c) return null;
                return (
                  <Link
                    key={e.enrollmentId}
                    href={`/course/${c.courseId}`}
                    className="flex items-center justify-between rounded-xl border border-gray-200 p-3 hover:shadow-sm transition-shadow"
                  >
                    <div>
                      <div className="text-[11px] font-bold text-teal">{c.code}</div>
                      <div className="text-[13px] font-semibold text-ink">{courseName(c)}</div>
                    </div>
                    <span className="text-[11.5px] text-amber-700 font-medium">
                      {getOverviewDueLabel(e.dueDate)}
                    </span>
                  </Link>
                );
              })}
            </div>
          </Section>
        )}

        {continueLearning && continueLearningCourse && (
          <Section title="เรียนต่อจากครั้งล่าสุด">
            <Link
              href={`/course/${continueLearningCourse.courseId}`}
              className="flex items-center justify-between rounded-xl border border-gray-200 p-4 hover:shadow-sm transition-shadow gap-4"
            >
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-bold text-teal">{continueLearningCourse.code}</div>
                <div className="text-[14px] font-semibold text-ink mt-0.5">{continueLearningCourse.title}</div>
                <div className="mt-2 flex items-center justify-between gap-3">
                  <div className="rounded-full h-1.5 flex-1" style={{ background: "rgb(var(--c-line))" }}>
                    <div
                      className="rounded-full h-1.5"
                      style={{
                        width: `${continueLearning.status === "passed" ? 100 : inProgressPercents[continueLearning.courseId] ?? 0}%`,
                        background: continueLearning.status === "overdue" ? "rgb(var(--c-red))" : "rgb(var(--c-ink))",
                      }}
                    />
                  </div>
                  <span className="text-[11px] font-semibold text-muted shrink-0">
                    {continueLearning.status === "passed" ? 100 : inProgressPercents[continueLearning.courseId] ?? 0}%
                  </span>
                </div>
              </div>
              <button className="shrink-0 rounded-lg bg-teal text-white text-[12px] font-semibold px-3 py-2">
                เรียนต่อ
              </button>
            </Link>
          </Section>
        )}

        <Section title={`รายวิชาทั้งหมด (${sorted.length})`} right={<CatalogViewToggle value={viewMode} onChange={changeViewMode} />}>
          {(() => {
            const items: CatalogItemProps[] = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((c) => {
              const enrollment = enrollmentByCourse[c.courseId];
              const progress = !enrollment
                ? 0
                : enrollment.status === "passed"
                ? 100
                : enrollment.status === "in-progress" || enrollment.status === "overdue"
                ? inProgressPercents[c.courseId] ?? 0
                : 0;
              const statusLabel = enrollment
                ? enrollment.status === "passed"
                  ? "จบแล้ว"
                  : enrollment.status === "in-progress"
                  ? "กำลังเรียน"
                  : enrollment.status === "overdue"
                  ? "เกินกำหนด"
                  : enrollment.type === "assigned"
                  ? "มอบหมายให้เรียน"
                  : "กำลังเรียน"
                : "ยังไม่ได้ลงทะเบียน";
              return {
                course: c,
                href: `/course/${c.courseId}`,
                locked: isLocked(c),
                recommended: recommendedCourseIds.has(c.courseId),
                progress,
                statusLabel,
                dueDate: enrollment?.dueDate,
              };
            });
            if (sorted.length === 0) {
              return <div className="text-[13px] text-muted py-8 text-center">ไม่พบรายวิชาที่ตรงกับตัวกรอง</div>;
            }
            if (viewMode === "table") return <CourseTable items={items} />;
            if (viewMode === "list") {
              return (
                <div className="flex flex-col gap-2.5">
                  {items.map((item) => (
                    <CourseListItem key={item.course.courseId} {...item} />
                  ))}
                </div>
              );
            }
            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {items.map((item) => (
                  <CourseCard key={item.course.courseId} {...item} />
                ))}
              </div>
            );
          })()}
          {sorted.length > PAGE_SIZE && (
            <div className="flex items-center justify-center gap-2 mt-5">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="rounded-lg px-3 py-1.5 border border-gray-200 text-[12.5px] font-semibold disabled:opacity-40"
              >
                ก่อนหน้า
              </button>
              {Array.from({ length: Math.ceil(sorted.length / PAGE_SIZE) }, (_, i) => i + 1).map((p) => (
                <button
                  key={p}
                  onClick={() => setPage(p)}
                  className="rounded-lg px-3 py-1.5 text-[12.5px] font-semibold"
                  style={{
                    background: p === page ? "rgb(var(--c-primary))" : "transparent",
                    color: p === page ? "#fff" : "rgb(var(--c-muted))",
                  }}
                >
                  {p}
                </button>
              ))}
              <button
                onClick={() => setPage((p) => Math.min(Math.ceil(sorted.length / PAGE_SIZE), p + 1))}
                disabled={page === Math.ceil(sorted.length / PAGE_SIZE)}
                className="rounded-lg px-3 py-1.5 border border-gray-200 text-[12.5px] font-semibold disabled:opacity-40"
              >
                ถัดไป
              </button>
            </div>
          )}
        </Section>
      </div>

      <div className="flex flex-col gap-4">
        {recommendations.length > 0 && (
          <Section title="ทักษะที่ควรพัฒนา" icon={<Sparkles size={14} className="text-teal" />}>
            <div className="flex flex-col gap-3">
              {Array.from(new Map(recommendations.map((r) => [r.competencyName, r.gapScore])).entries()).map(([name, gap]) => (
                <div key={name}>
                  <div className="flex justify-between text-[12px] mb-1">
                    <span className="text-ink font-medium">{name}</span>
                    <span className="text-muted">ช่องว่าง {gap}%</span>
                  </div>
                  <div className="rounded-full h-1.5" style={{ background: "rgb(var(--c-line))" }}>
                    <div className="rounded-full h-1.5" style={{ width: `${gap}%`, background: "rgb(var(--c-ink))" }} />
                  </div>
                </div>
              ))}
            </div>
          </Section>
        )}

        {profile && (
          <Section title="แต้มสะสมและเหรียญตรา" icon={<Award size={14} className="text-teal" />}>
            <div className="text-[12.5px] text-muted mb-1">
              เลเวล {profile.level} · {profile.points} คะแนน
            </div>
            <div className="rounded-full h-1.5 mb-3" style={{ background: "rgb(var(--c-line))" }}>
              <div className="rounded-full h-1.5" style={{ width: `${levelPct}%`, background: "rgb(var(--c-ok))" }} />
            </div>
            <div className="text-[12.5px] text-ink">
              ปลดล็อกเหรียญตราแล้ว {badgesEarned}/{badgesTotal}
            </div>
          </Section>
        )}

        <Section title="คำแนะนำการเรียน">
          <ul className="flex flex-col gap-2">
            {STUDY_TIPS.map((tip) => (
              <li key={tip} className="text-[12.5px] text-muted flex items-start gap-1.5">
                <span className="text-teal">•</span> {tip}
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </div>
  );
}

function StatCard({ label, value, tone }: { label: string; value: number; tone: "teal" | "amber" | "blue" | "green" }) {
  const colors: Record<string, string> = {
    // One neutral tile style; the tone prop is kept so call sites don't change.
    teal: "text-ink bg-surface",
    amber: "text-ink bg-surface",
    blue: "text-ink bg-surface",
    green: "text-ink bg-surface",
  };
  return (
    <div className={`rounded-xl p-3.5 ${colors[tone]}`}>
      <div className="text-[20px] font-bold">{value}</div>
      <div className="text-[11.5px] font-medium mt-0.5">{label}</div>
    </div>
  );
}

function LevelSegment({
  value,
  levels,
  onChange,
}: {
  value: string;
  levels: CourseLevel[];
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex items-center rounded-lg border border-gray-200 overflow-hidden">
      <button
        onClick={() => onChange("ทั้งหมด")}
        aria-label="ทุกระดับ"
        className={`px-3.5 py-1.5 text-[12.5px] font-semibold border-r border-gray-200 ${
          value === "ทั้งหมด" ? "bg-ink text-page" : "bg-white text-gray-600"
        }`}
      >
        ทุกระดับ
      </button>
      {levels.map((lv, i) => {
        const active = value === lv;
        return (
          <button
            key={lv}
            onClick={() => onChange(lv)}
            aria-label={LEVEL_LABEL[lv]}
            className={`px-3.5 py-1.5 text-[12.5px] font-semibold ${i < levels.length - 1 ? "border-r border-gray-200" : ""}`}
            style={{ background: active ? LEVEL_COLOR[lv] : "rgb(var(--c-card))", color: active ? "#fff" : "rgb(var(--c-muted))" }}
          >
            {LEVEL_LABEL[lv]}
          </button>
        );
      })}
    </div>
  );
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-gray-200 px-2.5 py-1.5 bg-white">
      <label className="text-[11.5px] font-semibold text-gray-600">{label}</label>
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="text-[12.5px] text-gray-600 bg-transparent outline-none"
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </div>
  );
}

function Section({
  title,
  icon,
  right,
  children,
}: {
  title: string;
  icon?: React.ReactNode;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 mb-6">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          {icon}
          <span className="text-[13.5px] font-bold text-ink">{title}</span>
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

function formatThaiDate(iso: string): string {
  const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear() + 543}`;
}
