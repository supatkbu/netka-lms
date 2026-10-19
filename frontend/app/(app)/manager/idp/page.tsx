"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Plus, RefreshCw, Rocket, Trash2 } from "lucide-react";
import {
  api, CareerGoal, Course, DevelopmentPlanGoalType, DevelopmentPlanItemView, ReadinessSummary, TeamDashboardSummary,
} from "@/lib/api";
import { Pill } from "@/components/ui/Pill";
import { ManagerPreviewBanner } from "@/components/ui/ManagerPreviewBanner";
import { CourseMultiPicker } from "@/components/ui/CourseMultiPicker";
import { ReadinessCard } from "@/components/manager/ReadinessCard";
import { CreateGoalWizard, CreateGoalWizardResult } from "@/components/manager/CreateGoalWizard";
import { useEffectiveManagerId } from "@/lib/useEffectiveManagerId";
import { safeDisplayName } from "@/lib/displayName";

type TeamPlanItem = DevelopmentPlanItemView & { userId: string; userDisplayName?: string };
type ProgressRow = TeamDashboardSummary["individualProgress"][number];

const STATUS_META: Record<string, { label: string; tone: "teal" | "amber" | "neutral" }> = {
  completed: { label: "สำเร็จ", tone: "teal" },
  in_progress: { label: "กำลังดำเนินการ", tone: "amber" },
  not_started: { label: "ยังไม่เริ่ม", tone: "neutral" },
};

const GOAL_TYPE_LABEL: Record<DevelopmentPlanGoalType, string> = {
  COURSE_COMPLETION: "เรียนให้จบวิชา",
  CERTIFICATION_PREP: "เตรียมสอบใบรับรอง",
  SKILL_DEVELOPMENT: "พัฒนาทักษะ",
  CUSTOM: "กำหนดเอง",
};

// Real IDP items (backend/src/profile — DevelopmentPlanItem), same entity
// the employee-facing /path page already reads/writes — this is the
// manager-facing bulk view across the whole team, not a separate feature.
export default function ManagerIdpPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const { managerId, isPreviewing, managers, selected, setSelected } = useEffectiveManagerId();

  const [items, setItems] = useState<TeamPlanItem[]>([]);
  const [members, setMembers] = useState<TeamDashboardSummary["members"]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);

  const [wizardOpen, setWizardOpen] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  // Table filters — kept in the query string (not useSearchParams, which
  // would force this page out of static prerendering unless wrapped in
  // <Suspense> — same workaround already used for ?tab on /dashboard and ?q
  // on /admin/courses) so a filtered view survives reload/copy-paste-share.
  const [statusFilter, setStatusFilter] = useState("");
  const [mentorFilter, setMentorFilter] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setStatusFilter(params.get("status") ?? "");
    setMentorFilter(params.get("mentor") ?? "");
  }, []);
  const updateFilters = (next: { status?: string; mentor?: string }) => {
    const nextStatus = next.status ?? statusFilter;
    const nextMentor = next.mentor ?? mentorFilter;
    const params = new URLSearchParams(window.location.search);
    if (nextStatus) params.set("status", nextStatus);
    else params.delete("status");
    if (nextMentor) params.set("mentor", nextMentor);
    else params.delete("mentor");
    router.replace(`/manager/idp${params.toString() ? `?${params.toString()}` : ""}`, { scroll: false });
    setStatusFilter(nextStatus);
    setMentorFilter(nextMentor);
  };

  // Career Growth — real, in-app-authored "next role" per team member (see
  // backend ProfileService.setCareerGoal). Separate small panel below the
  // IDP table since it's a distinct real object (one career goal per
  // person vs. many development-plan goals).
  const [careerTargetId, setCareerTargetId] = useState("");
  const [careerPosition, setCareerPosition] = useState("");
  const [careerCourseIds, setCareerCourseIds] = useState<string[]>([]);
  const [careerSaving, setCareerSaving] = useState(false);
  const [careerResult, setCareerResult] = useState<string | null>(null);

  // One ReadinessCard per team member who already has a career goal — a
  // persistent overview replaces the old single-employee-at-a-time preview
  // panel, since a manager setting goals for several reports previously had
  // to re-pick each one from the dropdown just to check on it again.
  const [readinessCards, setReadinessCards] = useState<
    { userId: string; userDisplayName?: string; goal: CareerGoal; readiness: ReadinessSummary }[]
  >([]);

  // Per-employee set of courseIds they already have SOME enrollment for
  // (passed or in-progress) — used to keep both course pickers below from
  // offering a course a manager could otherwise re-assign/re-link to
  // someone who's already taking or has already passed it.
  const [enrolledCourseIdsByUser, setEnrolledCourseIdsByUser] = useState<Record<string, Set<string>>>({});
  // Raw per-course status per member — used to build ReadinessCard's real
  // "ผ่านแล้ว / ยังไม่ผ่าน" course lists (not just a %).
  const [progressRows, setProgressRows] = useState<ProgressRow[]>([]);

  const load = () => {
    if (!managerId) return;
    setLoading(true);
    Promise.all([api.profile.listDevelopmentPlanForTeam(managerId), api.team.getDashboard(managerId, "all"), api.courses.list()])
      .then(([plans, dash, c]) => {
        setItems(plans);
        setMembers(dash.members);
        setCourses(c);
        setProgressRows(dash.individualProgress);
        const byUser: Record<string, Set<string>> = {};
        for (const row of dash.individualProgress) {
          if (!byUser[row.userId]) byUser[row.userId] = new Set();
          byUser[row.userId].add(row.courseId);
        }
        setEnrolledCourseIdsByUser(byUser);
        loadReadinessCards(dash.members);
      })
      .finally(() => setLoading(false));
  };
  useEffect(load, [managerId]);

  const loadReadinessCards = (memberList: TeamDashboardSummary["members"]) => {
    if (memberList.length === 0) {
      setReadinessCards([]);
      return;
    }
    Promise.all(
      memberList.map((m) =>
        api.profile.getCareerGoal(m.userId).then((goal) =>
          goal
            ? api.profile.getReadiness(m.userId).then((readiness) => ({ userId: m.userId, userDisplayName: m.userDisplayName, goal, readiness }))
            : null
        )
      )
    ).then((rows) => setReadinessCards(rows.filter((r): r is NonNullable<typeof r> => !!r)));
  };

  const availableCoursesFor = (userId: string): Course[] => {
    const taken = enrolledCourseIdsByUser[userId];
    if (!taken) return courses;
    return courses.filter((c) => !taken.has(c.courseId));
  };

  // CourseMultiPicker's list can't be just availableCoursesFor() — a career
  // goal's requiredCourseIds are almost always courses the employee is
  // already enrolled in or has passed (that's the whole point of tracking
  // readiness against them), and those get excluded by availableCoursesFor
  // (which exists to stop a *new* assignment from re-linking an
  // already-taken course). Without this, editing an existing goal silently
  // dropped its already-required courses from the picker entirely — they
  // weren't in the list to render as checked or as a chip, even though
  // careerCourseIds still had the right ids. Union back in whatever's
  // already selected so it stays visible/removable.
  const careerPickerCourses = useMemo(() => {
    const base = careerTargetId ? availableCoursesFor(careerTargetId) : courses;
    const missing = careerCourseIds
      .filter((id) => !base.some((c) => c.courseId === id))
      .map((id) => courses.find((c) => c.courseId === id))
      .filter((c): c is Course => !!c);
    return [...base, ...missing];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [careerTargetId, careerCourseIds, courses, enrolledCourseIdsByUser]);

  useEffect(() => {
    if (!careerTargetId) return;
    const existing = readinessCards.find((r) => r.userId === careerTargetId);
    setCareerPosition(existing?.goal.targetPosition ?? "");
    setCareerCourseIds(existing?.goal.requiredCourseIds ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [careerTargetId]);

  const submitCareerGoal = async () => {
    if (!managerId || !careerTargetId || !careerPosition.trim() || careerCourseIds.length === 0) return;
    setCareerSaving(true);
    setCareerResult(null);
    try {
      const target = members.find((m) => m.userId === careerTargetId);
      await api.profile.setCareerGoal({
        userId: careerTargetId,
        targetPosition: careerPosition.trim(),
        requiredCourseIds: careerCourseIds,
        setByManagerId: managerId,
        setByManagerDisplayName: session?.user?.name ?? undefined,
      });
      setCareerResult(`ตั้งเป้าหมายตำแหน่งถัดไปให้ ${safeDisplayName(target?.userDisplayName)} แล้ว`);
      loadReadinessCards(members);
    } catch (err: any) {
      setCareerResult(`ไม่สำเร็จ: ${err.message}`);
    } finally {
      setCareerSaving(false);
    }
  };

  const approveCareerGoal = async (userId: string) => {
    setCareerSaving(true);
    try {
      await api.profile.approveCareerGoal(userId);
      loadReadinessCards(members);
    } finally {
      setCareerSaving(false);
    }
  };

  const createGoal = async (data: CreateGoalWizardResult) => {
    await api.profile.createDevelopmentPlanItem({
      userId: data.userId,
      title: data.title,
      goalType: data.goalType,
      relatedCourseId: data.relatedCourseId,
      deadline: data.deadline,
      mentorId: data.mentorId,
      mentorDisplayName: data.mentorDisplayName,
      createdBy: managerId,
    });
    load();
  };

  // "ลบพนักงานคนนั้นออกจากแผนพัฒนา" — removes this one plan item entirely.
  const removeItem = async (item: TeamPlanItem) => {
    if (!window.confirm(`ลบเป้าหมาย "${item.title}" ของ ${safeDisplayName(item.userDisplayName)} ออกจากแผนพัฒนา?`)) return;
    setBusyItemId(item.itemId);
    try {
      await api.profile.deleteDevelopmentPlanItem(item.itemId);
      load();
    } finally {
      setBusyItemId(null);
    }
  };

  // "reset การตั้งค่าใหม่" — keeps the item (title/course/deadline) but puts
  // its status back to not_started, so its real progress-tracking restarts
  // without losing the goal itself.
  const resetItem = async (item: TeamPlanItem) => {
    if (!window.confirm(`รีเซ็ตสถานะเป้าหมาย "${item.title}" ของ ${safeDisplayName(item.userDisplayName)} กลับเป็น "ยังไม่เริ่ม"?`)) return;
    setBusyItemId(item.itemId);
    try {
      await api.profile.updateDevelopmentPlanItem(item.itemId, { status: "not_started" });
      load();
    } finally {
      setBusyItemId(null);
    }
  };

  const mentorOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const it of items) {
      if (it.mentorId) map.set(it.mentorId, it.mentorDisplayName ?? it.mentorId);
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [items]);

  const filteredItems = useMemo(
    () =>
      items.filter((it) => {
        if (statusFilter && it.status !== statusFilter) return false;
        if (mentorFilter && it.mentorId !== mentorFilter) return false;
        return true;
      }),
    [items, statusFilter, mentorFilter]
  );

  // Group by employee, preserving first-appearance order — sub-headers
  // below make each group's owner unambiguous without repeating the name
  // on every row.
  const groups = useMemo(() => {
    const order: string[] = [];
    const map = new Map<string, TeamPlanItem[]>();
    for (const it of filteredItems) {
      if (!map.has(it.userId)) {
        map.set(it.userId, []);
        order.push(it.userId);
      }
      map.get(it.userId)!.push(it);
    }
    return order.map((userId) => [userId, map.get(userId)!] as const);
  }, [filteredItems]);

  const courseTitleById = useMemo(() => Object.fromEntries(courses.map((c) => [c.courseId, c.title])), [courses]);

  if (!managerId || loading) return <div className="p-8 text-sm text-muted">กำลังโหลด...</div>;

  return (
    <div className="p-8 max-w-6xl mx-auto">
      {isPreviewing && <ManagerPreviewBanner managers={managers} selected={selected} onChange={setSelected} />}
      <div className="flex items-center justify-between mb-1 flex-wrap gap-3">
        <div>
          <h1 className="font-bold text-2xl text-ink">แผนพัฒนา</h1>
          <p className="text-[13px] text-muted">แผนพัฒนารายบุคคลของสมาชิกในทีมทุกคน</p>
        </div>
        <button
          onClick={() => setWizardOpen(true)}
          className="flex items-center gap-2 rounded-lg px-4 py-2 bg-primary text-primary-fg text-[12.5px] font-semibold"
        >
          <Plus size={14} /> สร้างเป้าหมายใหม่
        </button>
      </div>

      <div className="flex flex-wrap items-end gap-3 mt-4">
        <div>
          <label className="text-[11px] font-semibold text-ink block mb-1">สถานะ</label>
          <select
            value={statusFilter}
            onChange={(e) => updateFilters({ status: e.target.value })}
            className="rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
          >
            <option value="">ทั้งหมด</option>
            <option value="not_started">ยังไม่เริ่ม</option>
            <option value="in_progress">กำลังดำเนินการ</option>
            <option value="completed">สำเร็จ</option>
          </select>
        </div>
        <div>
          <label className="text-[11px] font-semibold text-ink block mb-1">Mentor</label>
          <select
            value={mentorFilter}
            onChange={(e) => updateFilters({ mentor: e.target.value })}
            className="rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
          >
            <option value="">ทั้งหมด</option>
            {mentorOptions.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </div>
        {(statusFilter || mentorFilter) && (
          <button onClick={() => updateFilters({ status: "", mentor: "" })} className="text-[12px] text-teal font-semibold underline mb-2">
            ล้างตัวกรอง
          </button>
        )}
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white overflow-hidden mt-4">
        <div className="overflow-x-auto">
          <table className="w-full text-[12.5px]" style={{ minWidth: 720 }}>
            <thead>
              <tr className="text-left text-muted border-b border-gray-100 sticky top-0 bg-white z-20">
                <th className="px-5 py-2">เป้าหมาย</th>
                <th className="py-2">ประเภท</th>
                <th className="py-2">รายวิชาที่เกี่ยวข้อง</th>
                <th className="py-2">Mentor</th>
                <th className="py-2">กำหนดเวลา</th>
                <th className="py-2">ความคืบหน้า</th>
                <th className="py-2">สถานะ</th>
                <th className="py-2 pr-5">การดำเนินการ</th>
              </tr>
            </thead>
            <tbody>
              {groups.map(([userId, rows]) => (
                <Fragment key={userId}>
                  <tr className="sticky bg-surface z-10" style={{ top: 33 }}>
                    <td colSpan={8} className="px-5 py-1.5 font-bold text-ink text-[12px]">
                      {safeDisplayName(rows[0].userDisplayName)}
                    </td>
                  </tr>
                  {rows.map((item) => (
                    <tr key={item.itemId} className="border-b border-line last:border-0">
                      <td className="px-5 py-3 font-semibold text-ink">{item.title}</td>
                      <td className="py-3 text-muted">{item.goalType ? GOAL_TYPE_LABEL[item.goalType] : "-"}</td>
                      <td className="py-3 text-muted">{item.relatedCourseTitle ?? "-"}</td>
                      <td className="py-3 text-muted">{item.mentorDisplayName ?? "-"}</td>
                      <td className="py-3 text-muted">{item.deadline ? new Date(item.deadline).toLocaleDateString("th-TH") : "-"}</td>
                      <td className="py-3">
                        <div className="relative rounded-full h-4 overflow-hidden" style={{ width: 96, background: "rgb(var(--c-line))" }}>
                          <div className="h-full rounded-full bg-ink" style={{ width: `${item.progressPercent}%` }} />
                          <span
                            className="absolute inset-0 flex items-center justify-center text-[9.5px] font-bold"
                            style={{ color: item.progressPercent >= 50 ? "#fff" : "rgb(var(--c-ink))" }}
                          >
                            {item.progressPercent}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3">
                        <Pill tone={STATUS_META[item.status].tone}>{STATUS_META[item.status].label}</Pill>
                      </td>
                      <td className="py-3 pr-5">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => resetItem(item)}
                            disabled={busyItemId === item.itemId}
                            title="รีเซ็ตสถานะกลับเป็นยังไม่เริ่ม"
                            aria-label="รีเซ็ตสถานะกลับเป็นยังไม่เริ่ม"
                            className="text-muted hover:text-ink disabled:opacity-50"
                          >
                            <RefreshCw size={14} />
                          </button>
                          <button
                            onClick={() => removeItem(item)}
                            disabled={busyItemId === item.itemId}
                            title="ลบออกจากแผนพัฒนา"
                            aria-label="ลบออกจากแผนพัฒนา"
                            className="text-red disabled:opacity-50"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </Fragment>
              ))}
              {groups.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-muted">
                    {items.length === 0 ? "ยังไม่มีเป้าหมายพัฒนาในทีม" : "ไม่พบเป้าหมายที่ตรงกับตัวกรอง"}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white p-5 mt-6">
        <div className="flex items-center gap-2 mb-1">
          <Rocket size={16} className="text-teal" />
          <span className="text-[13.5px] font-bold text-ink">การเติบโตในสายอาชีพ — เป้าหมายตำแหน่งถัดไป</span>
        </div>
        <p className="text-[12px] text-muted mb-4">
          ตั้งตำแหน่งถัดไปจริงและรายวิชาที่ต้องผ่านให้พนักงานแต่ละคน ความพร้อม % คำนวณจากรายวิชาที่ผ่านจริงเทียบกับที่กำหนด
        </p>

        <div className="flex flex-col sm:flex-row gap-3 sm:items-end mb-2">
          <div>
            <label className="text-[11px] font-semibold text-ink block mb-1">พนักงาน</label>
            <select
              value={careerTargetId}
              onChange={(e) => setCareerTargetId(e.target.value)}
              className="rounded-lg border border-gray-200 px-3 py-2 text-[12.5px] w-full sm:w-auto"
              style={{ minWidth: 200 }}
            >
              <option value="">เลือกพนักงาน...</option>
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>{safeDisplayName(m.userDisplayName)}</option>
              ))}
            </select>
          </div>
          <div className="flex-1" style={{ minWidth: 200 }}>
            <label className="text-[11px] font-semibold text-ink block mb-1">ตำแหน่งถัดไป</label>
            <input
              value={careerPosition}
              onChange={(e) => setCareerPosition(e.target.value)}
              placeholder="เช่น Engineering Team Lead"
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[12.5px]"
            />
          </div>
        </div>
        <div className="mb-4" style={{ maxWidth: 420 }}>
          <label className="text-[11px] font-semibold text-ink block mb-1">รายวิชาที่ต้องผ่าน</label>
          <CourseMultiPicker
            courses={careerPickerCourses.map((c) => ({ courseId: c.courseId, code: c.code, title: c.title }))}
            value={careerCourseIds}
            onChange={setCareerCourseIds}
          />
        </div>
        <button
          onClick={submitCareerGoal}
          disabled={careerSaving || !careerTargetId || !careerPosition.trim() || careerCourseIds.length === 0}
          className="rounded-lg px-4 py-2 bg-teal text-white text-[12.5px] font-bold disabled:opacity-50"
        >
          {careerSaving ? "กำลังบันทึก..." : readinessCards.some((r) => r.userId === careerTargetId) ? "อัปเดตเป้าหมาย" : "ตั้งเป้าหมาย"}
        </button>
        {careerResult && <p className="text-[12px] text-muted mt-2">{careerResult}</p>}

        {readinessCards.length > 0 && (
          <div className="grid sm:grid-cols-2 gap-4 mt-5">
            {readinessCards.map((r) => {
              const passed: { courseId: string; title: string }[] = [];
              const pending: { courseId: string; title: string }[] = [];
              for (const courseId of r.goal.requiredCourseIds) {
                const title = courseTitleById[courseId] ?? courseId;
                const progress = progressRows.find((p) => p.userId === r.userId && p.courseId === courseId);
                (progress?.status === "passed" ? passed : pending).push({ courseId, title });
              }
              return (
                <ReadinessCard
                  key={r.userId}
                  userDisplayName={safeDisplayName(r.userDisplayName)}
                  targetPosition={r.goal.targetPosition}
                  readinessPercent={r.readiness.careerGoal?.readinessPercent ?? 0}
                  passedCourses={passed}
                  pendingCourses={pending}
                  managerApproved={r.goal.managerApproved}
                  onApprove={() => approveCareerGoal(r.userId)}
                  approving={careerSaving}
                />
              );
            })}
          </div>
        )}
      </div>

      <CreateGoalWizard
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        members={members}
        coursesFor={availableCoursesFor}
        managerId={managerId}
        managerDisplayName={session?.user?.name ?? undefined}
        onSubmit={createGoal}
      />
    </div>
  );
}
