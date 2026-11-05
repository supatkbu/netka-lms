"use client";

import { useEffect, useMemo, useState } from "react";
import { ClipboardList } from "lucide-react";
import { api, DevelopmentPlanItemView, DevelopmentPlanStatus } from "@/lib/api";
import { Pill } from "@/components/ui/Pill";
import { ThaiDateInput } from "@/components/ui/ThaiDateInput";

const STATUS_META: Record<DevelopmentPlanStatus, { label: string; tone: "teal" | "amber" | "neutral" }> = {
  completed: { label: "สำเร็จ", tone: "teal" },
  in_progress: { label: "กำลังดำเนินการ", tone: "amber" },
  not_started: { label: "ยังไม่เริ่ม", tone: "neutral" },
};

// Admin override for DevelopmentPlanItem (IDP) — previously only reachable
// from the manager's own IDP page (scoped to their real team) or the
// employee themselves via /path. This lets admin create/update an IDP item
// for ANY employee, reusing the same endpoints.
export function EmployeeIdpPanel() {
  const [userId, setUserId] = useState("");
  const [items, setItems] = useState<DevelopmentPlanItemView[] | null>(null);
  // "พนักงานหรือหัวหน้างานคนใดก็ได้" (per this panel's own description
  // below) — union of both real lists, deduped.
  const [employees, setEmployees] = useState<{ userId: string; userDisplayName?: string }[]>([]);
  const [managers, setManagers] = useState<{ managerId: string; managerDisplayName?: string }[]>([]);
  useEffect(() => {
    api.team.listEmployees().then(setEmployees);
    api.team.listManagers().then(setManagers);
  }, []);
  const people = useMemo(() => {
    const byId = new Map<string, string | undefined>();
    for (const e of employees) byId.set(e.userId, e.userDisplayName);
    for (const m of managers) byId.set(m.managerId, m.managerDisplayName);
    return Array.from(byId.entries()).map(([userId, userDisplayName]) => ({ userId, userDisplayName }));
  }, [employees, managers]);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [deadline, setDeadline] = useState("");
  const [creating, setCreating] = useState(false);

  const load = async () => {
    if (!userId.trim()) return;
    setLoading(true);
    setResult(null);
    try {
      setItems(await api.profile.listDevelopmentPlan(userId.trim()));
    } catch (err: any) {
      setResult(`โหลดไม่สำเร็จ: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const create = async () => {
    if (!userId.trim() || !title.trim()) return;
    setCreating(true);
    setResult(null);
    try {
      await api.profile.createDevelopmentPlanItem({ userId: userId.trim(), title: title.trim(), deadline: deadline || undefined, createdBy: "admin" });
      setTitle("");
      setDeadline("");
      await load();
      setResult("สร้างแผนพัฒนาแล้ว");
    } catch (err: any) {
      setResult(`สร้างไม่สำเร็จ: ${err.message}`);
    } finally {
      setCreating(false);
    }
  };

  const updateStatus = async (itemId: string, status: DevelopmentPlanStatus) => {
    setResult(null);
    try {
      await api.profile.updateDevelopmentPlanItem(itemId, { status });
      await load();
    } catch (err: any) {
      setResult(`แก้ไขไม่สำเร็จ: ${err.message}`);
    }
  };

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-6 mt-8">
      <div className="flex items-center gap-2 mb-4">
        <ClipboardList size={18} className="text-teal" />
        <span className="text-[14px] font-bold text-ink">จัดการแผนพัฒนา (IDP) แทนพนักงาน</span>
      </div>
      <p className="text-[12px] text-muted mb-4">สร้างหรือแก้ไขสถานะแผนพัฒนารายบุคคลแทนพนักงานหรือหัวหน้างานคนใดก็ได้</p>
      <div className="flex gap-3 items-end flex-wrap mb-4">
        <div>
          <label className="text-xs font-semibold text-ink block mb-1">User ID</label>
          <select
            value={people.some((p) => p.userId === userId) ? userId : ""}
            onChange={(e) => e.target.value && setUserId(e.target.value)}
            className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] mb-1.5"
            style={{ width: 320 }}
          >
            <option value="">— เลือกจากรายชื่อที่มี —</option>
            {people.map((p) => (
              <option key={p.userId} value={p.userId}>
                {p.userDisplayName ?? p.userId}
              </option>
            ))}
          </select>
          <input
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            placeholder="หรือพิมพ์ user id เอง"
            className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
            style={{ width: 320 }}
          />
        </div>
        <button
          onClick={load}
          disabled={loading || !userId.trim()}
          className="rounded-lg px-4 py-2 border border-gray-200 text-[13px] font-semibold disabled:opacity-50"
        >
          {loading ? "กำลังโหลด..." : "โหลดแผนพัฒนา"}
        </button>
      </div>

      {items && (
        <>
          {items.length === 0 ? (
            <div className="text-[12px] text-muted mb-4">ยังไม่มีแผนพัฒนาสำหรับผู้ใช้นี้</div>
          ) : (
            <div className="flex flex-col gap-2 mb-4">
              {items.map((item) => (
                <div key={item.itemId} className="flex items-center justify-between rounded-lg border border-gray-100 px-3 py-2">
                  <div>
                    <div className="text-[12.5px] font-semibold text-ink">{item.title}</div>
                    <div className="text-[11px] text-muted">
                      {item.deadline ? `กำหนด ${item.deadline}` : "ไม่มีกำหนด"} · ความคืบหน้า {item.progressPercent}%
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Pill tone={STATUS_META[item.status].tone}>{STATUS_META[item.status].label}</Pill>
                    <select
                      value={item.status}
                      onChange={(e) => updateStatus(item.itemId, e.target.value as DevelopmentPlanStatus)}
                      className="rounded-lg border border-gray-200 px-2 py-1 text-[11.5px]"
                    >
                      <option value="not_started">ยังไม่เริ่ม</option>
                      <option value="in_progress">กำลังดำเนินการ</option>
                      <option value="completed">สำเร็จ</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-3 items-end flex-wrap border-t border-gray-100 pt-4">
            <div>
              <label className="text-xs font-semibold text-ink block mb-1">หัวข้อแผนพัฒนาใหม่</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="เช่น ผ่านรายวิชา NDPP201"
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                style={{ width: 280 }}
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-ink block mb-1">กำหนดเสร็จ (ถ้ามี)</label>
              <ThaiDateInput
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
              />
            </div>
            <button
              onClick={create}
              disabled={creating || !title.trim()}
              className="rounded-lg px-4 py-2 bg-primary text-primary-fg text-[13px] font-semibold disabled:opacity-50"
            >
              {creating ? "กำลังสร้าง..." : "สร้างแผนพัฒนาใหม่"}
            </button>
          </div>
        </>
      )}
      {result && <p className="text-xs text-muted mt-3">{result}</p>}
    </div>
  );
}
