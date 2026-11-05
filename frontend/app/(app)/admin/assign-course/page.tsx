"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { UserCog, Users } from "lucide-react";
import { api, AssignmentTargetType, AssignmentType, Course, DEPARTMENTS, Enrollment, RoleTier, RoleTierDefinition } from "@/lib/api";
import { Pill } from "@/components/ui/Pill";
import { courseLabel } from "@/lib/course-name";
import { ThaiDateInput } from "@/components/ui/ThaiDateInput";

// Course assignment — moved from manager to admin-only at the user's
// explicit request ("การมอบหมายรายวิชาให้เป็น admin"). Ported from the
// removed form in manager/page.tsx (same fields, same
// api.manager.assignCourse call — the endpoint itself isn't
// manager-specific, just the frontend surface that called it). See
// backend/src/courses/courses.module.ts's POST /courses/:id/assign,
// now @Roles("admin") only.
const ASSIGN_TARGET_TYPES: { value: AssignmentTargetType; label: string }[] = [
  { value: "department", label: "แผนก" },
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

  // "รายชื่อพนักงานที่ได้รับมอบหมายไปแล้ว" — was silently missing from this
  // page: api.enrollments.assignedByMe existed (already used by the Manager
  // Console "team roster" — GET /enrollments?assignedBy, see
  // EnrollmentsController) but this page never called it, so a successful
  // assignment only ever showed the affectedUsers *count*, never the actual
  // employee list. The bulk-assign path (CoursesService.assignCourse) also
  // never stamps userDisplayName on the Enrollment rows it creates, so names
  // are resolved here from the same `users` list already loaded for the
  // target-type=user dropdown, keyed by userId.
  const [assignedEnrollments, setAssignedEnrollments] = useState<Enrollment[]>([]);
  const [loadingAssigned, setLoadingAssigned] = useState(false);
  const [cancelingAssignmentId, setCancelingAssignmentId] = useState<string | null>(null);
  const [editingEnrollmentId, setEditingEnrollmentId] = useState<string | null>(null);
  const [editDueDate, setEditDueDate] = useState("");
  const [savingDueDate, setSavingDueDate] = useState(false);

  const loadAssigned = async (adminId: string) => {
    setLoadingAssigned(true);
    try {
      const data = await api.enrollments.assignedByMe(adminId);
      setAssignedEnrollments(data);
    } finally {
      setLoadingAssigned(false);
    }
  };

  // One assignmentId is one "batch" (e.g. a whole department assigned at
  // once), not one row — canceling it revokes every still-pending Enrollment
  // in that batch (CoursesService.deleteAssignment →
  // EnrollmentsService.adminWithdrawByAssignmentId), not just the row
  // clicked. Confirm dialog says so explicitly so a department/role/position
  // assignment can't be cancelled for everyone by someone thinking they're
  // only removing one person.
  const handleCancelAssignment = async (assignmentId: string) => {
    const batchSize = assignedEnrollments.filter((e) => e.assignmentId === assignmentId).length;
    const confirmed = window.confirm(
      batchSize > 1
        ? `การมอบหมายนี้มีพนักงาน ${batchSize} คนในชุดเดียวกัน ยกเลิกจะกระทบทุกคนที่ยังไม่เรียนจบ/ยังไม่ถูกยกเลิก ยืนยันยกเลิกหรือไม่?`
        : "ยืนยันยกเลิกการมอบหมายรายวิชานี้หรือไม่?"
    );
    if (!confirmed) return;
    setCancelingAssignmentId(assignmentId);
    try {
      const { revokedEnrollments } = await api.manager.deleteAssignment(assignmentId);
      setResult(`ยกเลิกการมอบหมายสำเร็จ — ถอนพนักงานออก ${revokedEnrollments} คน`);
      if (session?.userId) await loadAssigned(session.userId);
    } catch (err: any) {
      setResult(`ยกเลิกไม่สำเร็จ: ${err.message}`);
    } finally {
      setCancelingAssignmentId(null);
    }
  };

  const handleSaveDueDate = async (enrollmentId: string) => {
    if (!editDueDate) {
      setResult("กรุณาเลือกวันครบกำหนด");
      return;
    }
    setSavingDueDate(true);
    try {
      await api.enrollments.updateDueDate(enrollmentId, editDueDate);
      setAssignedEnrollments((current) =>
        current.map((enrollment) =>
          enrollment.enrollmentId === enrollmentId
            ? { ...enrollment, dueDate: editDueDate }
            : enrollment
        )
      );
      setEditingEnrollmentId(null);
      setEditDueDate("");
      setResult("แก้ไขวันครบกำหนดเรียบร้อยแล้ว");
    } catch (err: any) {
      setResult(`แก้ไขวันครบกำหนดไม่สำเร็จ: ${err.message}`);
    } finally {
      setSavingDueDate(false);
    }
  };

  useEffect(() => {
    api.courses.list().then(setCourses);
    api.permissions.listUsers().then(setUsers);
    api.roleTiers.list().then((tiers) =>
      setPositions(Array.from(new Set(tiers.flatMap((t: RoleTierDefinition) => t.positions))).sort())
    );
  }, []);

  useEffect(() => {
    if (session?.userId) loadAssigned(session.userId);
  }, [session?.userId]);

  const userNameById = new Map(users.map((u) => [u.userId, u.userDisplayName]));
  const courseTitleById = new Map(courses.map((c) => [c.courseId, `${courseLabel(c)}`]));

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
      const skipLines = (data.skipped ?? []).map(
        (s) => `- ${userNameById.get(s.userId) ?? s.userId}: ${s.reason}`
      );
      setResult(
        data.affectedUsers > 0
          ? `มอบหมายสำเร็จ — กระทบพนักงาน ${data.affectedUsers} คน` +
              (skipLines.length > 0 ? `\nข้ามไป ${skipLines.length} คน:\n${skipLines.join("\n")}` : "")
          : skipLines.length > 0
          ? `ไม่มีพนักงานที่ได้รับผลกระทบ — ข้ามทุกคนด้วยเหตุผลนี้:\n${skipLines.join("\n")}`
          : "ไม่มีพนักงานที่ได้รับผลกระทบ (กลุ่มเป้าหมายนี้ยังไม่มีคน)"
      );
      setReason("");
      if (session?.userId) loadAssigned(session.userId);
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
        มอบหมายรายวิชาให้พนักงานทั้งองค์กร — เลือกกลุ่มเป้าหมายเป็นแผนก/ตำแหน่ง/Role/รายบุคคลก็ได้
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
                {courseLabel(c)}
              </option>
            ))}
          </select>
          <ThaiDateInput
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
          className="self-start rounded-lg bg-primary text-primary-fg text-sm font-semibold px-4 py-2 disabled:opacity-50"
        >
          มอบหมายรายวิชา
        </button>
        {result && <p className="text-xs text-muted whitespace-pre-line">{result}</p>}
      </form>

      <div className="mt-6 p-5 rounded-2xl border border-gray-200 bg-white">
        <div className="flex items-center gap-2 mb-3">
          <Users size={18} className="text-teal" />
          <span className="text-[14px] font-bold text-ink">พนักงานที่ได้รับมอบหมายแล้ว</span>
        </div>
        {loadingAssigned && <p className="text-xs text-muted">กำลังโหลด...</p>}
        {!loadingAssigned && assignedEnrollments.length === 0 && (
          <p className="text-xs text-muted">ยังไม่มีการมอบหมายรายวิชา</p>
        )}
        {!loadingAssigned && assignedEnrollments.length > 0 && (
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-left text-muted border-b border-gray-100">
                <th className="py-2 pr-2 font-medium">พนักงาน</th>
                <th className="py-2 pr-2 font-medium">รายวิชา</th>
                <th className="py-2 pr-2 font-medium">ประเภท</th>
                <th className="py-2 pr-2 font-medium">กำหนดส่ง</th>
                <th className="py-2 pr-2 font-medium">มอบหมายเมื่อ</th>
                <th className="py-2 pr-2 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {assignedEnrollments.map((en) => {
                const cancelable = en.status === "in-progress" || en.status === "overdue";
                return (
                  <tr key={en.enrollmentId} className="border-b border-gray-50">
                    <td className="py-2 pr-2 text-ink">
                      {en.userDisplayName ?? userNameById.get(en.userId) ?? en.userId}
                    </td>
                    <td className="py-2 pr-2 text-ink">{courseTitleById.get(en.courseId) ?? en.courseId}</td>
                    <td className="py-2 pr-2">
                      <Pill tone={en.assignmentType === "recommended" ? "teal" : "amber"}>
                        {en.assignmentType === "recommended" ? "แนะนำ" : "บังคับ"}
                      </Pill>
                    </td>
                    <td className="py-2 pr-2 text-muted">
                      {editingEnrollmentId === en.enrollmentId ? (
                        <div className="flex min-w-[210px] items-center gap-1.5">
                          <ThaiDateInput
                            aria-label={`วันครบกำหนดใหม่ของ ${en.userDisplayName ?? userNameById.get(en.userId) ?? en.userId}`}
                            value={editDueDate}
                            onChange={(event) => setEditDueDate(event.target.value)}
                            className="min-w-[120px] rounded border border-gray-200 px-2 py-1 text-xs"
                            required
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveDueDate(en.enrollmentId)}
                            disabled={savingDueDate || !editDueDate}
                            className="text-[12px] font-semibold text-teal disabled:opacity-50"
                          >
                            บันทึก
                          </button>
                          <button
                            type="button"
                            onClick={() => { setEditingEnrollmentId(null); setEditDueDate(""); }}
                            disabled={savingDueDate}
                            className="text-[12px] text-muted disabled:opacity-50"
                          >
                            ยกเลิก
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span>{en.dueDate ? new Date(`${en.dueDate.slice(0, 10)}T12:00:00+07:00`).toLocaleDateString("th-TH", { timeZone: "Asia/Bangkok" }) : "-"}</span>
                          {(en.status === "in-progress" || en.status === "overdue") && (
                            <button
                              type="button"
                              onClick={() => { setEditingEnrollmentId(en.enrollmentId); setEditDueDate(en.dueDate?.slice(0, 10) ?? ""); }}
                              className="text-[12px] font-semibold text-teal"
                            >
                              แก้ไข
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-2 pr-2 text-muted">{en.createdAt ? new Date(en.createdAt).toLocaleDateString("th-TH") : "-"}</td>
                    <td className="py-2 pr-2 text-right">
                      {cancelable && en.assignmentId && (
                        <button
                          type="button"
                          onClick={() => handleCancelAssignment(en.assignmentId!)}
                          disabled={cancelingAssignmentId === en.assignmentId}
                          className="text-[12px] font-semibold text-red disabled:opacity-50"
                        >
                          {cancelingAssignmentId === en.assignmentId ? "กำลังยกเลิก..." : "ยกเลิก"}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
