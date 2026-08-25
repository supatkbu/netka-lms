"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { UserCog } from "lucide-react";
import { api, AssignmentTargetType, AssignmentType, Course, DEPARTMENTS, RoleTier, RoleTierDefinition } from "@/lib/api";
import { Pill } from "@/components/ui/Pill";

// Course assignment — moved from manager to admin-only at the user's
// explicit request ("การมอบหมายรายวิชาให้เป็น admin"). Ported from the
// removed form in manager/page.tsx (same fields, same
// api.manager.assignCourse call — the endpoint itself isn't
// manager-specific, just the frontend surface that called it). See
// backend/src/courses/courses.module.ts's POST /courses/:id/assign,
// now @Roles("admin") only.
const ASSIGN_TARGET_TYPES: { value: AssignmentTargetType; label: string }[] = [
  { value: "department", label: "แผนก (Department)" },
  { value: "position", label: "ตำแหน่ง (Position)" },
  { value: "role", label: "Role" },
  { value: "user", label: "รายบุคคล (User)" },
];
const REALM_ROLES = ["employee", "manager", "executive", "admin"];

export default function AdminAssignCoursePage() {
  const { data: session } = useSession();
  const [courses, setCourses] = useState<Course[]>([]);
  const [users, setUsers] = useState<{ userId: string; userDisplayName: string; roleTier: RoleTier }[]>([]);
  const [positions, setPositions] = useState<string[]>([]);

  const [targetType, setTargetType] = useState<AssignmentTargetType>("department");
  const [targetValue, setTargetValue] = useState("");
  const [assignmentType, setAssignmentType] = useState<AssignmentType>("mandatory");
  const [courseId, setCourseId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [reason, setReason] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api.courses.list().then(setCourses);
    api.permissions.listUsers().then(setUsers);
    api.roleTiers.list().then((tiers) =>
      setPositions(Array.from(new Set(tiers.flatMap((t: RoleTierDefinition) => t.positions))).sort())
    );
  }, []);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setResult("กำลังมอบหมาย...");
    try {
      const data = await api.manager.assignCourse(
        courseId,
        targetType,
        targetValue,
        assignmentType,
        dueDate,
        reason,
        session?.userId ?? "",
        session?.user?.name ?? undefined
      );
      setResult(
        data.affectedUsers > 0
          ? `มอบหมายสำเร็จ — กระทบพนักงาน ${data.affectedUsers} คน`
          : "ไม่มีพนักงานที่ได้รับผลกระทบ (อาจลงทะเบียนไว้แล้วทุกคน หรือกลุ่มเป้าหมายนี้ยังไม่มีคน)"
      );
      setReason("");
    } catch (err: any) {
      setResult(`มอบหมายไม่สำเร็จ: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <h1 className="font-bold text-2xl text-ink mb-1">มอบหมายรายวิชา</h1>
      <p className="text-[13px] text-muted mb-6">
        มอบหมายรายวิชาให้พนักงาน ทั้งองค์กร — เลือกกลุ่มเป้าหมายเป็นแผนก/ตำแหน่ง/Role/รายบุคคลก็ได้
        เดิมหัวหน้างานเป็นผู้มอบหมายให้ทีมตัวเอง ตอนนี้เปลี่ยนมาเป็น admin มอบหมายทั้งหมดแทน
      </p>

      <form onSubmit={handleAssign} className="flex flex-col gap-3 p-5 rounded-2xl border border-gray-200 bg-white">
        <div className="flex items-center gap-2 mb-1">
          <UserCog size={18} className="text-teal" />
          <span className="text-[14px] font-bold text-ink">มอบหมายรายวิชาใหม่</span>
        </div>

        <div className="grid grid-cols-4 gap-3">
          <select
            value={targetType}
            onChange={(e) => {
              setTargetType(e.target.value as AssignmentTargetType);
              setTargetValue("");
            }}
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
          >
            {ASSIGN_TARGET_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>

          {targetType === "department" && (
            <select
              value={targetValue}
              onChange={(e) => setTargetValue(e.target.value)}
              className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
              required
            >
              <option value="">— เลือกแผนก —</option>
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          )}
          {targetType === "role" && (
            <select
              value={targetValue}
              onChange={(e) => setTargetValue(e.target.value)}
              className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
              required
            >
              <option value="">— เลือก Role —</option>
              {REALM_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          )}
          {targetType === "position" && (
            <select
              value={targetValue}
              onChange={(e) => setTargetValue(e.target.value)}
              className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
              required
            >
              <option value="">— เลือกตำแหน่ง —</option>
              {positions.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          )}
          {targetType === "user" && (
            <select
              value={targetValue}
              onChange={(e) => setTargetValue(e.target.value)}
              className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
              required
            >
              <option value="">— เลือกพนักงาน —</option>
              {users.map((u) => (
                <option key={u.userId} value={u.userId}>
                  {u.userDisplayName}
                </option>
              ))}
            </select>
          )}

          <select
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
            required
          >
            <option value="">— เลือกรายวิชา —</option>
            {courses.map((c) => (
              <option key={c.courseId} value={c.courseId}>
                {c.code} — {c.title}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
            required
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted">ประเภทการมอบหมาย:</span>
          <button type="button" onClick={() => setAssignmentType("mandatory")}>
            <Pill tone={assignmentType === "mandatory" ? "amber" : "neutral"}>บังคับ</Pill>
          </button>
          <button type="button" onClick={() => setAssignmentType("recommended")}>
            <Pill tone={assignmentType === "recommended" ? "teal" : "neutral"}>แนะนำ</Pill>
          </button>
        </div>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="เหตุผลการมอบหมาย เช่น ทุกคนในกลุ่มนี้ต้องผ่านคอร์สนี้ก่อนขึ้นโปรเจกต์ใหม่ไตรมาสหน้า"
          rows={2}
          className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
          required
        />
        <button
          type="submit"
          disabled={submitting}
          className="self-start rounded-lg bg-amber text-white text-sm font-semibold px-4 py-2 disabled:opacity-50"
        >
          มอบหมายรายวิชา
        </button>
        {result && <p className="text-xs text-muted">{result}</p>}
      </form>
    </div>
  );
}
