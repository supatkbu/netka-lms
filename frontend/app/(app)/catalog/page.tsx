"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Award, Play, Sparkles } from "lucide-react";
import { api, Course, CourseLevel, Enrollment, ProfileSummary, RecommendedCourse } from "@/lib/api";
import { EmployeePreviewBanner } from "@/components/ui/EmployeePreviewBanner";
import CourseCard, { LEVEL_COLOR, LEVEL_LABEL } from "@/components/CourseCard";
import { useEffectiveUserId } from "@/lib/useEffectiveUserId";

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
  const { userId, isPreviewing, employees, selected, setSelected } = useEffectiveUserId();
  const searchParams = useSearchParams();
  const initialQ = searchParams.get("q") ?? "";

  const [courses, setCourses] = useState<Course[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [profile, setProfile] = useState<ProfileSummary | null>(null);
  const [recommendations, setRecommendations] = useState<RecommendedCourse[]>([]);
  const [inProgressPercents, setInProgressPercents] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState(initialQ);
  const [quickFilter, setQuickFilter] = useState<QuickFilter>("ทั้งหมด");
  const [category, setCategory] = useState("ทั้งหมด");
  const [level, setLevel] = useState("ทั้งหมด");
  const [duration, setDuration] = useState<(typeof DURATION_BUCKETS)[number]>("ทั้งหมด");
  const [sortBy, setSortBy] = useState<"แนะนำ" | "ชื่อ A-Z" | "ระยะเวลา" | "ใหม่ล่าสุด">("แนะนำ");

  // "รายวิชาทั้งหมด" pagination — 20 per page, page 2+ for the rest.
  const [page, setPage] = useState(1);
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
    if (!userId) return;
    Promise.all([
      api.courses.list(),
      api.enrollments.mine(userId),
      api.profile.getSummary(userId),
      api.skillGap.recommendations(userId).catch(() => []),
    ])
      .then(([c, e, p, recs]) => {
        setCourses(c);
        setEnrollments(e);
        setProfile(p);
        setRecommendations(recs);

        // Real chapter-completion ratio for in-progress courses — enrollment
        // rows only ever get progressPercent written on pass (100) or reset
        // (0), never incrementally, so this fills in the real number instead
        // of guessing (see the `progress` calc below and the continue-
        // learning banner, both of which used to default in-progress courses
        // to a flat placeholder regardless of actual chapters done).
        const inProgress = e.filter((en) => en.status === "in-progress");
        Promise.all(
          inProgress.map(async (en) => {
            const [chapters, completed] = await Promise.all([
              api.content.listChapters(en.courseId),
              api.content.getChapterProgress(userId, en.courseId),
            ]);
            const pct = chapters.length > 0 ? Math.round((completed.length / chapters.length) * 100) : 0;
            return [en.courseId, pct] as const;
          })
        ).then((pairs) => setInProgressPercents(Object.fromEntries(pairs)));
      })
      .finally(() => setLoading(false));
  }, [userId]);

  const enrollmentByCourse = useMemo(
    () => Object.fromEntries(enrollments.map((e) => [e.courseId, e])),
    [enrollments]
  );
  const passedCourseIds = useMemo(
    () => new Set(enrollments.filter((e) => e.status === "passed").map((e) => e.courseId)),
    [enrollments]
  );
  const recommendedCourseIds = useMemo(() => new Set(recommendations.map((r) => r.courseId)), [recommendations]);
  const isLocked = (c: Course) => !!c.prerequisiteCourseId && !passedCourseIds.has(c.prerequisiteCourseId);

  const mandatoryEnrollments = enrollments.filter((e) => e.type === "assigned" && e.status !== "passed");
  const continueLearning = enrollments
    .filter((e) => e.status === "in-progress")
    .sort((a, b) => new Date(b.updatedAt ?? 0).getTime() - new Date(a.updatedAt ?? 0).getTime())[0];
  const continueLearningCourse = continueLearning ? courses.find((c) => c.courseId === continueLearning.courseId) : null;

  const categories = ["ทั้งหมด", ...Array.from(new Set(courses.map((c) => c.tag).filter(Boolean)))];
  const levelsPresent = Array.from(new Set(courses.map((c) => c.level))).sort() as CourseLevel[];

  const matchesQuickFilter = (c: Course) => {
    const e = enrollmentByCourse[c.courseId];
    if (quickFilter === "แนะนำสำหรับคุณ") return recommendedCourseIds.has(c.courseId);
    if (quickFilter === "ต้องเรียน") return e?.type === "assigned" && e.status !== "passed";
    if (quickFilter === "กำลังเรียน") return e?.status === "in-progress";
    if (quickFilter === "จบแล้ว") return e?.status === "passed";
    return true;
  };
  const matchesDuration = (c: Course) => {
    if (duration === "ต่ำกว่า 2 ชม.") return c.hours < 2;
    if (duration === "2-5 ชม.") return c.hours >= 2 && c.hours <= 5;
    if (duration === "มากกว่า 5 ชม.") return c.hours > 5;
    return true;
  };

  const filtered = courses
    .filter((c) => category === "ทั้งหมด" || c.tag === category)
    .filter((c) => level === "ทั้งหมด" || c.level === level)
    .filter(matchesDuration)
    .filter(matchesQuickFilter)
    .filter((c) => !search || c.title.toLowerCase().includes(search.toLowerCase()) || c.code.toLowerCase().includes(search.toLowerCase()));

  const sorted = [...filtered].sort((a, b) => {
    if (sortBy === "ชื่อ A-Z") return a.title.localeCompare(b.title);
    if (sortBy === "ระยะเวลา") return a.hours - b.hours;
    if (sortBy === "ใหม่ล่าสุด") return new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime();
    // แนะนำ: recommended-for-you first, then mandatory-not-done, then everything else
    const rank = (c: Course) => {
      if (recommendedCourseIds.has(c.courseId)) return 0;
      const e = enrollmentByCourse[c.courseId];
      if (e?.type === "assigned" && e.status !== "passed") return 1;
      return 2;
    };
    return rank(a) - rank(b);
  });

  if (loading) return <div className="p-8 text-sm text-muted">กำลังโหลดรายวิชา...</div>;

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
    <div className="p-8 max-w-7xl mx-auto grid grid-cols-[1fr_300px] gap-6 items-start">
      <div>
        {isPreviewing && <EmployeePreviewBanner employees={employees} selected={selected} onChange={setSelected} />}
        <h1 className="font-bold text-2xl text-ink mb-1">เลือกรายวิชา</h1>
        <p className="text-[13px] text-muted mb-5">ค้นหาและลงทะเบียนรายวิชาที่เหมาะกับคุณ</p>

        <div className="grid grid-cols-4 gap-3 mb-5">
          <StatCard label="แนะนำสำหรับคุณ" value={recommendations.length} tone="teal" />
          <StatCard label="ต้องเรียน" value={mandatoryEnrollments.length} tone="amber" />
          <StatCard label="กำลังเรียน" value={enrollments.filter((e) => e.status === "in-progress").length} tone="blue" />
          <StatCard label="จบแล้ว" value={enrollments.filter((e) => e.status === "passed").length} tone="green" />
        </div>

        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ค้นหารายวิชา หรือรหัสวิชา..."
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
          <button
            onClick={clearFilters}
            className="ml-2 px-3.5 py-1.5 rounded-lg border border-gray-300 bg-white text-gray-700 text-[13px] hover:bg-gray-50"
          >
            ✕ ล้างตัวกรอง
          </button>
        </div>

        <div className="flex gap-2 mb-6 flex-wrap">
          {QUICK_FILTERS.map((f) => (
            <button
              key={f}
              onClick={() => setQuickFilter(f)}
              className={`rounded-full px-4 py-1.5 text-[12.5px] font-semibold border ${
                quickFilter === f ? "bg-ink text-white border-ink" : "bg-white text-gray-600 border-gray-200"
              }`}
            >
              {f}
            </button>
          ))}
        </div>

        {mandatoryEnrollments.length > 0 && (
          <Section title="รายวิชาบังคับ">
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
                      <div className="text-[13px] font-semibold text-ink">{c.title}</div>
                    </div>
                    <span className="text-[11.5px] text-amber-700 font-medium">
                      {e.dueDate ? `ครบกำหนด ${formatThaiDate(e.dueDate)}` : "ไม่มีกำหนดเวลา"}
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
              className="flex items-center justify-between rounded-xl border border-gray-200 p-4 hover:shadow-sm transition-shadow"
            >
              <div>
                <div className="text-[11px] font-bold text-teal">{continueLearningCourse.code}</div>
                <div className="text-[14px] font-semibold text-ink mt-0.5">{continueLearningCourse.title}</div>
                <div className="rounded-full h-1.5 mt-2 w-48" style={{ background: "#EEF0F3" }}>
                  <div
                    className="rounded-full h-1.5"
                    style={{
                      width: `${continueLearning.progressPercent ?? inProgressPercents[continueLearning.courseId] ?? 0}%`,
                      background: "#C88A00",
                    }}
                  />
                </div>
              </div>
              <Play size={18} className="text-teal shrink-0" />
            </Link>
          </Section>
        )}

        <Section title={`รายวิชาทั้งหมด (${sorted.length})`}>
          <div className="grid grid-cols-3 gap-5">
            {sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((c) => {
              const enrollment = enrollmentByCourse[c.courseId];
              const progress = !enrollment
                ? 0
                : enrollment.progressPercent != null
                ? enrollment.progressPercent
                : enrollment.status === "passed"
                ? 100
                : enrollment.status === "in-progress"
                ? inProgressPercents[c.courseId] ?? 0
                : 0;
              const statusLabel = enrollment
                ? enrollment.status === "passed"
                  ? "จบแล้ว"
                  : enrollment.status === "in-progress"
                  ? "กำลังเรียน"
                  : enrollment.type === "assigned"
                  ? "มอบหมายให้เรียน"
                  : "เกินกำหนด"
                : "ยังไม่ได้ลงทะเบียน";
              const locked = isLocked(c);
              const recommended = recommendedCourseIds.has(c.courseId);

              return (
                <CourseCard
                  key={c.courseId}
                  course={c}
                  href={`/course/${c.courseId}`}
                  locked={locked}
                  recommended={recommended}
                  progress={progress}
                  statusLabel={statusLabel}
                  dueDate={enrollment?.dueDate ? formatThaiDate(enrollment.dueDate) : undefined}
                />
              );
            })}
            {sorted.length === 0 && <div className="col-span-3 text-[13px] text-muted py-8 text-center">ไม่พบรายวิชาที่ตรงกับตัวกรอง</div>}
          </div>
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
                    background: p === page ? "#14213D" : "transparent",
                    color: p === page ? "#fff" : "#6B7280",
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
                  <div className="rounded-full h-1.5" style={{ background: "#EEF0F3" }}>
                    <div className="rounded-full h-1.5" style={{ width: `${gap}%`, background: "#C88A00" }} />
                  </div>
                </div>
              ))}
            </div>
          </Section>
        )}

        {profile && (
          <Section title="แต้มสะสมและ Badge" icon={<Award size={14} className="text-teal" />}>
            <div className="text-[12.5px] text-muted mb-1">
              เลเวล {profile.level} · {profile.points} คะแนน
            </div>
            <div className="rounded-full h-1.5 mb-3" style={{ background: "#EEF0F3" }}>
              <div className="rounded-full h-1.5" style={{ width: `${levelPct}%`, background: "#0F766E" }} />
            </div>
            <div className="text-[12.5px] text-ink">
              ปลดล็อก Badge แล้ว {badgesEarned}/{badgesTotal}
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
    teal: "text-teal bg-tealbg",
    amber: "text-amber-700 bg-amber-50",
    blue: "text-blue-700 bg-blue-50",
    green: "text-green-700 bg-green-50",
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
        className={`px-3.5 py-1.5 text-[12.5px] font-semibold border-r border-gray-200 ${
          value === "ทั้งหมด" ? "bg-ink text-white" : "bg-white text-gray-600"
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
            className={`px-3.5 py-1.5 text-[12.5px] font-semibold ${i < levels.length - 1 ? "border-r border-gray-200" : ""}`}
            style={{ background: active ? LEVEL_COLOR[lv] : "#fff", color: active ? "#fff" : "#4B5563" }}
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
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12.5px] text-gray-600 bg-white"
    >
      {options.map((o) => (
        <option key={o} value={o}>
          {label}: {o}
        </option>
      ))}
    </select>
  );
}

function Section({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 mb-6">
      <div className="flex items-center gap-2 mb-3">
        {icon}
        <span className="text-[13.5px] font-bold text-ink">{title}</span>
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
