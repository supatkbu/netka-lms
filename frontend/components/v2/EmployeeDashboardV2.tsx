"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Play } from "lucide-react";
import { api, type ProfileSummary, type SkillGap } from "@/lib/api";
import { skillCells, type PathStep, type TodoItem, type TodoTone } from "@/lib/employee-dashboard-v2";
import { ProgressBar } from "./ProgressBar";
import { EmptyState } from "./EmptyState";

export type CourseCardStatus = "passed" | "in-progress" | "awaiting-quiz" | "not-started";
export interface CourseCardData {
  courseId: string;
  code: string;
  hours: number;
  title: string;
  progress: number;
  status: CourseCardStatus;
  mandatory: boolean;
  href: string;
}

export interface EmployeeDashboardV2Props {
  userId: string;
  greeting: string;
  dateText: string;
  displayName?: string;
  subtitle?: string;
  profile: ProfileSummary;
  continueCourse?: { courseId: string; code: string; title: string; progress: number; awaitingQuiz: boolean; href: string };
  todos: TodoItem[];
  stats: { learningHours: number; passedCount: number; totalCount: number; avgScoreText: string; badgesEarned: number; badgesTotal: number; levelPct: number };
  courseCards: CourseCardData[];
  pathTitle?: string;
  pathSteps: PathStep[];
  skills: SkillGap[];
  skillEmptyText: string;
  onSaveWeeklyGoal: (hours: number) => Promise<void>;
}

const STATUS_TEXT: Record<CourseCardStatus, string> = {
  passed: "ผ่านแล้ว",
  "in-progress": "กำลังเรียน",
  "awaiting-quiz": "รอทำแบบทดสอบ",
  "not-started": "ยังไม่เริ่ม",
};
const STATUS_TONE: Record<CourseCardStatus, string> = {
  passed: "text-v2-success",
  "in-progress": "text-v2-accent",
  "awaiting-quiz": "text-v2-warning",
  "not-started": "text-v2-sub",
};
const TODO_TONE: Record<TodoTone, string> = {
  danger: "bg-v2-danger/10 text-v2-danger",
  warning: "bg-v2-warning/10 text-v2-warning",
  accent: "bg-v2-accent/15 text-v2-accent",
  neutral: "bg-v2-muted text-v2-sub",
};

const CARD = "rounded-[20px] border border-v2-border bg-v2-surface p-6";
const H2 = "v2-head text-[20px] font-semibold";
const BTN_BRAND = "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[12px] bg-v2-brand px-5 text-[15px] font-semibold text-v2-on-brand";

interface NextLesson { index: number; total: number; title: string; remainingMinutes: number; watchPercent: number | null }

/** Real "next lesson" of the course being continued: first lesson not yet completed,
 *  its watch percentage, and the minutes left over the lessons still to do. */
function useNextLesson(userId: string, courseId: string | undefined): NextLesson | null {
  const [next, setNext] = useState<NextLesson | null>(null);
  useEffect(() => {
    setNext(null);
    if (!courseId) return;
    let cancelled = false;
    (async () => {
      try {
        const chapters = [...(await api.content.listChapters(courseId))];
        const lessonsByChapter = await Promise.all(chapters.map((ch) => api.content.listLessons(ch.chapterId)));
        const lessons = lessonsByChapter.flatMap((ls) => [...ls].sort((a, b) => a.order - b.order));
        const done = new Set(await api.content.getLessonProgress(userId, courseId));
        const index = lessons.findIndex((l) => !done.has(l.lessonId));
        if (index < 0) return;
        const watch = await api.content.getWatchProgress(lessons[index].lessonId, userId, courseId).catch(() => null);
        const remainingMinutes = lessons.filter((l) => !done.has(l.lessonId)).reduce((s, l) => s + (l.durationMinutes ?? 0), 0);
        if (!cancelled) setNext({ index: index + 1, total: lessons.length, title: lessons[index].title, remainingMinutes, watchPercent: watch ? Math.round(watch.watchPercent) : null });
      } catch {
        /* the hero still works without the lesson line */
      }
    })();
    return () => { cancelled = true; };
  }, [userId, courseId]);
  return next;
}

function formatMinutes(m: number): string {
  if (m < 60) return `${m} นาที`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} ชม. ${m % 60} นาที` : `${h} ชม.`;
}

function WeeklyGoal({ profile, onSave }: { profile: ProfileSummary; onSave: (hours: number) => Promise<void> }) {
  const goal = profile.weeklyHoursGoal > 0 ? profile.weeklyHoursGoal : 0;
  const actual = Math.max(0, profile.weeklyHoursActual || 0);
  const pct = goal > 0 ? Math.min(100, (actual / goal) * 100) : 0;
  const R = 38;
  const C = 2 * Math.PI * R;
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(goal || 3));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    const hours = Number(value);
    if (!Number.isFinite(hours) || hours <= 0 || hours > 60) { setErr("กรอกจำนวนชั่วโมงระหว่าง 1 ถึง 60"); return; }
    setSaving(true);
    setErr(null);
    try { await onSave(hours); setEditing(false); } catch { setErr("บันทึกไม่สำเร็จ ลองอีกครั้ง"); } finally { setSaving(false); }
  };
  return (
    <section className={CARD} aria-labelledby="v2-weekly">
      <h2 id="v2-weekly" className={H2}>เป้าหมายสัปดาห์นี้</h2>
      <div className="mt-4 flex items-center gap-5">
        <div className="relative h-[92px] w-[92px] shrink-0" role="img" aria-label={goal > 0 ? `เรียนแล้ว ${actual.toFixed(1)} จาก ${goal} ชั่วโมง` : "ยังไม่ได้ตั้งเป้าหมาย"}>
          <svg width={92} height={92} viewBox="0 0 92 92">
            <circle cx={46} cy={46} r={R} fill="none" strokeWidth={9} className="stroke-v2-muted" />
            {goal > 0 && (
              <circle cx={46} cy={46} r={R} fill="none" strokeWidth={9} strokeLinecap="round" className="stroke-v2-accent"
                strokeDasharray={C} strokeDashoffset={C * (1 - pct / 100)} style={{ transform: "rotate(-90deg)", transformOrigin: "50% 50%" }} />
            )}
          </svg>
          <div className="absolute inset-0 flex items-center justify-center text-[15px] font-semibold">{goal > 0 ? `${Math.round(pct)}%` : "—"}</div>
        </div>
        <div className="min-w-0">
          <div className="text-[15px] font-medium">{goal > 0 ? `${actual.toFixed(1)} จาก ${goal} ชม.` : "ยังไม่ได้ตั้งเป้าหมาย"}</div>
          <div className="text-[13px] text-v2-sub">เวลาเรียนจริงในสัปดาห์นี้</div>
          {!editing && (
            <button type="button" onClick={() => setEditing(true)} className="mt-1 min-h-[40px] text-[13px] font-medium text-v2-accent underline">
              {goal > 0 ? "ปรับเป้าหมาย" : "ตั้งเป้าหมาย"}
            </button>
          )}
        </div>
      </div>
      {editing && (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="text-[13px] text-v2-sub">
            เป้าหมาย (ชั่วโมง/สัปดาห์)
            <input type="number" min={1} max={60} step={0.5} value={value} onChange={(e) => setValue(e.target.value)}
              className="mt-1 block h-11 w-32 rounded-[10px] border border-v2-border bg-v2-surface px-3 text-[15px] text-v2-text" />
          </label>
          <button type="button" onClick={save} disabled={saving} className="min-h-[44px] rounded-[10px] bg-v2-ink px-4 text-[14px] font-semibold text-v2-on-ink disabled:opacity-60">{saving ? "กำลังบันทึก..." : "บันทึก"}</button>
          <button type="button" onClick={() => setEditing(false)} className="min-h-[44px] rounded-[10px] bg-v2-muted px-4 text-[14px]">ยกเลิก</button>
          {err && <div role="alert" className="w-full text-[13px] text-v2-danger">{err}</div>}
        </div>
      )}
    </section>
  );
}

export function EmployeeDashboardV2(p: EmployeeDashboardV2Props) {
  const next = useNextLesson(p.userId, p.continueCourse?.awaitingQuiz ? undefined : p.continueCourse?.courseId);
  const [tab, setTab] = useState<"learning" | "passed" | "mandatory">("learning");
  const learning = p.courseCards.filter((c) => c.status !== "passed");
  const passed = p.courseCards.filter((c) => c.status === "passed");
  const mandatory = p.courseCards.filter((c) => c.mandatory);
  const tabs = [
    { key: "learning" as const, label: "กำลังเรียน", list: learning },
    { key: "passed" as const, label: "จบแล้ว", list: passed },
    { key: "mandatory" as const, label: "บังคับ", list: mandatory },
  ];
  const shown = tabs.find((t) => t.key === tab)!.list;
  const cc = p.continueCourse;
  const handleTodo = async (t: TodoItem) => {
    if (t.action === "set-weekly-goal") document.getElementById("v2-weekly")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="mx-auto flex max-w-[1360px] flex-col gap-6 px-4 py-6 md:px-6">
      <header>
        <div className="text-[13px] text-v2-sub">{p.dateText}</div>
        <h1 className="v2-head text-[28px] font-semibold leading-tight">{p.greeting}{p.displayName ? ` คุณ${/^[A-Za-z]/.test(p.displayName) ? " " : ""}${p.displayName}` : ""}</h1>
        {p.subtitle && <div className="text-[15px] text-v2-sub">{p.subtitle}</div>}
      </header>

      <section className="rounded-[20px] bg-v2-ink p-6 text-v2-on-ink" aria-labelledby="v2-continue">
        {cc ? (
          <div className="flex flex-wrap items-center justify-between gap-6">
            <div className="min-w-0 flex-1" style={{ minWidth: 260 }}>
              <div className="text-[12px] opacity-75">{cc.code}</div>
              <h2 id="v2-continue" className="v2-head text-[28px] font-semibold leading-tight">{cc.title}</h2>
              <div className="mt-1 text-[15px] opacity-85">
                {cc.awaitingQuiz
                  ? "เรียนจบเนื้อหาครบแล้ว เหลือทำแบบทดสอบ"
                  : next
                    ? `บทที่ ${next.index} จาก ${next.total}: ${next.title} · เหลือประมาณ ${formatMinutes(next.remainingMinutes)}`
                    : "เรียนต่อจากจุดที่ค้างไว้"}
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2" style={{ maxWidth: 560 }}>
                <div>
                  <div className="mb-1 flex justify-between text-[13px]"><span>ความคืบหน้ารายวิชา</span><span>{Math.round(cc.progress)}%</span></div>
                  <ProgressBar value={cc.progress} tone="bg-v2-accent" label={`ความคืบหน้ารายวิชา ${Math.round(cc.progress)}%`} />
                </div>
                {next && next.watchPercent != null && (
                  <div>
                    <div className="mb-1 flex justify-between text-[13px]"><span>บทนี้ดูไปแล้ว</span><span>{next.watchPercent}%</span></div>
                    <ProgressBar value={next.watchPercent} tone="bg-v2-on-ink" label={`บทนี้ดูไปแล้ว ${next.watchPercent}%`} />
                  </div>
                )}
              </div>
              <div className="mt-5 flex flex-wrap gap-3">
                <Link href={cc.href} className={BTN_BRAND}><Play size={16} aria-hidden="true" /> {cc.awaitingQuiz ? "ไปทำแบบทดสอบ" : "เรียนต่อ"}</Link>
                <Link href={`/course/${cc.courseId}`} className="inline-flex min-h-[44px] items-center rounded-[12px] border border-v2-on-ink/40 px-5 text-[15px] font-medium">ดูสารบัญ</Link>
              </div>
            </div>
          </div>
        ) : (
          <div>
            <h2 id="v2-continue" className="v2-head text-[20px] font-semibold">ยังไม่มีรายวิชาที่กำลังเรียน</h2>
            <p className="mt-1 text-[15px] opacity-85">เลือกรายวิชาใหม่จากคลังรายวิชา</p>
            <Link href="/catalog" className={`${BTN_BRAND} mt-4`}>ไปที่คลังรายวิชา</Link>
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <section className={CARD} aria-labelledby="v2-todo">
          <h2 id="v2-todo" className={H2}>สิ่งที่ต้องทำ</h2>
          {p.todos.length === 0 ? (
            <div className="mt-3"><EmptyState>ไม่มีสิ่งที่ต้องทำตอนนี้ เยี่ยมมาก</EmptyState></div>
          ) : (
            <ul className="mt-3 flex flex-col divide-y divide-v2-border">
              {p.todos.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-3 py-3">
                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${TODO_TONE[t.tone]}`}>{t.label}</span>
                  <div className="min-w-0 flex-1" style={{ minWidth: 180 }}>
                    <div className="truncate text-[15px] font-medium">{t.title}</div>
                    <div className="text-[13px] text-v2-sub">{t.detail}</div>
                  </div>
                  {t.actionLabel && (t.href ? (
                    <Link href={t.href} className="inline-flex min-h-[40px] items-center rounded-[10px] bg-v2-muted px-4 text-[14px] font-medium hover:bg-v2-border">{t.actionLabel}</Link>
                  ) : (
                    <button type="button" onClick={() => handleTodo(t)} className="min-h-[40px] rounded-[10px] bg-v2-muted px-4 text-[14px] font-medium hover:bg-v2-border">{t.actionLabel}</button>
                  ))}
                </li>
              ))}
            </ul>
          )}
        </section>
        <WeeklyGoal profile={p.profile} onSave={p.onSaveWeeklyGoal} />
      </div>

      <section className={CARD} aria-labelledby="v2-stats">
        <h2 id="v2-stats" className={H2}>สถิติของฉัน</h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["เวลาเรียนรวม", `${p.stats.learningHours} ชม.`],
            ["รายวิชาที่จบ", `${p.stats.passedCount}/${p.stats.totalCount}`],
            ["คะแนนสอบเฉลี่ย", p.stats.avgScoreText],
            ["เหรียญ", `${p.stats.badgesEarned}/${p.stats.badgesTotal}`],
          ].map(([k, v]) => (
            <div key={k} className="rounded-[14px] bg-v2-muted px-4 py-3">
              <dt className="text-[13px] text-v2-sub">{k}</dt>
              <dd className="v2-head text-[28px] font-semibold leading-tight">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-4">
          <div className="mb-1 flex justify-between text-[13px] text-v2-sub">
            <span>Level {p.profile.level}</span>
            <span>{p.profile.points.toLocaleString()} / {p.profile.nextLevelThreshold.toLocaleString()} XP</span>
          </div>
          <ProgressBar value={p.stats.levelPct} tone="bg-v2-accent" label={`ความคืบหน้าสู่ Level ถัดไป ${Math.round(p.stats.levelPct)}%`} />
        </div>
      </section>

      <section className={CARD} aria-labelledby="v2-courses">
        <h2 id="v2-courses" className={H2}>รายวิชาของฉัน</h2>
        <div role="tablist" aria-label="กรองรายวิชา" className="mt-3 flex flex-wrap gap-2">
          {tabs.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
              className={`min-h-[40px] rounded-[10px] px-4 text-[14px] font-medium ${tab === t.key ? "bg-v2-ink text-v2-on-ink" : "bg-v2-muted text-v2-text"}`}>
              {t.label} ({t.list.length})
            </button>
          ))}
        </div>
        {shown.length === 0 ? (
          <div className="mt-4"><EmptyState>ยังไม่มีรายวิชาในหมวดนี้</EmptyState></div>
        ) : (
          <div role="tabpanel" className="mt-4 grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
            {shown.map((c) => (
              <Link key={c.courseId} href={c.href} className="flex flex-col gap-2 rounded-[16px] border border-v2-border bg-v2-surface p-4 hover:border-v2-sub">
                <div className="flex items-center justify-between text-[12px] text-v2-sub"><span>{c.code}</span><span>{c.hours} ชม.</span></div>
                <div className="line-clamp-2 min-h-[44px] text-[15px] font-medium">{c.title}</div>
                <ProgressBar value={c.progress} tone={c.status === "passed" ? "bg-v2-success" : "bg-v2-accent"} label={`${c.title} ${Math.round(c.progress)}%`} />
                <div className="flex items-center justify-between text-[13px]">
                  <span className={`font-medium ${STATUS_TONE[c.status]}`}>{STATUS_TEXT[c.status]}</span>
                  <span className="text-v2-sub">{Math.round(c.progress)}%</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className={CARD} aria-labelledby="v2-path">
          <h2 id="v2-path" className={H2}>เส้นทางการเรียน{p.pathTitle ? ` · ${p.pathTitle}` : ""}</h2>
          {p.pathSteps.length === 0 ? (
            <div className="mt-3"><EmptyState>ยังไม่มีเส้นทางการเรียน ลงทะเบียนรายวิชาเพื่อเริ่มต้น</EmptyState></div>
          ) : (
            <ol className="mt-4 flex flex-col">
              {p.pathSteps.map((s, i) => {
                const dot = s.state === "passed" ? "bg-v2-success text-v2-on-brand" : s.state === "unlocked" ? "bg-v2-accent text-v2-on-brand" : "bg-v2-muted text-v2-sub";
                const label = s.state === "passed" ? "ผ่านแล้ว" : s.state === "unlocked" ? "ปลดล็อกแล้ว" : "ยังล็อก";
                return (
                  <li key={s.courseId} className="flex gap-3">
                    <div className="flex flex-col items-center">
                      <span aria-hidden="true" className={`flex h-7 w-7 items-center justify-center rounded-full text-[12px] font-semibold ${dot}`}>{s.state === "passed" ? "✓" : i + 1}</span>
                      {i < p.pathSteps.length - 1 && <span aria-hidden="true" className="w-px flex-1 bg-v2-border" />}
                    </div>
                    <div className="min-w-0 pb-4">
                      <Link href={`/course/${s.courseId}`} className="text-[15px] font-medium hover:underline">{s.code} · {s.title}</Link>
                      <div className="text-[13px] text-v2-sub">{label}{s.reason ? ` — ${s.reason}` : ""}</div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <section className={CARD} aria-labelledby="v2-skills">
          <h2 id="v2-skills" className={H2}>ทักษะเทียบเป้าหมาย</h2>
          {p.skills.length === 0 ? (
            <div className="mt-3"><EmptyState>{p.skillEmptyText}</EmptyState></div>
          ) : (
            <ul className="mt-4 flex flex-col gap-3">
              {p.skills.map((s) => {
                const r = skillCells(s.proficiencyScore, s.targetLevel);
                return (
                  <li key={s.competencyId} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0 flex-1 text-[14px]" style={{ minWidth: 140 }}>{s.competencyName}</span>
                    <div className="flex items-center gap-1" role="img" aria-label={`ระดับปัจจุบัน L${r.level}${r.target != null ? ` เป้าหมาย L${r.target}` : ""}`}>
                      {r.cells.map((c) => (
                        <span key={c.n} aria-hidden="true"
                          className={`h-5 w-7 rounded-[5px] ${c.filled ? "bg-v2-accent" : "bg-v2-muted"} ${c.isTarget ? "ring-2 ring-v2-ink" : ""}`} />
                      ))}
                    </div>
                    <span className="w-24 text-right text-[12px] text-v2-sub">L{r.level}{r.target != null ? ` / เป้า L${r.target}` : ""}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

