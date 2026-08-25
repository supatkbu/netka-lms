"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { api, RoleTier } from "@/lib/api";
import { Combobox } from "@/components/ui/Combobox";
import "@/styles/skill-workspace.css";
import "@/styles/skill-workspace.css";

const TIER_LABEL: Record<RoleTier, string> = {
  employee: "พนักงาน",
  manager: "หัวหน้างาน",
  executive: "ผู้บริหาร",
  admin: "แอดมิน",
};

// Skill Workspace intentionally renders no employee score until the backend
// has AG25-certified evidence and an approved aggregation/target policy.
// Employee identity and organization labels do not imply skill verification.
export default function SkillWorkspacePage() {
  const [users, setUsers] = useState<{ userId: string; userDisplayName: string; roleTier: RoleTier }[]>([]);
  const [deptByUser, setDeptByUser] = useState<Record<string, { department?: string; position?: string }>>({});
  const [selectedId, setSelectedId] = useState("");
  const [profileUnavailable, setProfileUnavailable] = useState(false);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      setProfileUnavailable(false);
      return;
    }
    setLoadingProfile(true);
    setProfileUnavailable(false);
    api.skillWorkspace
      .getWorkspace(selectedUser.userId)
      .then(() => setProfileUnavailable(true))
      .catch(() => {
        setProfileUnavailable(true);
        setError("Skill evidence is currently unavailable.");
      })
      .finally(() => setLoadingProfile(false));
  }, [selectedUser]);

  return (
    <div className="sw-root p-8 max-w-5xl mx-auto">
      <div className="flex items-center gap-2 mb-1">
        <Sparkles size={20} className="text-teal" />
        <h1 className="font-bold text-2xl text-ink">Skill Workspace</h1>
      </div>
      <p className="text-[12.5px] text-muted mb-4">
        Employee skill scores remain unavailable until certified evidence, target levels, and an approved aggregation policy exist.
      </p>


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

      {selectedUser && profileUnavailable && !loadingProfile && (
        <div className="sw-card">
          <div className="text-[14px] font-bold text-ink">{selectedUser.userDisplayName}</div>
          <div className="text-[11.5px] text-muted mb-4">
            {[deptByUser[selectedUser.userId]?.position, deptByUser[selectedUser.userId]?.department].filter(Boolean).join(" · ") || "—"}
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-[12.5px] text-amber-900" role="status">
            Skill scores unavailable — no certified evidence aggregation and target policy is configured. No mock or inferred HR score is shown.
          </div>
        </div>
      )}
    </div>
  );
}
