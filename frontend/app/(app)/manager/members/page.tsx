"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { Eye, RefreshCw, Search } from "lucide-react";
import { api, ManagerSkillEvaluation, MemberHealth, ResetGate, SkillGap, SkillSummary, TeamDashboardSummary } from "@/lib/api";
import { Pill } from "@/components/ui/Pill";
import { ManagerPreviewBanner } from "@/components/ui/ManagerPreviewBanner";
import { useEffectiveManagerId } from "@/lib/useEffectiveManagerId";
import { statusMeta } from "@/lib/progressStatus";

const HEALTH_META: Record<MemberHealth, { label: string; tone: "teal" | "amber" | "red" | "neutral" }> = {
  normal: { label: "ปกติ", tone: "teal" },
  watch: { label: "ต้องติดตาม", tone: "amber" },
  "at-risk": { label: "เสี่ยง", tone: "amber" },
  urgent: { label: "เร่งด่วน", tone: "red" },
};
const HEALTH_RANK: Record<MemberHealth, number> = { normal: 0, watch: 1, "at-risk": 2, urgent: 3 };
const GAP_TONE: Record<string, "teal" | "amber" | "red"> = { ต่ำ: "teal", ปานกลาง: "amber", สูง: "red" };

interface MemberRow {
  userId: string;
  userDisplayName?: string;
  position?: string;
  latestCourseCode?: string;
  gapBucket?: string;
  mandatoryRate: number;
  avgProgress: number;
  health: MemberHealth;
  lastActivity?: string;
}

export default function TeamMembersPage() {
  const { managerId, isPreviewing, managers: managerOptions, selected: selectedManager, setSelected: setSelectedManager } = useEffectiveManagerId();

  const [summary, setSummary] = useState<TeamDashboardSummary | null>(null);
  const [gapByUser, setGapByUser] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [resettingKey, setResettingKey] = useState<string | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);
  const [memberSkillSummary, setMemberSkillSummary] = useState<SkillSummary | null>(null);
  const [memberSkillGaps, setMemberSkillGaps] = useState<SkillGap[]>([]);
  const [resetGates, setResetGates] = useState<Record<string, ResetGate>>({});
  const [memberEvaluations, setMemberEvaluations] = useState<ManagerSkillEvaluation[]>([]);
  const [evalSkill, setEvalSkill] = useState("");
  const [evalScore, setEvalScore] = useState(70);
  const [evalComment, setEvalComment] = useState("");
  const [evalSaving, setEvalSaving] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);

  const load = () => {
    if (!managerId) return;
    setLoading(true);
    Promise.all([api.team.getDashboard(managerId, "all"), api.skillGap.teamSummary(managerId).catch(() => [])])
      .then(([s, gaps]) => {
        setSummary(s);
        setGapByUser(Object.fromEntries(gaps.map((g) => [g.userId, g.bucket])));
      })
      .finally(() => setLoading(false));
  };
  useEffect(load, [managerId]);

  const rows: MemberRow[] = useMemo(() => {
    if (!summary) return [];
    return summary.members.map((m) => {
      const mine = summary.individualProgress.filter((r) => r.userId === m.userId);
      const latest = [...mine].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())[0];
      // "บังคับ" = mandatory-assigned courses (type === "assigned") — same
      // definition TeamService.getTeamDashboard's mandatoryCompliance uses,
      // not dueDate presence (many assigned courses have no due date set,
      // which made this always read 0% regardless of real pass rate).
      const mandatory = mine.filter((r) => r.type === "assigned");
      const worstHealth = mine.reduce<MemberHealth>((worst, r) => (HEALTH_RANK[r.health] > HEALTH_RANK[worst] ? r.health : worst), "normal");
      return {
        userId: m.userId,
        userDisplayName: m.userDisplayName,
        position: m.position,
        latestCourseCode: latest?.courseCode,
        gapBucket: gapByUser[m.userId],
        mandatoryRate: mandatory.length ? Math.round((mandatory.filter((r) => r.status === "passed").length / mandatory.length) * 100) : 0,
        avgProgress: mine.length ? Math.round(mine.reduce((s, r) => s + r.progressPercent, 0) / mine.length) : 0,
        health: worstHealth,
        lastActivity: latest?.updatedAt,
      };
    });
  }, [summary, gapByUser]);

  const filteredRows = rows.filter(
    (r) => !search || (r.userDisplayName ?? r.userId).toLowerCase().includes(search.toLowerCase()) || (r.position ?? "").toLowerCase().includes(search.toLowerCase())
  );
  const selected = rows.find((r) => r.userId === selectedId) ?? filteredRows[0] ?? null;
  const selectedUserId = selected?.userId;
  const selectedItems = useMemo(
    () => summary?.individualProgress.filter((r) => r.userId === selectedUserId) ?? [],
    [selectedUserId, summary],
  );

  // Real per-sub-skill breakdown from this member's actual quiz attempts
  // (see ProfileService.getSkillSummary) — only populated for courses whose
  // questions carry skill/sub-skill tags, so this stays empty for members
  // who've only taken untagged quizzes rather than showing fabricated data.
  const loadMemberSkillGaps = useCallback(() => {
    if (!selectedUserId) return;
    // Competency Framework readiness per skill (same source as the
    // employee's own /path page radar) — the quiz-tag breakdown above only
    // covers courses whose questions carry skill/sub-skill tags; this covers
    // every skill in the framework via CourseMeta.skillTags, so between the
    // two a manager sees both "what did they get right/wrong" and "what's
    // their overall skill readiness."
    api.skillGap.forUser(selectedUserId).then(setMemberSkillGaps).catch(() => setMemberSkillGaps([]));
  }, [selectedUserId]);

  useEffect(() => {
    if (!selectedUserId) { setMemberSkillSummary(null); setMemberSkillGaps([]); setMemberEvaluations([]); return; }
    api.profile.getSkillSummary(selectedUserId).then(setMemberSkillSummary);
    loadMemberSkillGaps();
    // Workflow 21 "ดึงผลประเมินจากหัวหน้า" — ประวัติการประเมิน skill ของสมาชิกคนนี้
    api.skillEvaluations.listForUser(selectedUserId).then(setMemberEvaluations).catch(() => setMemberEvaluations([]));
    setEvalSkill("");
    setEvalScore(70);
    setEvalComment("");
    setEvalError(null);
  }, [loadMemberSkillGaps, selectedUserId]);

  const handleEvaluate = async () => {
    if (!selected || !evalSkill) return;
    setEvalSaving(true);
    setEvalError(null);
    try {
      await api.skillEvaluations.create({ userId: selected.userId, skillName: evalSkill, score: evalScore, comment: evalComment || undefined });
      const [evals] = await Promise.all([api.skillEvaluations.listForUser(selected.userId)]);
      setMemberEvaluations(evals);
      loadMemberSkillGaps(); // ประเมินใหม่ทำให้ proficiencyScore/gapScore เปลี่ยนทันที
      setEvalComment("");
    } catch (err: any) {
      setEvalError(err.message);
    } finally {
      setEvalSaving(false);
    }
  };

  // Reset button color state — see content.controller.ts's
  // getSelfServiceResetGate: gray/disabled while the employee still has
  // self-resets left (not the manager's turn yet), red/enabled only once
  // they've used all of them and a manager reset is genuinely needed.
  useEffect(() => {
    if (selectedItems.length === 0) return;
    Promise.all(
      selectedItems.map((item) =>
        api.content.getResetStatus(item.userId, item.courseId).then((gate) => [`${item.userId}::${item.courseId}`, gate] as const)
      )
    ).then((entries) => setResetGates(Object.fromEntries(entries)));
  }, [selectedItems]);

  const handleReset = async (userId: string, courseId: string, courseCode: string, userDisplayName?: string) => {
    const key = `${userId}::${courseId}`;
    if (!window.confirm(`รีเซ็ตบทเรียนทั้งหมดของ ${userDisplayName ?? userId} ในรายวิชา ${courseCode}? ผู้เรียนต้องเรียนใหม่ตั้งแต่บทที่ 1`)) return;
    setResettingKey(key);
    setResetError(null);
    try {
      await api.content.resetChapterProgress(userId, courseId);
      load();
    } catch (err: any) {
      setResetError(err.message);
    } finally {
      setResettingKey(null);
    }
  };

  if (!managerId || loading) return <div className="p-8 text-sm text-muted">กำลังโหลด...</div>;
  if (!summary) return null;

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {isPreviewing && <ManagerPreviewBanner managers={managerOptions} selected={selectedManager} onChange={setSelectedManager} />}
      <h1 className="font-bold text-2xl text-ink mb-1">พนักงานในทีม</h1>
      <p className="text-[13px] text-muted mb-5">รายชื่อและภาพรวมการพัฒนาของสมาชิกในทีม {summary.teamSize} คน</p>

      <div className="grid gap-5" style={{ gridTemplateColumns: "1fr 360px" }}>
        <div className="rounded-2xl border border-gray-200 bg-white overflow-hidden">
          <div className="px-5 py-3 border-b border-gray-200 flex items-center gap-2">
            <Search size={14} className="text-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาพนักงาน..."
              className="text-[12.5px] outline-none flex-1"
            />
          </div>
          {resetError && <div className="px-5 py-2 text-[11.5px] text-red">รีเซ็ตไม่สำเร็จ: {resetError}</div>}
          {summary.teamSize === 0 ? (
            <div className="px-5 py-8 text-center text-[13px] text-muted">ยังไม่มีสมาชิกในทีม กรุณาติดต่อ Admin เพื่อกำหนดโครงสร้างทีม</div>
          ) : (
            <table className="w-full text-[12.5px]">
              <thead>
                <tr className="text-left text-muted border-b border-gray-100">
                  <th className="px-5 py-2">พนักงาน</th>
                  <th className="py-2">ตำแหน่ง</th>
                  <th className="py-2">รายวิชาล่าสุด</th>
                  <th className="py-2">Skill Gap</th>
                  <th className="py-2">บังคับ</th>
                  <th className="py-2">ความคืบหน้า</th>
                  <th className="py-2">สถานะ</th>
                  <th className="py-2">กิจกรรมล่าสุด</th>
                  <th className="py-2 pr-5">การดำเนินการ</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((r) => (
                  <tr
                    key={r.userId}
                    className={`border-b border-[#F0F0EC] last:border-0 cursor-pointer ${selected?.userId === r.userId ? "bg-tealbg" : ""}`}
                    onClick={() => setSelectedId(r.userId)}
                  >
                    <td className="px-5 py-3 font-semibold text-ink">{r.userDisplayName ?? r.userId}</td>
                    <td className="py-3 text-muted">{r.position ?? "-"}</td>
                    <td className="py-3 text-muted">{r.latestCourseCode ?? "-"}</td>
                    <td className="py-3">{r.gapBucket ? <Pill tone={GAP_TONE[r.gapBucket]}>{r.gapBucket}</Pill> : <span className="text-muted">-</span>}</td>
                    <td className="py-3 text-muted">{r.mandatoryRate}%</td>
                    <td className="py-3">
                      <div className="rounded-full h-1.5 w-20" style={{ background: "#EEF0F3" }}>
                        <div className="rounded-full h-1.5" style={{ width: `${r.avgProgress}%`, background: "#0F766E" }} />
                      </div>
                    </td>
                    <td className="py-3">
                      <Pill tone={HEALTH_META[r.health].tone}>{HEALTH_META[r.health].label}</Pill>
                    </td>
                    <td className="py-3 text-muted">{r.lastActivity ? new Date(r.lastActivity).toLocaleDateString("th-TH") : "-"}</td>
                    <td className="py-3 pr-5">
                      <button onClick={(e) => { e.stopPropagation(); setSelectedId(r.userId); }} title="ดูรายละเอียด">
                        <Eye size={14} className="text-muted" />
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredRows.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-5 py-8 text-center text-muted">ไม่พบพนักงานที่ตรงกับคำค้นหา</td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="text-[13.5px] font-bold text-ink mb-1">โปรไฟล์การพัฒนาพนักงาน</div>
          {!selected ? (
            <div className="text-[12.5px] text-muted mt-3">เลือกพนักงานจากตารางเพื่อดูรายละเอียด</div>
          ) : (
            <>
              <div className="text-[14px] font-semibold text-ink mt-3">{selected.userDisplayName ?? selected.userId}</div>
              <div className="text-[11.5px] text-muted mb-3">{selected.position ?? "-"}</div>

              <div className="text-[11px] text-muted mb-1">Overall Readiness (เฉลี่ยความคืบหน้าทุกรายวิชา)</div>
              <div className="rounded-full h-2 mb-1" style={{ background: "#EEF0F3" }}>
                <div className="rounded-full h-2" style={{ width: `${selected.avgProgress}%`, background: "#0F766E" }} />
              </div>
              <div className="text-[12px] font-bold text-ink mb-4">{selected.avgProgress}%</div>

              {/* Real rollup from selectedItems (this member's actual
                  enrollments/attempts) — "courses passed" from enrollment
                  status, quiz attempt pass/fail split from real QuizAttempt
                  rows via team.service.ts's attemptsPassed/attemptsFailed. */}
              <div className="grid grid-cols-3 gap-2 mb-4">
                <div className="rounded-xl bg-[#F5F6F8] p-2.5 text-center">
                  <div className="text-[15px] font-bold text-ink">
                    {selectedItems.filter((i) => i.status === "passed").length}/{selectedItems.length}
                  </div>
                  <div className="text-[10px] text-muted mt-0.5">รายวิชาที่ผ่านแล้ว</div>
                </div>
                <div className="rounded-xl bg-[#F5F6F8] p-2.5 text-center">
                  <div className="text-[15px] font-bold text-ink">
                    {selectedItems.reduce((s, i) => s + i.totalAttempts, 0)}
                  </div>
                  <div className="text-[10px] text-muted mt-0.5">ทำแบบทดสอบทั้งหมด</div>
                </div>
                <div className="rounded-xl bg-[#F5F6F8] p-2.5 text-center">
                  <div className="text-[15px] font-bold text-ink">
                    <span className="text-teal">{selectedItems.reduce((s, i) => s + i.attemptsPassed, 0)}</span>
                    {" / "}
                    <span className="text-red">{selectedItems.reduce((s, i) => s + i.attemptsFailed, 0)}</span>
                  </div>
                  <div className="text-[10px] text-muted mt-0.5">ผ่าน / ไม่ผ่าน</div>
                </div>
              </div>

              {memberSkillGaps.length > 0 && (() => {
                // Real grouping key from the backend (SkillGapService.resolveCategory)
                // — same admin-authored CompetencySkill catalog category the
                // "แท็กทักษะ" step uses, so this list reads as sections instead
                // of one long mix of product/domain/technical tags.
                const grouped = new Map<string, SkillGap[]>();
                for (const s of memberSkillGaps) {
                  const key = s.category ?? "อื่นๆ";
                  if (!grouped.has(key)) grouped.set(key, []);
                  grouped.get(key)!.push(s);
                }
                return (
                  <div className="rounded-xl bg-[#F5F6F8] p-3 mb-4">
                    <div className="text-[11px] font-bold text-ink mb-2">ชุดทักษะ (Competency Framework)</div>
                    <div className="flex flex-col gap-1.5 overflow-y-auto pr-1" style={{ maxHeight: 220 }}>
                      {Array.from(grouped.entries()).map(([category, items]) => (
                        <Fragment key={category}>
                          <div className="text-[9.5px] font-bold uppercase tracking-wide text-teal mt-1 first:mt-0">
                            {category}
                          </div>
                          {items.map((s) => (
                            <div key={s.competencyId} className="flex items-center justify-between gap-2">
                              <span className="text-[11px] text-ink truncate" title={`เป้าหมาย ${s.targetLevel}%`}>{s.competencyName}</span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <div className="rounded-full h-1.5 w-14" style={{ background: "#E5E7EB" }}>
                                  <div
                                    className="rounded-full h-1.5"
                                    style={{ width: `${s.proficiencyScore}%`, background: s.gapScore > 40 ? "#DC2626" : "#0F766E" }}
                                  />
                                </div>
                                <span className="text-[10.5px] text-muted w-8 text-right">{s.proficiencyScore}%</span>
                              </div>
                            </div>
                          ))}
                        </Fragment>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {memberSkillGaps.length > 0 && (
                <div className="rounded-xl bg-[#F5F6F8] p-3 mb-4">
                  <div className="text-[11px] font-bold text-ink mb-2">ประเมินทักษะลูกทีม (Workflow 21)</div>
                  <div className="flex flex-col gap-2">
                    <select
                      value={evalSkill}
                      onChange={(e) => setEvalSkill(e.target.value)}
                      className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-[11.5px]"
                    >
                      <option value="">— เลือกทักษะที่จะประเมิน —</option>
                      {memberSkillGaps.map((s) => (
                        <option key={s.competencyId} value={s.competencyName}>{s.competencyName}</option>
                      ))}
                    </select>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={evalScore}
                        onChange={(e) => setEvalScore(Number(e.target.value))}
                        className="flex-1"
                      />
                      <span className="text-[11.5px] font-bold text-ink w-9 text-right">{evalScore}</span>
                    </div>
                    <textarea
                      value={evalComment}
                      onChange={(e) => setEvalComment(e.target.value)}
                      placeholder="ความเห็นประกอบ (ไม่บังคับ)"
                      rows={2}
                      className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-[11.5px]"
                    />
                    <button
                      onClick={handleEvaluate}
                      disabled={!evalSkill || evalSaving}
                      className="rounded-lg px-3 py-1.5 bg-teal text-white text-[11.5px] font-bold disabled:opacity-50 self-start"
                    >
                      {evalSaving ? "กำลังบันทึก..." : "บันทึกผลประเมิน"}
                    </button>
                    {evalError && <div className="text-[10.5px] text-red">บันทึกไม่สำเร็จ: {evalError}</div>}
                  </div>
                  {memberEvaluations.length > 0 && (
                    <div className="mt-3 pt-2 border-t border-gray-200 flex flex-col gap-1 overflow-y-auto pr-1" style={{ maxHeight: 140 }}>
                      {memberEvaluations.map((ev) => (
                        <div key={ev.evaluationId} className="text-[10.5px] text-muted flex justify-between gap-2">
                          <span className="text-ink truncate">{ev.skillName}{ev.comment ? ` — ${ev.comment}` : ""}</span>
                          <span className="shrink-0">{ev.score} · {new Date(ev.evaluatedAt).toLocaleDateString("th-TH")}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {memberSkillSummary && (memberSkillSummary.strengths.length > 0 || memberSkillSummary.gaps.length > 0) ? (
                <div className="rounded-xl bg-[#F5F6F8] p-3 mb-4">
                  <div className="text-[11px] font-bold text-ink mb-2">จุดเด่น/ยังขาด รายทักษะ (จากแบบทดสอบจริง)</div>
                  <div className="grid grid-cols-2 gap-3 overflow-y-auto pr-1" style={{ maxHeight: 220 }}>
                    <div>
                      <div className="text-[10.5px] font-bold text-teal mb-1">จุดเด่น</div>
                      {memberSkillSummary.strengths.length === 0 ? (
                        <div className="text-[11px] text-muted">ยังไม่มีข้อมูล</div>
                      ) : (
                        memberSkillSummary.strengths.map((s) => (
                          <div key={s.subSkill} className="text-[11px] text-ink">
                            {s.subSkill} <span className="text-muted">({s.correctCount}/{s.totalCount})</span>
                          </div>
                        ))
                      )}
                    </div>
                    <div>
                      <div className="text-[10.5px] font-bold text-red mb-1">ยังขาด</div>
                      {memberSkillSummary.gaps.length === 0 ? (
                        <div className="text-[11px] text-muted">ยังไม่มีข้อมูล</div>
                      ) : (
                        memberSkillSummary.gaps.map((s) => (
                          <div key={s.subSkill} className="text-[11px] text-ink">
                            {s.subSkill} <span className="text-muted">({s.correctCount}/{s.totalCount})</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl bg-[#F5F6F8] p-3 mb-4 text-[11.5px] text-muted">
                  Skill Heatmap รายทักษะ ยังไม่มีข้อมูลจริงรองรับ — พนักงานคนนี้ยังไม่เคยทำแบบทดสอบของรายวิชาที่มีการแท็ก
                  ทักษะ/ทักษะย่อยรายข้อ (เช่น NDPP101) จึงยังไม่แสดง Heatmap หรือกราฟเรดาร์ตามภาพตัวอย่าง
                </div>
              )}

              <div className="text-[12px] font-bold text-ink mb-2">รายวิชาที่กำลังเรียน/เรียนแล้ว</div>
              <div className="flex flex-col gap-2 overflow-y-auto pr-1" style={{ maxHeight: 320 }}>
                {selectedItems.map((item) => (
                  <div key={item.enrollmentId} className="rounded-lg border border-gray-100 px-3 py-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-semibold text-ink">{item.courseCode}</span>
                      {(() => {
                        const meta = statusMeta(item);
                        return <Pill tone={meta.tone}>{meta.label}</Pill>;
                      })()}
                    </div>
                    <div className="text-[11px] text-muted mt-0.5">
                      ทำ {item.totalAttempts} ครั้ง
                      {item.totalAttempts > 0 && (
                        <>
                          {" "}
                          (<span className="text-teal">ผ่าน {item.attemptsPassed}</span> ·{" "}
                          <span className="text-red">ไม่ผ่าน {item.attemptsFailed}</span>)
                        </>
                      )}
                      {item.resetCount > 0 && ` · รีเซ็ต ${item.resetCount} ครั้ง`}
                    </div>
                    {(() => {
                      // Gray while the employee still has self-resets left
                      // (not the manager's turn yet) — red once they've used
                      // all of them and a manager reset is genuinely needed.
                      // See content.controller.ts's getSelfServiceResetGate.
                      const gate = resetGates[`${item.userId}::${item.courseId}`];
                      const needsManagerReset = gate ? !gate.canSelfReset : false;
                      return (
                        <button
                          onClick={() => handleReset(item.userId, item.courseId, item.courseCode, selected.userDisplayName)}
                          disabled={resettingKey === `${item.userId}::${item.courseId}`}
                          title={
                            gate
                              ? needsManagerReset
                                ? `พนักงานใช้สิทธิ์รีเซ็ตด้วยตัวเองครบ ${gate.limit} ครั้งแล้ว ถึงตาหัวหน้างานแล้ว`
                                : `พนักงานยังรีเซ็ตด้วยตัวเองได้อีก ${gate.limit - gate.selfResetsUsed} ครั้ง`
                              : undefined
                          }
                          className={`flex items-center gap-1 text-[11px] font-semibold mt-1.5 disabled:opacity-50 ${
                            needsManagerReset ? "text-red" : "text-muted"
                          }`}
                        >
                          <RefreshCw size={11} /> {resettingKey === `${item.userId}::${item.courseId}` ? "กำลังรีเซ็ต..." : "รีเซ็ตบทเรียน"}
                        </button>
                      );
                    })()}
                  </div>
                ))}
                {selectedItems.length === 0 && <div className="text-[12px] text-muted">ยังไม่มีการลงทะเบียนเรียน</div>}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
