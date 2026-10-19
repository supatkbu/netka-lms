"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { UserCheck, ChevronDown, ChevronUp } from "lucide-react";
import { api, DEPARTMENTS, Department, OrgUnit, RoleTier, PendingSsoUser } from "@/lib/api";
import { Pill } from "@/components/ui/Pill";

const ROLE_TIERS: RoleTier[] = ["employee", "manager", "executive", "admin"];
const ROLE_LABEL: Record<RoleTier, string> = {
  employee: "พนักงาน",
  manager: "หัวหน้างาน",
  executive: "ผู้บริหาร",
  admin: "แอดมิน",
};

const emptyClaimForm = {
  roleLevel: "employee" as RoleTier,
  orgUnitId: "",
  department: "Marketing" as Department,
  position: "",
};

type ClaimForm = typeof emptyClaimForm;

// Banner for the "microsoft" Entra ID SSO first-login gap: Keycloak's broker
// auto-creates a local account the first time someone logs in via that IdP,
// but nothing in this app's backend ever runs for that event — no
// user_department row, no user_org_units row, no real role tier beyond the
// built-in default-roles-netka-academy. Confirmed 3 ก.ย. 2569 against a real
// user, previously only fixable by hand via direct DB/Keycloak-admin-API
// writes; this panel is the proper admin-UI version of that same fix (see
// bulk-import.module.ts's listPendingSsoUsers/claimPendingSsoUser).
//
// Renders nothing once there's nothing pending — deliberately not a
// permanent fixture of this page, same reasoning as UserDirectory not
// showing an empty-state banner for zero users.
export function PendingSsoUsersPanel({ onResolved }: { onResolved?: () => void }) {
  const { data: session } = useSession();
  const [pending, setPending] = useState<PendingSsoUser[]>([]);
  const [orgUnits, setOrgUnits] = useState<OrgUnit[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [forms, setForms] = useState<Record<string, ClaimForm>>({});
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    Promise.all([api.bulkImport.listPendingSso(), api.orgUnits.list()]).then(([list, units]) => {
      setPending(list);
      setOrgUnits(units);
      setLoading(false);
    });
  };

  useEffect(() => {
    load();
  }, []);

  const getForm = (userId: string): ClaimForm => forms[userId] ?? emptyClaimForm;
  const patchForm = (userId: string, patch: Partial<ClaimForm>) =>
    setForms((current) => ({ ...current, [userId]: { ...getForm(userId), ...patch } }));

  const handleClaim = async (user: PendingSsoUser) => {
    const form = getForm(user.userId);
    if (!form.orgUnitId) {
      setError("กรุณาเลือกหน่วยงาน (Org Unit) ก่อนยืนยัน");
      return;
    }
    setSavingUserId(user.userId);
    setError(null);
    try {
      await api.bulkImport.claimPendingSsoUser(user.userId, {
        roleLevel: form.roleLevel,
        orgUnitId: form.orgUnitId,
        department: form.department,
        position: form.position.trim() || undefined,
        changedByDisplayName: session?.user?.name ?? undefined,
      });
      // Remove locally (no need to re-fetch the whole pending list) and let
      // the caller refresh the main directory table so this person shows up
      // there immediately.
      setPending((current) => current.filter((u) => u.userId !== user.userId));
      setExpandedUserId(null);
      onResolved?.();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSavingUserId(null);
    }
  };

  if (loading || pending.length === 0) return null;

  return (
    <div className="rounded-2xl border border-amber bg-amberbg p-5 mb-8">
      <div className="flex items-center gap-2 mb-1">
        <UserCheck size={18} className="text-muted" />
        <span className="text-[14px] font-bold text-ink">
          พนักงานใหม่จาก Microsoft SSO ที่ยังไม่ได้ตั้งค่า ({pending.length} คน)
        </span>
      </div>
      <p className="text-[12px] text-muted mb-4">
        บัญชีเหล่านี้เข้าสู่ระบบผ่าน Microsoft SSO สำเร็จแล้ว แต่ยังไม่มีแผนก / หน่วยงาน / บทบาท —
        ตั้งค่าให้ครบเพื่อให้แสดงในทำเนียบพนักงานด้านล่างและใช้งานระบบได้ตามสิทธิ์จริง
      </p>

      <div className="flex flex-col gap-2">
        {pending.map((u) => {
          const name = [u.firstName, u.lastName].filter(Boolean).join(" ") || u.username;
          const expanded = expandedUserId === u.userId;
          const form = getForm(u.userId);
          return (
            <div key={u.userId} className="rounded-xl border border-gray-200 bg-white overflow-hidden">
              <button
                onClick={() => setExpandedUserId(expanded ? null : u.userId)}
                className="w-full flex items-center justify-between px-4 py-3 text-left"
              >
                <div>
                  <div className="text-[13px] font-semibold text-ink">{name}</div>
                  <div className="text-[11.5px] text-muted flex items-center gap-1.5">
                    <span>{u.email ?? u.username}</span>
                    {u.isFederated && u.identityProvider && (
                      <Pill tone="sky">เข้าสู่ระบบผ่าน {u.identityProvider}</Pill>
                    )}
                  </div>
                </div>
                {expanded ? <ChevronUp size={16} className="text-muted" /> : <ChevronDown size={16} className="text-muted" />}
              </button>

              {expanded && (
                <div className="px-4 pb-4 border-t border-gray-100 pt-3">
                  <div className="grid grid-cols-2 gap-3 mb-3" style={{ maxWidth: 480 }}>
                    <div>
                      <label className="text-xs font-semibold text-ink block mb-1">บทบาท</label>
                      <select
                        value={form.roleLevel}
                        onChange={(e) => patchForm(u.userId, { roleLevel: e.target.value as RoleTier })}
                        className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
                      >
                        {ROLE_TIERS.map((t) => (
                          <option key={t} value={t}>
                            {ROLE_LABEL[t]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-ink block mb-1">แผนก</label>
                      <select
                        value={form.department}
                        onChange={(e) => patchForm(u.userId, { department: e.target.value as Department })}
                        className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
                      >
                        {DEPARTMENTS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-ink block mb-1">หน่วยงาน (Org Unit) *</label>
                      <select
                        value={form.orgUnitId}
                        onChange={(e) => patchForm(u.userId, { orgUnitId: e.target.value })}
                        className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
                      >
                        <option value="">— เลือกหน่วยงาน —</option>
                        {orgUnits.map((unit) => (
                          <option key={unit.orgUnitId} value={unit.orgUnitId}>
                            {unit.nameTh ?? unit.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-ink block mb-1">ตำแหน่ง (ถ้ามี)</label>
                      <input
                        value={form.position}
                        onChange={(e) => patchForm(u.userId, { position: e.target.value })}
                        placeholder="เช่น Senior Engineer"
                        className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
                      />
                    </div>
                  </div>
                  <button
                    onClick={() => handleClaim(u)}
                    disabled={savingUserId === u.userId}
                    className="rounded-lg px-4 py-2 bg-primary text-primary-fg text-[13px] font-semibold disabled:opacity-50"
                  >
                    {savingUserId === u.userId ? "กำลังบันทึก..." : "ยืนยันตั้งค่า"}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {error && <p className="text-xs text-red mt-3">{error}</p>}
    </div>
  );
}
