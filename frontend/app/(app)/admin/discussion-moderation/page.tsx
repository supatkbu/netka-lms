"use client";

import { SectionTabs, COMMUNITY_TABS } from "@/components/v2/SectionTabs";
import { FormEvent, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { Ban, FolderPlus, Flag, ScrollText, Sliders } from "lucide-react";
import {
  api,
  DiscussionCategorySummary,
  DiscussionModerationLog,
  DiscussionReport,
  DiscussionReportReason,
  DiscussionUserSuspension,
} from "@/lib/api";
import { Pill } from "@/components/ui/Pill";

const REPORT_REASON_LABEL: Record<DiscussionReportReason, string> = {
  off_topic: "นอกประเด็น",
  personal_data_leak: "รั่วไหลข้อมูลส่วนบุคคล",
  secret_leak: "รั่วไหลข้อมูลลับ",
  harassment: "การคุกคาม",
  spam: "สแปม",
  duplicate: "ซ้ำกับกระทู้อื่น",
  other: "อื่นๆ",
};

const TARGET_TYPE_LABEL: Record<string, string> = {
  topic: "กระทู้",
  reply: "คำตอบ",
  user: "ผู้ใช้",
};

const ACTION_LABEL: Record<string, string> = {
  hide: "ซ่อนเนื้อหา",
  restore: "คืนสถานะ",
  edit: "แก้ไข",
  suspend_user: "ระงับสิทธิ์",
  reopen: "เปิดกระทู้อีกครั้ง",
  close: "ปิดกระทู้",
  delete_attachment: "ลบไฟล์แนบ",
  redact: "ปกปิดข้อมูล",
};

export default function AdminDiscussionModerationPage() {
  const { data: session } = useSession();

  const [categories, setCategories] = useState<DiscussionCategorySummary[]>([]);
  const [reports, setReports] = useState<DiscussionReport[]>([]);
  const [reportStatusFilter, setReportStatusFilter] = useState<"open" | "actioned" | "dismissed" | "">("open");
  const [logs, setLogs] = useState<DiscussionModerationLog[]>([]);
  const [suspensions, setSuspensions] = useState<DiscussionUserSuspension[]>([]);
  const [employees, setEmployees] = useState<{ userId: string; userDisplayName?: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    setLoadError(null);
    Promise.all([
      api.discussion.categories.list(),
      api.discussion.moderation.listReports(reportStatusFilter || undefined),
      api.discussion.moderation.moderationLogs(),
      api.discussion.moderation.suspensions(),
      api.team.listEmployees(),
    ])
      .then(([cats, reps, moderationLogs, susp, emps]) => {
        setCategories(cats);
        setReports(reps);
        setLogs(moderationLogs);
        setSuspensions(susp);
        setEmployees(emps);
      })
      .catch((err) => setLoadError(err.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, [reportStatusFilter]);

  const [catKey, setCatKey] = useState("");
  const [catName, setCatName] = useState("");
  const [catDescription, setCatDescription] = useState("");
  const [catSaving, setCatSaving] = useState(false);
  const [catError, setCatError] = useState<string | null>(null);
  const [deletingCategoryId, setDeletingCategoryId] = useState<string | null>(null);
  const deleteCategory = async (categoryId: string) => {
    setDeletingCategoryId(categoryId);
    setCatError(null);
    try {
      await api.discussion.categories.remove(categoryId);
      load();
    } catch (err: any) {
      setCatError(err.message);
    } finally {
      setDeletingCategoryId(null);
    }
  };
  const createCategory = async (e: FormEvent) => {
    e.preventDefault();
    setCatSaving(true);
    setCatError(null);
    try {
      await api.discussion.categories.create(catKey.trim(), catName.trim(), catDescription.trim() || undefined);
      setCatKey("");
      setCatName("");
      setCatDescription("");
      load();
    } catch (err: any) {
      setCatError(err.message);
    } finally {
      setCatSaving(false);
    }
  };

  const [resolvingReportId, setResolvingReportId] = useState<string | null>(null);
  const [resolutionNote, setResolutionNote] = useState("");
  const resolveReport = async (reportId: string, status: "actioned" | "dismissed") => {
    await api.discussion.moderation.resolveReport(reportId, status, session?.user?.name ?? undefined, resolutionNote || undefined);
    setResolvingReportId(null);
    setResolutionNote("");
    load();
  };

  // ย้ายมาจาก /admin/settings เดิม (มีแค่ 2 input, เล็กเกินสัดส่วนเมนูหลักของ
  // ตัวเอง) — เกณฑ์แจ้งเตือนของแดชบอร์ดผู้บริหาร ไม่เกี่ยวกับ Discussion โดยตรง
  // แต่เป็นการตั้งค่าระบบเดียวที่เหลืออยู่ จึงพ่วงไว้ท้ายหน้านี้แทนที่จะมีเมนูแยก
  const [completionRateThreshold, setCompletionRateThreshold] = useState(60);
  const [passRateThreshold, setPassRateThreshold] = useState(50);
  const [alertSettingsLoading, setAlertSettingsLoading] = useState(true);
  const [alertSettingsSaving, setAlertSettingsSaving] = useState(false);
  const [alertSettingsSaved, setAlertSettingsSaved] = useState(false);
  useEffect(() => {
    api.dashboard.getAlertSettings().then((s) => {
      setCompletionRateThreshold(s.completionRateThreshold);
      setPassRateThreshold(s.passRateThreshold);
      setAlertSettingsLoading(false);
    });
  }, []);
  const saveAlertSettings = async () => {
    setAlertSettingsSaving(true);
    setAlertSettingsSaved(false);
    try {
      await api.dashboard.updateAlertSettings({ completionRateThreshold, passRateThreshold });
      setAlertSettingsSaved(true);
    } finally {
      setAlertSettingsSaving(false);
    }
  };

  // Group Score formula weights (TEAM_GROUP_SCORING_DESIGN.md §5.4/§8.2) —
  // same "ตั้งค่าได้เอง ไม่ต้อง redeploy" reasoning/pattern as the alert
  // thresholds above, just its own settings table (TeamScoringSettings) since
  // TeamService also reads it for a manager's own team Group Score.
  const [penaltyAtRisk, setPenaltyAtRisk] = useState(6);
  const [penaltyUrgent, setPenaltyUrgent] = useState(10);
  const [penaltyPerWeek, setPenaltyPerWeek] = useState(2);
  const [penaltyPerWeekCap, setPenaltyPerWeekCap] = useState(12);
  const [scoringSettingsLoading, setScoringSettingsLoading] = useState(true);
  const [scoringSettingsSaving, setScoringSettingsSaving] = useState(false);
  const [scoringSettingsSaved, setScoringSettingsSaved] = useState(false);
  useEffect(() => {
    api.dashboard.getTeamScoringSettings().then((s) => {
      setPenaltyAtRisk(s.penaltyAtRisk);
      setPenaltyUrgent(s.penaltyUrgent);
      setPenaltyPerWeek(s.penaltyPerWeek);
      setPenaltyPerWeekCap(s.penaltyPerWeekCap);
      setScoringSettingsLoading(false);
    });
  }, []);
  const saveScoringSettings = async () => {
    setScoringSettingsSaving(true);
    setScoringSettingsSaved(false);
    try {
      await api.dashboard.updateTeamScoringSettings({ penaltyAtRisk, penaltyUrgent, penaltyPerWeek, penaltyPerWeekCap });
      setScoringSettingsSaved(true);
    } finally {
      setScoringSettingsSaving(false);
    }
  };

  const [suspendUserId, setSuspendUserId] = useState("");
  const [suspendReason, setSuspendReason] = useState("");
  const [suspendDays, setSuspendDays] = useState("7");
  const [suspendSaving, setSuspendSaving] = useState(false);
  const [suspendError, setSuspendError] = useState<string | null>(null);
  const [liftingUserId, setLiftingUserId] = useState<string | null>(null);
  const liftSuspension = async (userId: string) => {
    setLiftingUserId(userId);
    try {
      await api.discussion.moderation.liftSuspension(userId, "ยกเลิกโดยแอดมินผ่านหน้าจัดการ Discussion", session?.user?.name ?? undefined);
      load();
    } catch (err: any) {
      setSuspendError(err.message);
    } finally {
      setLiftingUserId(null);
    }
  };
  const submitSuspend = async (e: FormEvent) => {
    e.preventDefault();
    if (!suspendUserId || !suspendReason.trim()) return;
    setSuspendSaving(true);
    setSuspendError(null);
    try {
      await api.discussion.moderation.suspendUser(
        suspendUserId,
        suspendReason.trim(),
        session?.user?.name ?? undefined,
        suspendDays ? Number(suspendDays) : undefined
      );
      setSuspendUserId("");
      setSuspendReason("");
      setSuspendDays("7");
      load();
    } catch (err: any) {
      setSuspendError(err.message);
    } finally {
      setSuspendSaving(false);
    }
  };

  if (loading) return <div className="p-8 text-sm text-muted">กำลังโหลด...</div>;
  if (loadError) return <div className="p-8 text-sm text-red">โหลดข้อมูลไม่สำเร็จ: {loadError}</div>;

  const now = new Date();
  const activeSuspensions = suspensions.filter((s) => !s.suspendedUntil || new Date(s.suspendedUntil) > now);

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <SectionTabs tabs={COMMUNITY_TABS} />
      <h1 className="font-bold text-2xl text-ink mb-1">จัดการกระดานสนทนา</h1>
      <p className="text-[13px] text-muted mb-6">หมวดหมู่ กระทู้ที่ถูกรายงาน การระงับสิทธิ์ และ Audit Log</p>

      <div className="grid grid-cols-2 gap-5 mb-6">
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center gap-2 mb-3">
            <FolderPlus size={15} className="text-teal" />
            <span className="text-[13.5px] font-bold text-ink">หมวดหมู่ ({categories.length})</span>
          </div>
          <div className="flex flex-col gap-1.5 mb-4" style={{ maxHeight: 180, overflowY: "auto" }}>
            {categories.map((c) => (
              <div key={c.categoryId} className="flex items-center justify-between text-[12px] border-b border-gray-50 pb-1.5">
                <span className="text-ink font-medium">{c.name} <span className="text-muted font-normal">({c.key})</span></span>
                <div className="flex items-center gap-2">
                  <span className="text-muted">{c.topicCount} กระทู้ · {c.unansweredCount} รอตอบ</span>
                  {c.topicCount === 0 && (
                    <button
                      onClick={() => deleteCategory(c.categoryId)}
                      disabled={deletingCategoryId === c.categoryId}
                      className="text-red font-semibold disabled:opacity-50"
                      title="ลบหมวดหมู่นี้ (ใช้ได้เฉพาะหมวดที่ยังไม่มีกระทู้)"
                    >
                      ลบ
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <form onSubmit={createCategory} className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-2">
              <input value={catKey} onChange={(e) => setCatKey(e.target.value)} placeholder="key (เช่น security_advisory)" className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12px]" />
              <input value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="ชื่อหมวดหมู่" className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12px]" />
            </div>
            <input value={catDescription} onChange={(e) => setCatDescription(e.target.value)} placeholder="คำอธิบาย (ถ้ามี)" className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12px]" />
            <button type="submit" disabled={catSaving || !catKey.trim() || !catName.trim()} className="self-start rounded-lg px-3 py-1.5 bg-primary text-primary-fg text-[12px] font-semibold disabled:opacity-50">
              {catSaving ? "กำลังเพิ่ม..." : "เพิ่มหมวดหมู่"}
            </button>
            {catError && <div className="text-[11.5px] text-red">{catError}</div>}
          </form>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center gap-2 mb-3">
            <Ban size={15} className="text-red" />
            <span className="text-[13.5px] font-bold text-ink">ระงับสิทธิ์ผู้ใช้</span>
          </div>
          <form onSubmit={submitSuspend} className="flex flex-col gap-2 mb-4">
            <select value={suspendUserId} onChange={(e) => setSuspendUserId(e.target.value)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12px]">
              <option value="">— เลือกพนักงาน —</option>
              {employees.map((e) => (
                <option key={e.userId} value={e.userId}>{e.userDisplayName ?? e.userId}</option>
              ))}
            </select>
            <input value={suspendReason} onChange={(e) => setSuspendReason(e.target.value)} placeholder="เหตุผลในการระงับสิทธิ์" className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12px]" />
            <label htmlFor="suspend-days" className="text-[11.5px] font-semibold text-ink">จำนวนวันที่ระงับ (เว้นว่าง = ไม่มีกำหนด)</label>
            <input id="suspend-days" type="number" min={1} value={suspendDays} onChange={(e) => setSuspendDays(e.target.value)} placeholder="เช่น 7" className="rounded-lg border border-gray-200 px-3 py-1.5 text-[12px]" />
            <button type="submit" disabled={suspendSaving || !suspendUserId || !suspendReason.trim()} className="self-start rounded-lg px-3 py-1.5 bg-red text-white text-[12px] font-semibold disabled:opacity-50">
              {suspendSaving ? "กำลังระงับ..." : "ระงับสิทธิ์"}
            </button>
            {suspendError && <div className="text-[11.5px] text-red">{suspendError}</div>}
          </form>
          <div className="text-[12px] font-semibold text-ink mb-2">กำลังถูกระงับอยู่ ({activeSuspensions.length})</div>
          <div className="flex flex-col gap-1.5" style={{ maxHeight: 140, overflowY: "auto" }}>
            {activeSuspensions.length === 0 ? (
              <div className="text-[11.5px] text-muted">ไม่มี</div>
            ) : (
              activeSuspensions.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-2 text-[11.5px] text-ink border-b border-gray-50 pb-1.5">
                  <div>
                    <span className="font-medium">{employees.find((e) => e.userId === s.userId)?.userDisplayName ?? s.userId}</span>
                    <span className="text-muted"> — {s.reason}</span>
                    <div className="text-muted">{s.suspendedUntil ? `ถึง ${new Date(s.suspendedUntil).toLocaleDateString("th-TH")}` : "ไม่มีกำหนด"}</div>
                  </div>
                  <button
                    onClick={() => liftSuspension(s.userId)}
                    disabled={liftingUserId === s.userId}
                    className="shrink-0 rounded-lg border border-gray-200 px-2 py-1 text-[11px] font-semibold text-teal disabled:opacity-50"
                  >
                    {liftingUserId === s.userId ? "กำลังยกเลิก..." : "ยกเลิกการระงับ"}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white p-5 mb-6">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Flag size={15} className="text-red" />
            <span className="text-[13.5px] font-bold text-ink">รายงาน (Reports)</span>
            {reports.length > 0 && <Pill tone="red">{reports.length}</Pill>}
          </div>
          <select value={reportStatusFilter} onChange={(e) => setReportStatusFilter(e.target.value as any)} className="rounded-lg border border-gray-200 px-2 py-1 text-[12px]">
            <option value="open">เปิดอยู่</option>
            <option value="actioned">ดำเนินการแล้ว</option>
            <option value="dismissed">ยกเลิก</option>
            <option value="">ทั้งหมด</option>
          </select>
        </div>
        {reports.length === 0 ? (
          <div className="text-[12px] text-muted py-4 text-center">ไม่มีรายงาน</div>
        ) : (
          <div className="flex flex-col gap-2">
            {reports.map((r) => (
              <div key={r.reportId} className="rounded-lg bg-gray-50 p-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="text-[12.5px]">
                    <span className="font-semibold text-ink">{REPORT_REASON_LABEL[r.reason]}</span>
                    <span className="text-muted">
                      {" "}
                      — โดย {r.reportedByDisplayName ?? employees.find((e) => e.userId === r.reportedBy)?.userDisplayName ?? r.reportedBy} ·{" "}
                      {new Date(r.createdAt).toLocaleString("th-TH")}
                    </span>
                    {r.details && <div className="text-muted mt-0.5">{r.details}</div>}
                    {r.topicId && <a href={`/discussion/${r.topicId}`} target="_blank" rel="noreferrer" className="text-teal underline block mt-0.5">ดูกระทู้</a>}
                  </div>
                  {r.status === "open" ? (
                    resolvingReportId === r.reportId ? (
                      <div className="flex items-center gap-1.5">
                        <input value={resolutionNote} onChange={(e) => setResolutionNote(e.target.value)} placeholder="หมายเหตุ" className="rounded border border-gray-200 px-2 py-1 text-[11.5px]" />
                        <button onClick={() => resolveReport(r.reportId, "actioned")} className="rounded bg-teal text-white text-[11px] font-semibold px-2 py-1">ดำเนินการแล้ว</button>
                        <button onClick={() => resolveReport(r.reportId, "dismissed")} className="rounded border border-gray-200 text-[11px] px-2 py-1">ยกเลิกรายงาน</button>
                      </div>
                    ) : (
                      <button onClick={() => setResolvingReportId(r.reportId)} className="rounded-lg border border-gray-200 px-3 py-1 text-[11.5px] font-semibold">จัดการ</button>
                    )
                  ) : (
                    <Pill tone={r.status === "actioned" ? "teal" : "neutral"}>{r.status === "actioned" ? "ดำเนินการแล้ว" : "ยกเลิกแล้ว"}</Pill>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white p-5 mb-6">
        <div className="flex items-center gap-2 mb-3">
          <ScrollText size={15} className="text-ink" />
          <span className="text-[13.5px] font-bold text-ink">Audit Log (ล่าสุด 100 รายการ)</span>
        </div>
        {logs.length === 0 ? (
          <div className="text-[12px] text-muted py-4 text-center">ยังไม่มีประวัติการดำเนินการ</div>
        ) : (
          <div className="flex flex-col gap-1.5" style={{ maxHeight: 320, overflowY: "auto" }}>
            {logs.map((l) => (
              <div key={l.logId} className="flex justify-between text-[11.5px] border-b border-gray-50 pb-1.5">
                <div>
                  <Pill tone="neutral">{ACTION_LABEL[l.action] ?? l.action}</Pill>{" "}
                  <span className="text-muted">({TARGET_TYPE_LABEL[l.targetType] ?? l.targetType})</span>{" "}
                  <span className="text-ink">{l.reason}</span>
                  <span className="text-muted"> — โดย {l.actedByDisplayName ?? l.actedBy}</span>
                  {l.topicId && <a href={`/discussion/${l.topicId}`} target="_blank" rel="noreferrer" className="text-teal underline ml-1">ดูกระทู้</a>}
                </div>
                <span className="text-muted shrink-0 ml-2">{new Date(l.createdAt).toLocaleString("th-TH")}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div id="alert-settings" className="rounded-2xl border border-gray-200 bg-white p-5 scroll-mt-6">
        <div className="flex items-center gap-2 mb-3">
          <Sliders size={15} className="text-teal" />
          <span className="text-[13.5px] font-bold text-ink">การตั้งค่าแจ้งเตือน</span>
        </div>
        <p className="text-[12px] text-muted mb-4">ตั้งค่าเกณฑ์การแจ้งเตือนของแดชบอร์ดผู้บริหาร</p>
        {alertSettingsLoading ? (
          <div className="text-[12px] text-muted">กำลังโหลด...</div>
        ) : (
          <div className="flex flex-col gap-4">
            <div>
              <label className="text-xs font-semibold text-ink block mb-1">
                แจ้งเตือนเมื่ออัตราเรียนจบของแผนกต่ำกว่า (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={completionRateThreshold}
                onChange={(e) => setCompletionRateThreshold(Number(e.target.value))}
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                style={{ width: 140 }}
              />
              <div className="text-[11px] text-muted mt-1">ใช้กับแผนกที่มีการลงทะเบียนอย่างน้อย 3 รายการขึ้นไป</div>
            </div>

            <div>
              <label className="text-xs font-semibold text-ink block mb-1">
                แจ้งเตือนเมื่ออัตราสอบผ่านของรายวิชาต่ำกว่า (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={passRateThreshold}
                onChange={(e) => setPassRateThreshold(Number(e.target.value))}
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                style={{ width: 140 }}
              />
              <div className="text-[11px] text-muted mt-1">ใช้กับรายวิชาที่มีผู้เรียนอย่างน้อย 3 คนขึ้นไป</div>
            </div>

            <div className="flex items-center gap-3 pt-2 border-t border-gray-100">
              <button
                onClick={saveAlertSettings}
                disabled={alertSettingsSaving}
                className="rounded-lg px-4 py-2 bg-primary text-primary-fg text-[12.5px] font-semibold disabled:opacity-50"
              >
                {alertSettingsSaving ? "กำลังบันทึก..." : "บันทึก"}
              </button>
              {alertSettingsSaved && <span className="text-[11.5px] text-teal">บันทึกแล้ว — มีผลกับ การแจ้งเตือนผู้บริหาร ทันที</span>}
            </div>
          </div>
        )}
      </div>

      <div id="team-scoring-settings" className="rounded-2xl border border-gray-200 bg-white p-5 scroll-mt-6">
        <div className="flex items-center gap-2 mb-3">
          <Sliders size={15} className="text-teal" />
          <span className="text-[13.5px] font-bold text-ink">การตั้งค่า Group Score</span>
        </div>
        <p className="text-[12px] text-muted mb-4">
          น้ำหนักคะแนนที่หักเมื่อมีคนในทีม/แผนกสอบไม่ผ่านหรือเกินกำหนดวิชาบังคับ — มีผลกับ Group Score ทั้งในหน้าผู้บริหารและหน้าหัวหน้างาน
        </p>
        {scoringSettingsLoading ? (
          <div className="text-[12px] text-muted">กำลังโหลด...</div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-ink block mb-1">หักคะแนน — สอบไม่ผ่านซ้ำ (คะแนน/คน)</label>
                <input
                  type="number"
                  min={0}
                  value={penaltyAtRisk}
                  onChange={(e) => setPenaltyAtRisk(Number(e.target.value))}
                  className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                  style={{ width: 140 }}
                />
                <div className="text-[11px] text-muted mt-1">สอบไม่ผ่านตั้งแต่ 2 ครั้งขึ้นไป แต่ยังไม่เกินกำหนด</div>
              </div>
              <div>
                <label className="text-xs font-semibold text-ink block mb-1">หักคะแนน — เกินกำหนด (คะแนน/คน)</label>
                <input
                  type="number"
                  min={0}
                  value={penaltyUrgent}
                  onChange={(e) => setPenaltyUrgent(Number(e.target.value))}
                  className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                  style={{ width: 140 }}
                />
                <div className="text-[11px] text-muted mt-1">เกินกำหนดวิชาบังคับแล้ว (ไม่ว่าจะเคยสอบหรือยังไม่เคยเข้าสอบ)</div>
              </div>
              <div>
                <label className="text-xs font-semibold text-ink block mb-1">หักเพิ่ม — ต่อสัปดาห์ที่เกินกำหนด</label>
                <input
                  type="number"
                  min={0}
                  value={penaltyPerWeek}
                  onChange={(e) => setPenaltyPerWeek(Number(e.target.value))}
                  className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                  style={{ width: 140 }}
                />
                <div className="text-[11px] text-muted mt-1">เฉพาะสถานะเกินกำหนด — ยิ่งปล่อยไว้นานยิ่งหักมากขึ้น</div>
              </div>
              <div>
                <label className="text-xs font-semibold text-ink block mb-1">เพดานหักเพิ่มต่อคน</label>
                <input
                  type="number"
                  min={0}
                  value={penaltyPerWeekCap}
                  onChange={(e) => setPenaltyPerWeekCap(Number(e.target.value))}
                  className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                  style={{ width: 140 }}
                />
                <div className="text-[11px] text-muted mt-1">กันไม่ให้คนเดียวลากคะแนนทีมลง 0 ทั้งหมด</div>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-2 border-t border-gray-100">
              <button
                onClick={saveScoringSettings}
                disabled={scoringSettingsSaving}
                className="rounded-lg px-4 py-2 bg-primary text-primary-fg text-[12.5px] font-semibold disabled:opacity-50"
              >
                {scoringSettingsSaving ? "กำลังบันทึก..." : "บันทึก"}
              </button>
              {scoringSettingsSaved && <span className="text-[11.5px] text-teal">บันทึกแล้ว — มีผลกับ Group Score ทันที</span>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
