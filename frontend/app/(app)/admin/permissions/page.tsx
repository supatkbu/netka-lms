"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { ShieldCheck, RotateCcw, Sliders, Users } from "lucide-react";
import { api, EffectivePermissions, RoleTier, RoleTierDefinition } from "@/lib/api";
import { Pill } from "@/components/ui/Pill";
import { Combobox } from "@/components/ui/Combobox";

const TIER_LABEL: Record<RoleTier, string> = {
  employee: "พนักงาน",
  manager: "หัวหน้างาน",
  executive: "ผู้บริหาร",
  admin: "แอดมิน",
};

// Real per-user permission management — every row here is a real
// permission string from role_tiers.permissions (the same admin-authored
// catalog the org-structure reference uses), not invented for this page.
// No override = the user just gets whatever their real role grants, same
// as before this page existed.
export default function AdminPermissionsPage() {
  const { data: session } = useSession();
  const [users, setUsers] = useState<{ userId: string; userDisplayName: string; roleTier: RoleTier }[]>([]);
  const [deptByUser, setDeptByUser] = useState<Record<string, { department?: string; position?: string }>>({});
  const [tiers, setTiers] = useState<RoleTierDefinition[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [effective, setEffective] = useState<EffectivePermissions | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Workflow 7 ("Role และ Permission") ขั้นตอน "กำหนด Permission Default" —
  // แก้ไขสิทธิ์เริ่มต้นของแต่ละ Role เอง (คนละแท็บกับการปรับสิทธิ์รายบุคคล
  // ด้านล่าง ซึ่งเป็นการ override เหนือค่า default นี้อีกที)
  const [tab, setTab] = useState<"individual" | "role-default">("individual");
  const [savingPermKey, setSavingPermKey] = useState<string | null>(null);
  const [permError, setPermError] = useState<string | null>(null);
  const [newPermInput, setNewPermInput] = useState<Record<RoleTier, string>>({
    employee: "",
    manager: "",
    executive: "",
    admin: "",
  });

  useEffect(() => {
    Promise.all([
      api.permissions.listUsers(),
      api.roleTiers.list(),
      api.admin.listAllUserDepartments(),
      api.team.listAllMemberships(),
    ])
      .then(([u, t, depts, memberships]) => {
        const sorted = u.sort((a, b) => (a.userDisplayName ?? "").localeCompare(b.userDisplayName ?? ""));
        setUsers(sorted);
        setTiers(t);
        // Position can live on either UserDepartment (set via "กำหนดแผนก
        // พนักงาน") or TeamMembership (set via "กำหนดหัวหน้างาน") — same
        // department-or-membership fallback the /admin/users directory
        // table already uses, so a position search matches regardless of
        // which form it was actually entered through. Joined against every
        // real user (not just those with a UserDepartment row), so someone
        // whose position only exists on their TeamMembership row isn't
        // silently dropped from the join.
        const deptByUserId = Object.fromEntries(depts.map((d) => [d.userId, d]));
        const membershipByUser = Object.fromEntries(memberships.map((m) => [m.userId, m]));
        setDeptByUser(
          Object.fromEntries(
            sorted.map((u) => [
              u.userId,
              {
                department: deptByUserId[u.userId]?.department,
                position: deptByUserId[u.userId]?.position ?? membershipByUser[u.userId]?.position,
              },
            ])
          )
        );

        // Supports a deep link like /admin/permissions?q=name (e.g. from
        // another page) without useSearchParams — that hook forces this
        // page out of static prerendering unless wrapped in <Suspense>
        // (same workaround as admin/courses/page.tsx). The header's own
        // search box no longer duplicates this — AppShell.tsx hides it on
        // this route now that the combobox below covers search+select in
        // one control.
        const q = new URLSearchParams(window.location.search).get("q")?.trim().toLowerCase();
        if (q) {
          const matches = sorted.filter((u) => u.userDisplayName?.toLowerCase().includes(q));
          if (matches.length === 1) setSelectedId(matches[0].userId);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const selectedUser = users.find((u) => u.userId === selectedId) ?? null;

  // Sub-label carries role + position/department together so searching by
  // any of them (not just an exact remembered name) narrows the list.
  const comboboxItems = users.map((u) => {
    const dept = deptByUser[u.userId];
    const subParts = [TIER_LABEL[u.roleTier], dept?.position, dept?.department].filter(Boolean);
    return { key: u.userId, label: u.userDisplayName, subLabel: subParts.join(" · ") };
  });

  const loadEffective = useCallback((userId: string, roleTier: RoleTier) => {
    api.permissions.getEffective(userId, roleTier).then(setEffective);
  }, []);

  useEffect(() => {
    if (selectedUser) loadEffective(selectedUser.userId, selectedUser.roleTier);
    else setEffective(null);
  }, [loadEffective, selectedUser]);

  // Every real permission string across all 4 tiers, each tagged with
  // which tier it's a normal (default) part of — lets an admin grant a
  // manager an executive-level permission as a genuine elevation, or
  // revoke one of their own tier's defaults, from a single flat list.
  const allPermissions = useMemo(() => {
    const rows: { key: string; ownerTier: RoleTier }[] = [];
    for (const t of tiers) {
      for (const p of t.permissions) rows.push({ key: p, ownerTier: t.roleTier });
    }
    return rows;
  }, [tiers]);

  const overrideFor = (key: string) => effective?.overrides.find((o) => o.permissionKey === key);

  const grant = async (key: string) => {
    if (!selectedUser) return;
    setBusyKey(key);
    setError(null);
    try {
      await api.permissions.setOverride(selectedUser.userId, {
        permissionKey: key,
        granted: true,
        userDisplayName: selectedUser.userDisplayName,
        setByAdminDisplayName: session?.user?.name ?? undefined,
      });
      loadEffective(selectedUser.userId, selectedUser.roleTier);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyKey(null);
    }
  };

  const revoke = async (key: string) => {
    if (!selectedUser) return;
    setBusyKey(key);
    setError(null);
    try {
      await api.permissions.setOverride(selectedUser.userId, {
        permissionKey: key,
        granted: false,
        userDisplayName: selectedUser.userDisplayName,
        setByAdminDisplayName: session?.user?.name ?? undefined,
      });
      loadEffective(selectedUser.userId, selectedUser.roleTier);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyKey(null);
    }
  };

  const resetToDefault = async (key: string) => {
    if (!selectedUser) return;
    setBusyKey(key);
    setError(null);
    try {
      await api.permissions.removeOverride(selectedUser.userId, key);
      loadEffective(selectedUser.userId, selectedUser.roleTier);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyKey(null);
    }
  };

  // Workflow 7 ขั้นตอน "กำหนด Permission Default" — สลับว่า permission นี้
  // เป็นค่า default ของ role นี้หรือไม่ แล้วบันทึกชุดใหม่ทั้งชุดทันที (auto-
  // save เดียวกับ ContentReviewStep.toggleItem)
  const togglePermissionForTier = async (roleTier: RoleTier, permissionKey: string) => {
    const tier = tiers.find((t) => t.roleTier === roleTier);
    if (!tier) return;
    const has = tier.permissions.includes(permissionKey);
    const next = has ? tier.permissions.filter((p) => p !== permissionKey) : [...tier.permissions, permissionKey];
    setSavingPermKey(`${roleTier}::${permissionKey}`);
    setPermError(null);
    try {
      const updated = await api.roleTiers.updatePermissions(roleTier, next);
      setTiers((cur) => cur.map((t) => (t.roleTier === roleTier ? updated : t)));
    } catch (err: any) {
      setPermError(err.message);
    } finally {
      setSavingPermKey(null);
    }
  };

  const addNewPermission = async (roleTier: RoleTier) => {
    const value = newPermInput[roleTier].trim();
    if (!value) return;
    const tier = tiers.find((t) => t.roleTier === roleTier);
    if (!tier || tier.permissions.includes(value)) return;
    setSavingPermKey(`${roleTier}::__new`);
    setPermError(null);
    try {
      const updated = await api.roleTiers.updatePermissions(roleTier, [...tier.permissions, value]);
      setTiers((cur) => cur.map((t) => (t.roleTier === roleTier ? updated : t)));
      setNewPermInput((cur) => ({ ...cur, [roleTier]: "" }));
    } catch (err: any) {
      setPermError(err.message);
    } finally {
      setSavingPermKey(null);
    }
  };

  if (loading) return <div className="p-8 text-sm text-muted">กำลังโหลด...</div>;

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <div className="flex items-center gap-2 mb-1">
        <ShieldCheck size={20} className="text-teal" />
        <h1 className="font-bold text-2xl text-ink">Role และ Permission</h1>
      </div>
      <p className="text-[13px] text-muted mb-4">
        4 บทบาท: พนักงาน / หัวหน้างาน / ผู้บริหาร / แอดมิน — ลำดับการตรวจสิทธิ์: ปรับพิเศษรายบุคคลก่อนเสมอ ถ้าไม่มีค่อยใช้สิทธิ์เริ่มต้นตามบทบาท
      </p>

      {/* Workflow 7 ("Role และ Permission") — สองแท็บ: ปรับสิทธิ์รายบุคคล
          (override, มีอยู่แล้ว) กับ "กำหนด Permission Default" ต่อ Role (ใหม่) */}
      <div className="flex gap-2 mb-5 border-b border-gray-200">
        <button
          onClick={() => setTab("individual")}
          className={`flex items-center gap-1.5 px-3 py-2 text-[12.5px] font-semibold border-b-2 -mb-px ${
            tab === "individual" ? "border-teal text-teal" : "border-transparent text-muted"
          }`}
        >
          <Users size={14} /> ปรับสิทธิ์รายบุคคล
        </button>
        <button
          onClick={() => setTab("role-default")}
          className={`flex items-center gap-1.5 px-3 py-2 text-[12.5px] font-semibold border-b-2 -mb-px ${
            tab === "role-default" ? "border-teal text-teal" : "border-transparent text-muted"
          }`}
        >
          <Sliders size={14} /> สิทธิ์เริ่มต้นตาม Role
        </button>
      </div>

      {tab === "individual" && (
        <>
      <p className="text-[13px] text-muted mb-5">
        ปรับสิทธิ์เฉพาะรายคน นอกเหนือจากสิทธิ์ปกติตามบทบาท —
        ถ้าไม่ปรับอะไรเลย ผู้ใช้จะได้สิทธิ์ตามบทบาทของตัวเองตามปกติทุกประการ
      </p>

      <div className="mb-6">
        <Combobox
          items={comboboxItems}
          value={selectedId}
          onChange={setSelectedId}
          placeholder="ค้นหาผู้ใช้ เช่น ชื่อ, ตำแหน่ง, บทบาท..."
          clearLabel="— เลือกผู้ใช้เพื่อปรับสิทธิ์ —"
        />
      </div>

      {error && <div className="text-[12px] text-red bg-redbg rounded-lg px-3 py-2 mb-4">{error}</div>}

      {selectedUser && effective && (
        <div className="rounded-2xl border border-gray-200 bg-white overflow-hidden">
          <div className="px-5 py-3 border-b border-gray-200 flex items-center justify-between">
            <div>
              <div className="text-[13.5px] font-bold text-ink">{selectedUser.userDisplayName}</div>
              <div className="text-[11.5px] text-muted">บทบาทจริง: {TIER_LABEL[selectedUser.roleTier]}</div>
            </div>
            <Pill tone="neutral">{effective.overrides.length} รายการปรับพิเศษ</Pill>
          </div>
          <table className="w-full text-[12.5px]">
            <thead>
              <tr className="text-left text-muted border-b border-gray-100">
                <th className="px-5 py-2">สิทธิ์</th>
                <th className="py-2">เจ้าของสิทธิ์ปกติ</th>
                <th className="py-2">สถานะของ {selectedUser.userDisplayName}</th>
                <th className="py-2 pr-5">การดำเนินการ</th>
              </tr>
            </thead>
            <tbody>
              {allPermissions.map(({ key, ownerTier }) => {
                const override = overrideFor(key);
                const isDefault = ownerTier === selectedUser.roleTier;
                const hasIt = effective.effectivePermissions.includes(key);
                const busy = busyKey === key;
                return (
                  <tr key={key} className="border-b border-[#F0F0EC] last:border-0">
                    <td className="px-5 py-2.5 text-ink">{key}</td>
                    <td className="py-2.5 text-muted">{TIER_LABEL[ownerTier]}</td>
                    <td className="py-2.5">
                      {override ? (
                        <Pill tone={override.granted ? "teal" : "red"}>
                          {override.granted ? "ได้รับเพิ่มเป็นพิเศษ" : "ถูกถอดสิทธิ์"}
                        </Pill>
                      ) : (
                        <Pill tone={hasIt ? "teal" : "neutral"}>{hasIt ? "มีสิทธิ์ (ปกติ)" : "ไม่มีสิทธิ์ (ปกติ)"}</Pill>
                      )}
                    </td>
                    <td className="py-2.5 pr-5">
                      <div className="flex items-center gap-2">
                        {!hasIt && (
                          <button
                            disabled={busy}
                            onClick={() => grant(key)}
                            className="text-[11.5px] font-semibold text-teal disabled:opacity-50"
                          >
                            + ให้สิทธิ์
                          </button>
                        )}
                        {hasIt && (
                          <button
                            disabled={busy}
                            onClick={() => revoke(key)}
                            className="text-[11.5px] font-semibold text-red disabled:opacity-50"
                          >
                            ถอดสิทธิ์
                          </button>
                        )}
                        {override && (
                          <button
                            disabled={busy}
                            onClick={() => resetToDefault(key)}
                            title="กลับไปใช้ค่าเริ่มต้นตามบทบาท"
                            className="flex items-center gap-1 text-[11.5px] text-muted disabled:opacity-50"
                          >
                            <RotateCcw size={11} /> ค่าเริ่มต้น
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {!selectedUser && (
        <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center text-[12.5px] text-muted">
          เลือกผู้ใช้ด้านบนเพื่อดูและปรับสิทธิ์
        </div>
      )}
        </>
      )}

      {tab === "role-default" && (
        <>
          <p className="text-[13px] text-muted mb-5">
            แก้ไขสิทธิ์เริ่มต้นของแต่ละ Role โดยตรง (Workflow 7 "กำหนด Permission Default") — มีผลกับผู้ใช้ทุกคนใน Role
            นั้นทันที ยกเว้นคนที่มีการปรับพิเศษรายบุคคลไว้แล้ว (แท็บ "ปรับสิทธิ์รายบุคคล" ซึ่งมีผลเหนือกว่าเสมอ)
          </p>
          {permError && <div className="text-[12px] text-red bg-redbg rounded-lg px-3 py-2 mb-4">{permError}</div>}
          <div className="grid grid-cols-4 gap-3">
            {tiers.map((tier) => (
              <div key={tier.roleTier} className="rounded-2xl border border-gray-200 bg-white p-4">
                <div className="text-[13px] font-bold text-ink mb-3">{TIER_LABEL[tier.roleTier]}</div>
                <div className="flex flex-col gap-1.5 mb-3">
                  {allPermissions
                    .map((p) => p.key)
                    .filter((key, i, arr) => arr.indexOf(key) === i)
                    .map((key) => {
                      const checked = tier.permissions.includes(key);
                      const busy = savingPermKey === `${tier.roleTier}::${key}`;
                      return (
                        <label key={key} className="flex items-start gap-1.5 text-[11.5px] text-ink cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={busy}
                            onChange={() => togglePermissionForTier(tier.roleTier, key)}
                            className="mt-0.5"
                          />
                          <span className={busy ? "opacity-50" : ""}>{key}</span>
                        </label>
                      );
                    })}
                </div>
                <div className="flex items-center gap-1.5 pt-2 border-t border-gray-100">
                  <input
                    value={newPermInput[tier.roleTier]}
                    onChange={(e) => setNewPermInput((cur) => ({ ...cur, [tier.roleTier]: e.target.value }))}
                    onKeyDown={(e) => e.key === "Enter" && addNewPermission(tier.roleTier)}
                    placeholder="สิทธิ์ใหม่..."
                    className="flex-1 min-w-0 rounded border border-gray-200 px-2 py-1 text-[11px]"
                  />
                  <button
                    onClick={() => addNewPermission(tier.roleTier)}
                    disabled={savingPermKey === `${tier.roleTier}::__new` || !newPermInput[tier.roleTier].trim()}
                    className="text-[11px] font-semibold text-teal disabled:opacity-50 whitespace-nowrap"
                  >
                    + เพิ่ม
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
