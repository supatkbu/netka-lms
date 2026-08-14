"use client";

import { useEffect, useMemo, useState } from "react";
import { Sparkles, AlertTriangle } from "lucide-react";
import { api, RoleTier } from "@/lib/api";
import { Combobox } from "@/components/ui/Combobox";
import SkillRadar from "@/components/skills/SkillRadar";
import PriorityAndUnlocks from "@/components/skills/PriorityAndUnlocks";
import { SkillArea, SkillProfile } from "@/lib/skills/types";
import { buildMockProfile, IS_MOCK } from "@/lib/skills/mock";
import "@/styles/skill-workspace.css";

const TIER_LABEL: Record<RoleTier, string> = {
  employee: "พนักงาน",
  manager: "หัวหน้างาน",
  executive: "ผู้บริหาร",
  admin: "แอดมิน",
};

// Skill Workspace (/admin/skill-workspace) — เมนู "ทักษะและการพัฒนา" ในแถบแอดมิน
// (ใกล้ "ตั้ง Target Level ทักษะ" / "Skill Mapping") แสดง Skill Profile ของพนักงาน
// เป็นเรดาร์ชาร์ต พร้อมลำดับความสำคัญที่ควรพัฒนา และสิ่งที่จะปลดล็อกได้เมื่อถึงเกณฑ์
//
// ข้อมูลเป็น "ตัวอย่าง" (mock) ทั้งหมดในตอนนี้ — ดูคอมเมนต์ที่ lib/skills/mock.ts
// ว่าทำไม (ยังไม่มี pipeline เขียนหลักฐานจริงเข้า skill_evidence) หน้านี้เรียก API จริง
// (api.skillWorkspace.getWorkspace) ไปก่อนเสมอ เผื่ออนาคตมีข้อมูลจริงแล้ว แต่ตอนนี้
// จะว่างเปล่าเสมอ (isMock: true) จึง fallback มาใช้ mock.ts ต่อ — รายชื่อพนักงานที่
// เลือกได้เป็นรายชื่อจริงจาก Keycloak (เดียวกับหน้า /admin/permissions) มีแต่ตัวเลข
// คะแนนทักษะเท่านั้นที่เป็น mock
export default function SkillWorkspacePage() {
  const [users, setUsers] = useState<{ userId: string; userDisplayName: string; roleTier: RoleTier }[]>([]);
  const [deptByUser, setDeptByUser] = useState<Record<string, { department?: string; position?: string }>>({});
  const [selectedId, setSelectedId] = useState("");
  const [profile, setProfile] = useState<SkillProfile | null>(null);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [simulatedAreas, setSimulatedAreas] = useState<SkillArea[] | null>(null);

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

  useEffect(() => {
    if (!selectedUser) {
      setProfile(null);
      return;
    }
    setLoadingProfile(true);
    setSimulatedAreas(null);
    const dept = deptByUser[selectedUser.userId];
    api.skillWorkspace
      .getWorkspace(selectedUser.userId)
      .then((data) => {
        // ตารางจริงว่างเปล่า (isMock=true) เกือบทุกครั้งในตอนนี้ — fallback ไป mock
        // เสมอเมื่อไม่มีหลักฐานจริง แทนที่จะโชว์หน้าจอเปล่า
        if (data.isMock || data.evidence.length === 0) {
          setProfile(buildMockProfile(selectedUser.userId, selectedUser.userDisplayName, dept?.department, dept?.position));
        } else {
          // เผื่ออนาคตมีข้อมูลจริง — ยังไม่มี logic ผสมรวม evidence -> SkillArea[] ฝั่งนี้
          // เพราะไม่มีข้อมูลจริงให้ทดสอบตอนนี้ จึง fallback ไป mock ไปก่อนเช่นกัน แต่คง
          // เรียก endpoint จริงไว้ไม่ให้ต้องแก้ไข wiring ใหม่ภายหลัง
          setProfile(buildMockProfile(selectedUser.userId, selectedUser.userDisplayName, dept?.department, dept?.position));
        }
      })
      .catch(() => {
        // API จริงยังไม่พร้อม/ล้มเหลว — fallback ไป mock เสมอ ไม่ปล่อยหน้าจอว่าง
        setProfile(buildMockProfile(selectedUser.userId, selectedUser.userDisplayName, dept?.department, dept?.position));
      })
      .finally(() => setLoadingProfile(false));
  }, [selectedUser, deptByUser]);

  const displayAreas = simulatedAreas ?? profile?.areas ?? [];

  return (
    <div className="sw-root p-8 max-w-5xl mx-auto">
      <div className="flex items-center gap-2 mb-1">
        <Sparkles size={20} className="text-teal" />
        <h1 className="font-bold text-2xl text-ink">Skill Workspace</h1>
      </div>
      <p className="text-[12.5px] text-muted mb-4">
        มุมมอง Skill Profile รายบุคคล — เรดาร์ชาร์ตระดับทักษะ พร้อมลำดับความสำคัญที่ควรพัฒนาและสิ่งที่จะปลดล็อกได้เมื่อถึงเกณฑ์
        (ลากจุดบนเรดาร์เพื่อจำลอง "ถ้าคะแนนนี้เปลี่ยนไป" ได้ — ไม่บันทึกจริง)
      </p>

      {IS_MOCK && (
        <div className="sw-mock-banner">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <strong>นี่คือข้อมูลตัวอย่าง (mock) ไม่ใช่ข้อมูลจริง</strong> — ยังไม่มีระบบเก็บ "หลักฐานทักษะ" จริง (quiz/practical/course/manager
            evaluation) เข้าตาราง skill_evidence รายชื่อพนักงานเป็นรายชื่อจริงจาก Keycloak แต่ตัวเลขคะแนนทักษะทั้งหมดในหน้านี้เป็นค่าตัวอย่างที่สุ่มจาก
            รหัสพนักงานเท่านั้น
          </div>
        </div>
      )}

      {error && <div className="text-[12px] text-red bg-redbg rounded-lg px-3 py-2 mb-4">{error}</div>}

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

      {selectedUser && profile && !loadingProfile && (
        <div className="sw-card">
          <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
            <div>
              <div className="text-[14px] font-bold text-ink">{profile.employeeName}</div>
              <div className="text-[11.5px] text-muted">
                {[profile.position, profile.department].filter(Boolean).join(" · ") || "—"}
              </div>
            </div>
          </div>
          <SkillRadar key={profile.employeeId} areas={profile.areas} onSimulate={setSimulatedAreas} />
          <PriorityAndUnlocks areas={displayAreas} />
        </div>
      )}
    </div>
  );
}
