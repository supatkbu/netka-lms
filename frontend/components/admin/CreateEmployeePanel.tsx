"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { UserPlus, CheckCircle2 } from "lucide-react";
import { api, DEPARTMENTS, Department, OrgUnit, RoleTier, CreateEmployeeResult } from "@/lib/api";

const ROLE_TIERS: RoleTier[] = ["employee", "manager", "executive", "admin"];
const ROLE_LABEL: Record<RoleTier, string> = {
  employee: "พนักงาน",
  manager: "หัวหน้างาน",
  executive: "ผู้บริหาร",
  admin: "แอดมิน",
};

const emptyForm = {
  username: "",
  firstName: "",
  lastName: "",
  email: "",
  roleLevel: "employee" as RoleTier,
  orgUnitId: "",
  department: "Marketing" as Department,
  position: "",
};

// Single-user create — previously the only way to add a new employee was the
// CSV bulk-import (/admin/users/bulk-import), which is overkill for adding
// one person. Also fixes a real gap in that CSV path: it never wrote a
// user_department row, which silently excludes the new user from EVERY
// Executive Dashboard metric (DashboardService's inScope() gate requires
// one) — this form's backend call (POST /org-units/employees) writes both
// user_department AND user_org_units so new hires show up in reporting from
// day one. See bulk-import.module.ts's createEmployee() for the same
// validate → Keycloak → role → department → org-unit sequence.
export function CreateEmployeePanel({ onCreated }: { onCreated?: () => void }) {
  const { data: session } = useSession();
  const [orgUnits, setOrgUnits] = useState<OrgUnit[]>([]);
  useEffect(() => {
    api.orgUnits.list().then(setOrgUnits);
  }, []);

  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CreateEmployeeResult | null>(null);

  const canSubmit = form.username.trim().length > 0 && form.orgUnitId.trim().length > 0 && !saving;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSaving(true);
    setError(null);
    try {
      const created = await api.bulkImport.createEmployee({
        username: form.username.trim(),
        firstName: form.firstName.trim() || undefined,
        lastName: form.lastName.trim() || undefined,
        email: form.email.trim() || undefined,
        roleLevel: form.roleLevel,
        orgUnitId: form.orgUnitId,
        department: form.department,
        position: form.position.trim() || undefined,
        createdByDisplayName: session?.user?.name ?? undefined,
      });
      setResult(created);
      setForm(emptyForm);
      onCreated?.();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-6">
      <div className="flex items-center gap-2 mb-4">
        <UserPlus size={18} className="text-teal" />
        <span className="text-[14px] font-bold text-ink">สร้างผู้ใช้ใหม่</span>
      </div>
      <p className="text-[12px] text-muted mb-4">
        สร้างบัญชีพนักงานคนใหม่ใน Keycloak พร้อมกำหนดบทบาท แผนก และหน่วยงานในขั้นตอนเดียว — สำหรับเพิ่มทีละคน
        ถ้าต้องนำเข้าหลายคนพร้อมกันให้ใช้{" "}
        <a href="/admin/users/bulk-import" className="text-teal font-semibold">
          นำเข้าพนักงานเป็นชุด (CSV)
        </a>{" "}
        แทน
      </p>

      {result ? (
        <div className="rounded-xl border border-teal bg-tealbg p-4">
          <div className="flex items-center gap-2 mb-2">
            <CheckCircle2 size={16} className="text-teal" />
            <span className="text-[13px] font-bold text-ink">
              สร้างผู้ใช้ "{result.username}" สำเร็จ
            </span>
          </div>
          <div className="text-[12.5px] text-ink mb-1">
            บทบาท: <strong>{ROLE_LABEL[result.roleLevel]}</strong> · แผนก: <strong>{result.department}</strong> · หน่วยงาน:{" "}
            <strong>{result.orgUnitId}</strong>
          </div>
          <div className="text-[12.5px] text-ink mt-3">
            รหัสผ่านชั่วคราว (ต้องแจ้งพนักงานเพื่อเข้าสู่ระบบครั้งแรก — ระบบจะบังคับให้เปลี่ยนรหัสผ่านทันที):
          </div>
          <div className="mt-1.5 rounded-lg bg-white border border-gray-200 px-3 py-2 font-mono text-[13px] text-ink inline-block">
            {result.temporaryPassword}
          </div>
          <div className="mt-3">
            <button
              onClick={() => setResult(null)}
              className="rounded-lg px-3 py-1.5 border border-gray-200 text-[12px] font-semibold text-ink"
            >
              สร้างผู้ใช้อีกคน
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 mb-4" style={{ maxWidth: 560 }}>
            <div>
              <label className="text-xs font-semibold text-ink block mb-1">Username *</label>
              <input
                value={form.username}
                onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
                placeholder="เช่น somchai.j"
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-ink block mb-1">อีเมล</label>
              <input
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="somchai.j@netka.example"
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-ink block mb-1">ชื่อ</label>
              <input
                value={form.firstName}
                onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))}
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-ink block mb-1">นามสกุล</label>
              <input
                value={form.lastName}
                onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))}
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-ink block mb-1">บทบาท</label>
              <select
                value={form.roleLevel}
                onChange={(e) => setForm((f) => ({ ...f, roleLevel: e.target.value as RoleTier }))}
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
                onChange={(e) => setForm((f) => ({ ...f, department: e.target.value as Department }))}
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
                onChange={(e) => setForm((f) => ({ ...f, orgUnitId: e.target.value }))}
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
              >
                <option value="">— เลือกหน่วยงาน —</option>
                {orgUnits.map((u) => (
                  <option key={u.orgUnitId} value={u.orgUnitId}>
                    {u.nameTh ?? u.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-ink block mb-1">ตำแหน่ง (ถ้ามี)</label>
              <input
                value={form.position}
                onChange={(e) => setForm((f) => ({ ...f, position: e.target.value }))}
                placeholder="เช่น Senior Engineer"
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
              />
            </div>
          </div>

          <button
            onClick={handleSubmit}
            disabled={!canSubmit}
            className="rounded-lg px-4 py-2 bg-primary text-primary-fg text-[13px] font-semibold disabled:opacity-50"
          >
            {saving ? "กำลังสร้าง..." : "สร้างผู้ใช้"}
          </button>
          {error && <p className="text-xs text-red mt-3">{error}</p>}
        </>
      )}
    </div>
  );
}
