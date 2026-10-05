"use client";

import { useEffect, useState } from "react";
import { Sparkles, FileText, History as HistoryIcon } from "lucide-react";
import { api, CompetencySkill, DEPARTMENTS, RoleTier, SkillEvidence, SkillHistoryPoint, SkillWorkspaceData } from "@/lib/api";
import { Combobox } from "@/components/ui/Combobox";
import { SkillScoresPanel } from "@/components/skills/SkillScoresPanel";
import { SkillPolicyRulesPanel } from "@/components/skills/SkillPolicyRulesPanel";
import { DepartmentSkillOverview } from "@/components/skills/DepartmentSkillOverview";
import { SkillResultsTable } from "@/components/skills/SkillResultsTable";
import { LearningSkillMap } from "@/components/skills/LearningSkillMap";
import { CourseSkillCatalog } from "@/components/skills/CourseSkillCatalog";
import { LEVEL_MEANING } from "@/components/skills/levels";
import "@/styles/skill-workspace.css";

const TIER_LABEL: Record<RoleTier, string> = {
  employee: "พนักงาน",
  manager: "หัวหน้างาน",
  executive: "ผู้บริหาร",
  admin: "แอดมิน",
};

const SOURCE_LABEL: Record<string, string> = {
  quiz: "แบบทดสอบ",
  practical: "งานปฏิบัติ",
  course: "คอร์ส",
  manager: "หัวหน้าประเมิน",
  external: "หลักฐานภายนอก",
};

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString("th-TH", { year: "numeric", month: "short", day: "numeric" });
  } catch {
    return iso;
  }
}

// Skill Workspace shows the real, sourced evidence/history rows the backend
// returns (stored skill_evidence + evidence derived from quiz/practical/
// course/manager data). An aggregate skill score is shown ONLY when the
// backend applied an admin-approved department policy (verificationStatus
// POLICY_APPLIED, see SkillScoresPanel) — the page never computes one itself.
// Policies are managed in the "นโยบายรายแผนก" tab (SkillPolicyRulesPanel).
export default function SkillWorkspacePage() {
  const [users, setUsers] = useState<{ userId: string; userDisplayName: string; roleTier: RoleTier }[]>([]);
  const [deptByUser, setDeptByUser] = useState<Record<string, { department?: string; position?: string }>>({});
  const [selectedId, setSelectedId] = useState("");
  const [evidence, setEvidence] = useState<SkillEvidence[]>([]);
  const [history, setHistory] = useState<SkillHistoryPoint[]>([]);
  const [workspace, setWorkspace] = useState<SkillWorkspaceData | null>(null);
  const [tab, setTab] = useState<"results" | "profile" | "courses" | "rules" | "overview">("results");
  const [profileUnavailable, setProfileUnavailable] = useState(false);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [skillOptions, setSkillOptions] = useState<CompetencySkill[]>([]);
  const [assessSkill, setAssessSkill] = useState("");
  const [assessLevel, setAssessLevel] = useState(3);
  const [assessComment, setAssessComment] = useState("");
  const [assessSaving, setAssessSaving] = useState(false);
  const [assessError, setAssessError] = useState<string | null>(null);

  // ตัวเลือกทักษะสำหรับฟอร์มประเมิน — ใช้แคตตาล็อกทักษะทั้งหมดใน Competency
  // Framework (competency_skills) ไม่ใช่ skill_gaps รายคน เพราะ skill_gaps มีแถว
  // เฉพาะคนที่เคยถูก recompute เท่านั้น (prod 2026-10-02: 1 คน) ทำให้ dropdown ว่าง
  // เกือบทุกคน — ชื่อทักษะยังตรงกับที่ /manager/members ใช้ (skillName string เดียวกัน)
  useEffect(() => {
    api.competency
      .list()
      .then((skills) =>
        setSkillOptions(
          skills
            .filter((s) => !/(?:\bkpis?\b|key\s+performance\s+indicators?|ตัวชี้วัด)/iu.test(s.name))
            .sort((a, b) => (a.competencyName ?? "").localeCompare(b.competencyName ?? "") || a.name.localeCompare(b.name))
        )
      )
      .catch(() => setSkillOptions([]));
  }, []);

  useEffect(() => {
    Promise.all([api.permissions.listUsers(), api.admin.listAllUserDepartments()])
      .then(([u, depts]) => {
        const sorted = u.sort((a, b) => (a.userDisplayName ?? "").localeCompare(b.userDisplayName ?? ""));
        setUsers(sorted);
        setDeptByUser(Object.fromEntries(depts.map((d) => [d.userId, { department: d.department, position: d.position }])));
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoadingUsers(false));
  }, []);

  const selectedUser = users.find((u) => u.userId === selectedId) ?? null;

  const comboboxItems = users.map((u) => {
    const dept = deptByUser[u.userId];
    const subParts = [TIER_LABEL[u.roleTier], dept?.position, dept?.department].filter(Boolean);
    return { key: u.userId, label: u.userDisplayName, subLabel: subParts.join(" · ") };
  });

  const loadWorkspace = (userId: string) => {
    setLoadingProfile(true);
    setProfileUnavailable(false);
    return api.skillWorkspace
      .getWorkspace(userId)
      .then((data) => {
        setEvidence(data.evidence ?? []);
        setHistory(data.history ?? []);
        setWorkspace(data);
        setProfileUnavailable(true);
      })
      .catch(() => {
        setWorkspace(null);
        setEvidence([]);
        setHistory([]);
        setProfileUnavailable(true);
        setError("โหลด Skill Profile ของพนักงานคนนี้ไม่สำเร็จ");
      })
      .finally(() => setLoadingProfile(false));
  };

  useEffect(() => {
    if (!selectedUser) {
      setProfileUnavailable(false);
      setEvidence([]);
      setHistory([]);
      setWorkspace(null);
      return;
    }
    loadWorkspace(selectedUser.userId);
    setAssessSkill("");
    setAssessLevel(3);
    setAssessComment("");
    setAssessError(null);
  }, [selectedUser]);

  const handleAssess = async () => {
    if (!selectedUser || !assessSkill) return;
    setAssessSaving(true);
    setAssessError(null);
    try {
      await api.skillWorkspace.recordAssessment(selectedUser.userId, {
        skillName: assessSkill,
        score: assessLevel * 20,
        comment: assessComment || undefined,
      });
      await loadWorkspace(selectedUser.userId);
      setAssessComment("");
    } catch (err: any) {
      setAssessError(err.message);
    } finally {
      setAssessSaving(false);
    }
  };

  return (
    <div className="sw-root p-8 max-w-5xl mx-auto">
      <div className="flex items-center gap-2 mb-1">
        <Sparkles size={20} className="text-teal" />
        <h1 className="font-bold text-2xl text-ink">Skill Workspace</h1>
      </div>
      <p className="text-[12.5px] text-muted mb-4">
        ระดับทักษะ L0–L5 ของพนักงาน คิดจากคอร์สที่เรียนจบ แบบทดสอบ งานปฏิบัติ และผลประเมินของหัวหน้า
      </p>

      <div className="flex gap-1 mb-4 border-b border-gray-200" role="tablist">
        {([
          ["results", "ผลทักษะพนักงาน"],
          ["profile", "รายบุคคล"],
          ["courses", "คอร์ส → ทักษะ"],
          ["overview", "ภาพรวมแผนก"],
          ["rules", "ตั้งค่านโยบายแผนก"],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`px-3 py-2 text-[12.5px] font-semibold -mb-px border-b-2 ${
              tab === key ? "border-teal text-ink" : "border-transparent text-muted"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <div className="text-[12px] text-red bg-redbg rounded-lg px-3 py-2 mb-4">{error}</div>}

      {tab === "results" && (
        <SkillResultsTable
          onOpen={(userId) => {
            setSelectedId(userId);
            setTab("profile");
          }}
          onGoPolicy={() => setTab("rules")}
        />
      )}

      {tab === "courses" && <CourseSkillCatalog />}

      {tab === "overview" && <DepartmentSkillOverview />}

      {tab === "rules" && (
        <SkillPolicyRulesPanel
          departments={[
            ...new Set([...DEPARTMENTS, ...Object.values(deptByUser).map((d) => d.department).filter((d): d is string => !!d)]),
          ]}
          skills={skillOptions}
          nameByUserId={Object.fromEntries(users.map((u) => [u.userId, u.userDisplayName]))}
        />
      )}

      {tab === "profile" && (
      <>
      <div className="mb-5" style={{ maxWidth: 480 }}>
        <Combobox
          items={comboboxItems}
          value={selectedId}
          onChange={setSelectedId}
          placeholder="ค้นหาพนักงานเพื่อดู Skill Profile..."
          clearLabel="— เลือกพนักงาน —"
        />
      </div>

      {loadingUsers && <div className="text-[12.5px] text-muted">กำลังโหลดรายชื่อพนักงาน...</div>}

      {!loadingUsers && !selectedUser && (
        <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center text-[12.5px] text-muted">
          เลือกพนักงานด้านบนเพื่อดู Skill Profile
        </div>
      )}

      {selectedUser && loadingProfile && <div className="text-[12.5px] text-muted">กำลังโหลด Skill Profile...</div>}

      {selectedUser && profileUnavailable && !loadingProfile && (
        <div className="sw-card">
          <div className="text-[14px] font-bold text-ink">{selectedUser.userDisplayName}</div>
          <div className="text-[11.5px] text-muted mb-4">
            {[deptByUser[selectedUser.userId]?.position, deptByUser[selectedUser.userId]?.department].filter(Boolean).join(" · ") || "—"}
          </div>

          <LearningSkillMap employeeId={selectedUser.userId} />

          {workspace && <SkillScoresPanel data={workspace} catalog={skillOptions} showRadar={false} />}

          <details className="mt-2">
            <summary className="cursor-pointer text-[12.5px] font-semibold text-ink mb-2">
              ดูหลักฐานและประวัติทั้งหมด ({evidence.length + history.length} รายการ)
            </summary>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <div className="flex items-center gap-1.5 text-[12.5px] font-bold text-ink mb-2">
                <FileText size={14} /> หลักฐาน ({evidence.length})
              </div>
              {evidence.length === 0 ? (
                <div className="text-[12px] text-muted rounded-lg border border-gray-200 p-3">ยังไม่มีหลักฐานบันทึกไว้สำหรับพนักงานคนนี้</div>
              ) : (
                <div className="flex flex-col gap-2">
                  {evidence.map((e) => (
                    <div key={e.evidenceId} className="rounded-lg border border-gray-200 p-2.5 text-[12px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-ink">{e.skillName}</span>
                        <span className="text-muted">{formatDate(e.occurredAt)}</span>
                      </div>
                      <div className="text-muted">
                        {e.label} · {SOURCE_LABEL[e.source] ?? e.source}
                        {e.derived && <span className="ml-1 text-[10.5px] text-teal">(อัตโนมัติ)</span>}
                      </div>
                      <div className="text-muted">คะแนน {e.score} · น้ำหนัก {e.weight}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center gap-1.5 text-[12.5px] font-bold text-ink mb-2">
                <HistoryIcon size={14} /> ประวัติการเปลี่ยนแปลง ({history.length})
              </div>
              {history.length === 0 ? (
                <div className="text-[12px] text-muted rounded-lg border border-gray-200 p-3">ยังไม่มีประวัติบันทึกไว้สำหรับพนักงานคนนี้</div>
              ) : (
                <div className="flex flex-col gap-2">
                  {history.map((h) => (
                    <div key={h.historyId} className="rounded-lg border border-gray-200 p-2.5 text-[12px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-ink">{h.skillName}</span>
                        <span className="text-muted">{formatDate(h.changedAt)}</span>
                      </div>
                      <div className="text-muted">คะแนน {h.score}{h.reason ? ` · ${h.reason}` : ""}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          </details>

          <div className="rounded-xl bg-[#F5F6F8] p-3 mt-4">
            <div className="text-[11px] font-bold text-ink mb-2">บันทึกผลประเมินทักษะ (แทนหัวหน้างาน)</div>
            {skillOptions.length === 0 ? (
              <div className="text-[11px] text-muted">ยังไม่มีทักษะในกรอบ Competency Framework ให้ประเมิน</div>
            ) : (
              <div className="flex flex-col gap-2">
                <select
                  value={assessSkill}
                  onChange={(e) => setAssessSkill(e.target.value)}
                  className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-[11.5px]"
                >
                  <option value="">— เลือกทักษะที่จะประเมิน —</option>
                  {skillOptions.map((s) => (
                    <option key={s.skillId} value={s.name}>
                      {s.competencyName ? `${s.competencyName} · ${s.name}` : s.name}
                    </option>
                  ))}
                </select>
                <select
                  value={assessLevel}
                  onChange={(e) => setAssessLevel(Number(e.target.value))}
                  aria-label="ระดับทักษะ"
                  className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-[11.5px]"
                >
                  {[1, 2, 3, 4, 5].map((lv) => (
                    <option key={lv} value={lv}>
                      L{lv} — {LEVEL_MEANING[lv]}
                    </option>
                  ))}
                </select>
                <textarea
                  value={assessComment}
                  onChange={(e) => setAssessComment(e.target.value)}
                  placeholder="ความเห็นประกอบ (ไม่บังคับ)"
                  rows={2}
                  className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-[11.5px]"
                />
                <button
                  onClick={handleAssess}
                  disabled={!assessSkill || assessSaving}
                  className="rounded-lg px-3 py-1.5 bg-teal text-white text-[11.5px] font-bold disabled:opacity-50 self-start"
                >
                  {assessSaving ? "กำลังบันทึก..." : "บันทึกผลประเมิน"}
                </button>
                {assessError && <div className="text-[10.5px] text-red">บันทึกไม่สำเร็จ: {assessError}</div>}
              </div>
            )}
          </div>
        </div>
      )}
      </>
      )}
    </div>
  );
}
