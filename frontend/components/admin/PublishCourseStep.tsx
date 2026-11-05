"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Edit3, Eye, History, RotateCcw, Send, ShieldAlert, UploadCloud, XCircle } from "lucide-react";
import {
  api,
  Course,
  CourseRevision,
  CourseVisibility,
  DEPARTMENTS,
  Department,
  MandatoryLearningRule,
  PublicationHistoryEntry,
  PublishReadiness,
  REVIEW_STATUS_META,
} from "@/lib/api";
import { Pill } from "@/components/ui/Pill";
import { courseLabel } from "@/lib/course-name";
import { ThaiDateInput } from "@/components/ui/ThaiDateInput";

function toggleInArray<T>(arr: T[], value: T): T[] {
  return arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value];
}

function formatDateTime(iso?: string): string {
  if (!iso) return "-";
  return new Date(iso).toLocaleString("th-TH", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function PublishCourseStep({
  existingCourses,
  preselectedCourseId,
}: {
  existingCourses: Course[];
  preselectedCourseId?: string;
}) {
  const [courseId, setCourseId] = useState(preselectedCourseId ?? "");
  useEffect(() => {
    if (preselectedCourseId) setCourseId(preselectedCourseId);
  }, [preselectedCourseId]);

  const [course, setCourse] = useState<Course | null>(null);
  const [loading, setLoading] = useState(false);
  const [readiness, setReadiness] = useState<PublishReadiness | null>(null);
  const [history, setHistory] = useState<PublicationHistoryEntry[]>([]);
  const [linkedRules, setLinkedRules] = useState<MandatoryLearningRule[]>([]);

  const [visibility, setVisibility] = useState<CourseVisibility>("public");
  const [visibleDepartments, setVisibleDepartments] = useState<string[]>([]);
  const [savingVisibility, setSavingVisibility] = useState(false);
  const [visibilitySaved, setVisibilitySaved] = useState(false);

  const [publishing, setPublishing] = useState(false);
  const [publishResult, setPublishResult] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);

  const [sendingBack, setSendingBack] = useState(false);
  const [sendBackResult, setSendBackResult] = useState<string | null>(null);

  // Workflow 32 ("การแก้ไขหลักสูตรที่ Publish แล้ว") — change-management
  // wrapper รอบการแก้ไขวิชาที่เผยแพร่แล้ว (reuse ContentReview + Publish ที่
  // มีอยู่แล้ว ดู CourseRevisionService)
  const [revisions, setRevisions] = useState<CourseRevision[]>([]);
  const [reviewStatusByReviewId, setReviewStatusByReviewId] = useState<Record<string, string>>({});
  const [creatingRevision, setCreatingRevision] = useState(false);
  const [revisionError, setRevisionError] = useState<string | null>(null);
  const [revChangeSummary, setRevChangeSummary] = useState("");
  const [revReviewerId, setRevReviewerId] = useState("");
  const [savingChangeSummary, setSavingChangeSummary] = useState(false);
  const [submittingRevReview, setSubmittingRevReview] = useState(false);
  const [revEffectiveDate, setRevEffectiveDate] = useState(new Date().toISOString().slice(0, 10));
  const [publishingRevision, setPublishingRevision] = useState(false);
  const [revisionNotice, setRevisionNotice] = useState<string | null>(null);

  const load = () => {
    if (!courseId) {
      setCourse(null);
      return;
    }
    setLoading(true);
    Promise.all([
      api.courses.get(courseId),
      api.admin.checkPublishReadiness(courseId).catch(() => null),
      api.admin.getPublicationHistory(courseId).catch(() => []),
      api.admin.listMandatoryRules().catch(() => []),
      api.courseRevisions.listForCourse(courseId).catch(() => []),
      api.contentReviews.listForCourse(courseId).catch(() => []),
    ])
      .then(([c, ready, hist, rules, revs, reviews]) => {
        setCourse(c);
        setVisibility(c.visibility ?? "public");
        setVisibleDepartments(c.visibleDepartments ?? []);
        setReadiness(ready);
        setHistory(hist);
        setLinkedRules(rules.filter((r) => r.courseIds.includes(courseId)));
        setRevisions(revs);
        setReviewStatusByReviewId(Object.fromEntries(reviews.map((r) => [r.reviewId, r.status])));
        const active = revs.find((r) => !r.publishedAt);
        setRevChangeSummary(active?.changeSummary ?? "");
      })
      .finally(() => setLoading(false));
  };
  useEffect(load, [courseId]);

  const saveVisibility = async () => {
    if (!courseId) return;
    setSavingVisibility(true);
    setVisibilitySaved(false);
    try {
      await api.admin.setCourseVisibility(courseId, visibility, visibility === "department" ? visibleDepartments : undefined);
      setVisibilitySaved(true);
    } finally {
      setSavingVisibility(false);
    }
  };

  // Workflow 31 ขั้นตอน "Admin กด Publish" -> "สร้าง Course Version" ->
  // "บันทึก Publication History" — เกตจริงฝั่ง backend (checkPublishReadiness)
  // ปุ่มนี้แค่สะท้อนผล ไม่ใช่ตัวเช็คเอง (ต่างจากเดิมที่แบนเนอร์เป็นแค่ของตกแต่ง
  // และปุ่ม publish จริงอยู่ที่ท้าย wizard โดยไม่สนใจเช็คลิสต์เลย)
  const handlePublish = async () => {
    if (!courseId) return;
    setPublishing(true);
    setPublishResult(null);
    setPublishError(null);
    try {
      const res = await api.admin.publishCourse(courseId);
      setPublishResult(`เผยแพร่สำเร็จ — เวอร์ชัน ${res.version}`);
      load();
    } catch (err: any) {
      setPublishError(err.message);
    } finally {
      setPublishing(false);
    }
  };

  const sendBackForRevision = async () => {
    if (!courseId) return;
    setSendingBack(true);
    setSendBackResult(null);
    try {
      await api.admin.setCourseStatus(courseId, "needs_revision");
      setSendBackResult('ส่งรายวิชานี้กลับไปสถานะ "ต้องแก้ไข" แล้ว');
      load();
    } finally {
      setSendingBack(false);
    }
  };

  // Workflow 32 ขั้นตอน 1-2: "เลือก Course ที่ Publish" -> "สร้าง Draft
  // Version ใหม่" — ตัว "แก้ไข Course/Module/Lesson" (ขั้นตอน 3) เกิดผ่านหน้า
  // จัดการเนื้อหาเดิม (อัปโหลดเนื้อหา/ตั้งแบบทดสอบ/ฯลฯ ใน wizard นี้เอง หรือ
  // /admin/courses) ไม่ใช่ที่นี่ — revision แค่ห่อ audit trail รอบการแก้ไข
  const startRevision = async () => {
    if (!courseId) return;
    setCreatingRevision(true);
    setRevisionError(null);
    try {
      await api.courseRevisions.create(courseId);
      load();
    } catch (err: any) {
      setRevisionError(err.message);
    } finally {
      setCreatingRevision(false);
    }
  };

  // Workflow 32 ขั้นตอน 4-5: "เขียน Change Summary" -> "ส่ง Review" (reuse
  // ContentReviewService — ดู CourseRevisionService.submitForReview)
  const submitRevisionForReview = async (revisionId: string) => {
    if (!revChangeSummary.trim()) {
      setRevisionError("กรุณาเขียน Change Summary ก่อนส่ง Review");
      return;
    }
    setSubmittingRevReview(true);
    setRevisionError(null);
    try {
      await api.courseRevisions.updateChangeSummary(revisionId, revChangeSummary);
      await api.courseRevisions.submitForReview(revisionId, { reviewerId: revReviewerId.trim() || undefined });
      setRevisionNotice("ส่ง Review แล้ว — ไปที่แท็บ \"ตรวจสอบเนื้อหา\" เพื่อดูผลตรวจ");
      load();
    } catch (err: any) {
      setRevisionError(err.message);
    } finally {
      setSubmittingRevReview(false);
    }
  };

  // Workflow 32 ขั้นตอน 7-10: "กำหนด Effective Date" -> "Publish Version
  // ใหม่" -> "เก็บ Version เดิมใน History" -> "แจ้งผู้เรียนที่ได้รับผลกระทบ"
  // ในคำขอเดียว (reuse CoursesService.publish — ดู CourseRevisionService.publishRevision)
  const publishRevision = async (revisionId: string) => {
    setPublishingRevision(true);
    setRevisionError(null);
    setRevisionNotice(null);
    try {
      const res = await api.courseRevisions.publish(revisionId, revEffectiveDate);
      setRevisionNotice(`เผยแพร่ Revision สำเร็จ — แจ้งผู้เรียนที่ได้รับผลกระทบแล้ว ${res.notifiedLearnerCount ?? 0} คน`);
      load();
    } catch (err: any) {
      setRevisionError(err.message);
    } finally {
      setPublishingRevision(false);
    }
  };

  if (!courseId) {
    return (
      <div>
        <label className="text-[10.5px] text-muted block mb-1">รายวิชาที่จะเผยแพร่</label>
        <select
          value={courseId}
          onChange={(e) => setCourseId(e.target.value)}
          className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
          style={{ width: 320 }}
        >
          <option value="">— เลือกรายวิชา —</option>
          {existingCourses.map((c) => (
            <option key={c.courseId} value={c.courseId}>
              {courseLabel(c)}
            </option>
          ))}
        </select>
      </div>
    );
  }

  if (loading || !course) return <div className="text-[12px] text-muted">กำลังโหลด...</div>;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <label className="text-[10.5px] text-muted block mb-1">รายวิชาที่จะเผยแพร่</label>
        <select
          value={courseId}
          onChange={(e) => setCourseId(e.target.value)}
          className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
          style={{ width: 320 }}
        >
          {existingCourses.map((c) => (
            <option key={c.courseId} value={c.courseId}>
              {courseLabel(c)}
            </option>
          ))}
        </select>
      </div>

      {/* Course summary card */}
      <div className="rounded-xl border border-gray-200 p-4 flex flex-wrap gap-x-8 gap-y-2">
        <div>
          <div className="text-[10px] text-muted">รหัสวิชา</div>
          <div className="text-[13px] font-bold text-ink">{course.code}</div>
        </div>
        <div>
          <div className="text-[10px] text-muted">ชื่อรายวิชา</div>
          <div className="text-[13px] font-bold text-ink">{course.titleTh || course.title}</div>
        </div>
        <div>
          <div className="text-[10px] text-muted">หมวดทักษะ</div>
          <div className="text-[13px] text-ink">{course.category ?? "-"}</div>
        </div>
        <div>
          <div className="text-[10px] text-muted">กลุ่มผู้เรียน</div>
          <div className="text-[13px] text-ink">{course.targetAudience?.join(", ") || "-"}</div>
        </div>
        <div>
          <div className="text-[10px] text-muted">เวอร์ชันปัจจุบัน</div>
          <div className="text-[13px] text-ink">{course.version}</div>
        </div>
        <div>
          <div className="text-[10px] text-muted">คะแนนผ่าน</div>
          <div className="text-[13px] text-ink">{course.passScore}%</div>
        </div>
        <div>
          <div className="text-[10px] text-muted">สถานะตรวจสอบ (Content Review)</div>
          <Pill tone={REVIEW_STATUS_META[course.reviewStatus].tone}>{REVIEW_STATUS_META[course.reviewStatus].label}</Pill>
        </div>
      </div>

      {/* Real, backend-computed readiness checklist (Workflow 31 "ตรวจความครบถ้วน") */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <div className="text-[12.5px] font-bold text-ink">ความพร้อมก่อนเผยแพร่</div>
          {readiness && (
            <div className="text-[11.5px] text-muted">
              {readiness.checks.filter((c) => c.ok).length} / {readiness.checks.length} พร้อม
            </div>
          )}
        </div>
        <div className="rounded-xl border border-gray-200 p-3 flex flex-col gap-1.5">
          {readiness?.checks.map((c) => (
            <div key={c.key} className="flex items-center gap-2 text-[12px]" style={{ color: c.ok ? "rgb(var(--c-ok))" : "rgb(var(--c-red))" }}>
              {c.ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
              {c.label}
            </div>
          ))}
        </div>
      </div>

      {readiness?.ready ? (
        <div className="flex items-center justify-between gap-3 rounded-xl p-4 bg-tealbg">
          <div className="flex items-center gap-3">
            <CheckCircle2 size={20} className="text-teal" />
            <span className="text-[13px] text-teal">
              พร้อมเผยแพร่รายวิชานี้เข้าสู่ Course Catalog{history.length > 0 && ` (เวอร์ชันถัดไปจะเป็น ${course.version}+)`}
            </span>
          </div>
          <button
            onClick={handlePublish}
            disabled={publishing}
            className="rounded-lg px-4 py-2 bg-teal text-white text-[12.5px] font-semibold disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap"
          >
            <UploadCloud size={14} /> {publishing ? "กำลังเผยแพร่..." : history.length > 0 ? "เผยแพร่ซ้ำ" : "เผยแพร่ (Publish)"}
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-3 rounded-xl p-4 bg-amberbg">
          <ShieldAlert size={20} className="text-muted" />
          <span className="text-[13px]" style={{ color: "rgb(var(--c-amberfg))" }}>
            ยังไม่พร้อมเผยแพร่ — เหลืออีก {readiness ? readiness.checks.filter((c) => !c.ok).length : "-"} ข้อในเช็คลิสต์ด้านบน
          </span>
        </div>
      )}
      {publishResult && <div className="text-[12px] text-teal">{publishResult}</div>}
      {publishError && <div className="text-[12px] text-red">{publishError}</div>}

      {/* Publication History — Workflow 31 "บันทึก Publication History" */}
      {history.length > 0 && (
        <div>
          <div className="text-[12.5px] font-bold text-ink mb-2 flex items-center gap-1.5">
            <History size={15} className="text-teal" /> ประวัติการเผยแพร่ ({history.length} ครั้ง)
          </div>
          <div className="flex flex-col gap-2">
            {history.map((p) => (
              <div key={p.publicationId} className="rounded-lg bg-surface px-3 py-2.5 flex items-center justify-between gap-3 flex-wrap">
                <div className="text-[12px]">
                  <span className="font-semibold text-ink">เวอร์ชัน {p.version}</span>
                  <span className="text-muted"> — เผยแพร่โดย {p.publishedByDisplayName ?? p.publishedBy ?? "-"} เมื่อ {formatDateTime(p.publishedAt)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Workflow 32 ("การแก้ไขหลักสูตรที่ Publish แล้ว") — แสดงเฉพาะวิชาที่
          เผยแพร่แล้วจริง (ตรงกับขั้นตอน 1 "เลือก Course ที่ Publish") */}
      {course.status === "published" && (
        <div className="rounded-xl border border-gray-200 p-4">
          <div className="text-[12.5px] font-bold text-ink mb-2 flex items-center gap-1.5">
            <Edit3 size={15} className="text-teal" /> แก้ไขหลักสูตรที่เผยแพร่แล้ว (Course Revision)
          </div>
          {(() => {
            const activeRevision = revisions.find((r) => !r.publishedAt);
            if (!activeRevision) {
              return (
                <>
                  <div className="text-[11.5px] text-muted mb-2">
                    แก้ไขวิชานี้ผ่าน Revision — เขียน Change Summary, ส่งตรวจ, และเผยแพร่เป็นเวอร์ชันใหม่แบบมีประวัติ
                  </div>
                  <button
                    onClick={startRevision}
                    disabled={creatingRevision}
                    className="rounded-lg px-4 py-2 bg-primary text-primary-fg text-[12.5px] font-semibold disabled:opacity-50"
                  >
                    {creatingRevision ? "กำลังสร้าง..." : "สร้าง Revision ใหม่"}
                  </button>
                </>
              );
            }
            const reviewStatus = activeRevision.contentReviewId ? reviewStatusByReviewId[activeRevision.contentReviewId] : undefined;
            const approved = reviewStatus === "passed";
            const pendingReview = activeRevision.contentReviewId && !reviewStatus;
            const needsFix = reviewStatus && reviewStatus !== "passed" && reviewStatus !== "pending";
            return (
              <div className="flex flex-col gap-3">
                <div className="text-[11.5px] text-muted">
                  กำลังแก้ไขตั้งแต่ {formatDateTime(activeRevision.createdAt)} โดย {activeRevision.createdByDisplayName ?? activeRevision.createdBy}
                  — แก้ไขเนื้อหาจริงผ่านหน้า "อัปโหลดเนื้อหา"/"ตั้งแบบทดสอบ" ของวิชานี้ได้เลย แล้วกลับมาที่นี่เพื่อส่งตรวจ
                </div>

                {!activeRevision.contentReviewId ? (
                  <>
                    <label className="text-[10.5px] text-muted block">Change Summary (สรุปสิ่งที่แก้ไข)</label>
                    <textarea
                      value={revChangeSummary}
                      onChange={(e) => setRevChangeSummary(e.target.value)}
                      placeholder="เช่น อัปเดตข้อมูล Product เวอร์ชันล่าสุด, แก้คำถามข้อ 5 ที่คลุมเครือ"
                      rows={2}
                      className="rounded-lg border border-gray-200 px-3 py-2 text-[13px] w-full"
                    />
                    <div className="flex items-end gap-2 flex-wrap">
                      <div>
                        <label className="text-[10.5px] text-muted block mb-1">Reviewer (Keycloak user id)</label>
                        <input
                          value={revReviewerId}
                          onChange={(e) => setRevReviewerId(e.target.value)}
                          placeholder="Manager / Admin"
                          className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                          style={{ width: 240 }}
                        />
                      </div>
                      <button
                        onClick={() => submitRevisionForReview(activeRevision.revisionId)}
                        disabled={submittingRevReview}
                        className="rounded-lg px-4 py-2 bg-teal text-white text-[12.5px] font-semibold disabled:opacity-50 flex items-center gap-1.5"
                      >
                        <Send size={13} /> {submittingRevReview ? "กำลังส่ง..." : "ส่ง Review"}
                      </button>
                    </div>
                  </>
                ) : pendingReview ? (
                  <div className="text-[12px] text-amber">รอผลตรวจจาก Review — ไปที่แท็บ "ตรวจสอบเนื้อหา" เพื่อดูสถานะ</div>
                ) : needsFix ? (
                  <div className="text-[12px] text-red">
                    ผลตรวจ: {REVIEW_STATUS_META[reviewStatus as keyof typeof REVIEW_STATUS_META]?.label ?? reviewStatus} — แก้ไขแล้วส่ง Review ใหม่ได้ที่แท็บ "ตรวจสอบเนื้อหา"
                  </div>
                ) : approved ? (
                  <div className="flex items-end gap-2 flex-wrap">
                    <div>
                      <label className="text-[10.5px] text-muted block mb-1">Effective Date (วันปัจจุบัน/ย้อนหลังเท่านั้น)</label>
                      <ThaiDateInput
                        value={revEffectiveDate}
                        max={new Date().toISOString().slice(0, 10)}
                        onChange={(e) => setRevEffectiveDate(e.target.value)}
                        className="rounded-lg border border-gray-200 px-3 py-2 text-[13px]"
                      />
                    </div>
                    <button
                      onClick={() => publishRevision(activeRevision.revisionId)}
                      disabled={publishingRevision}
                      className="rounded-lg px-4 py-2 bg-teal text-white text-[12.5px] font-semibold disabled:opacity-50 flex items-center gap-1.5"
                    >
                      <UploadCloud size={13} /> {publishingRevision ? "กำลังเผยแพร่..." : "Publish Version ใหม่"}
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })()}
          {revisionError && <div className="text-[11px] text-red mt-2">{revisionError}</div>}
          {revisionNotice && <div className="text-[11.5px] text-teal mt-2">{revisionNotice}</div>}

          {revisions.length > 0 && (
            <div className="mt-3 pt-3 border-t border-gray-100">
              <div className="text-[11px] text-muted mb-1.5">ประวัติ Revision ({revisions.length})</div>
              <div className="flex flex-col gap-1.5">
                {revisions.map((r) => (
                  <div key={r.revisionId} className="text-[11.5px] text-muted flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-ink">{formatDateTime(r.createdAt)}</span>
                    {r.changeSummary && <span>— {r.changeSummary}</span>}
                    {r.publishedAt ? (
                      <Pill tone="teal">เผยแพร่แล้ว {formatDateTime(r.publishedAt)}</Pill>
                    ) : (
                      <Pill tone="amber">กำลังดำเนินการ</Pill>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Mandatory rule linkage — real query against MandatoryLearningRule */}
      <div>
        <div className="text-[12.5px] font-bold text-ink mb-2">กฎบังคับเรียนที่ผูกกับรายวิชานี้</div>
        {linkedRules.length === 0 ? (
          <div className="text-[12px] text-muted">รายวิชานี้ไม่ได้ผูกกับกฎบังคับเรียนใด (เรียนได้แบบไม่บังคับ)</div>
        ) : (
          <div className="flex flex-col gap-2">
            {linkedRules.map((r) => (
              <div key={r.ruleId} className="rounded-xl border border-gray-200 p-3 text-[12px] flex flex-wrap gap-x-6 gap-y-1">
                <div>
                  <span className="text-muted">กฎที่ผูกอยู่: </span>
                  <span className="font-bold text-ink">{r.name}</span>
                </div>
                <div>
                  <span className="text-muted">กลุ่มเป้าหมาย: </span>
                  <span className="text-ink">{r.departments?.join(", ") || "ทุกแผนก"}</span>
                </div>
                <div>
                  <span className="text-muted">ต้องเรียนภายใน: </span>
                  <span className="text-ink">{r.deadlineDays} วัน</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Catalog visibility — real, filters CoursesService.list() by department */}
      <div>
        <div className="text-[12.5px] font-bold text-ink mb-2">การมองเห็นใน Course Catalog</div>
        <div className="flex flex-col gap-2">
          <label className="flex items-center gap-2 text-[13px] text-ink cursor-pointer">
            <input type="radio" checked={visibility === "public"} onChange={() => setVisibility("public")} />
            แสดงใน Course Catalog (Public ภายในองค์กร)
          </label>
          <label className="flex items-center gap-2 text-[13px] text-ink cursor-pointer">
            <input type="radio" checked={visibility === "department"} onChange={() => setVisibility("department")} />
            เฉพาะบางแผนก
          </label>
          {visibility === "department" && (
            <div className="flex gap-2 flex-wrap ml-6">
              {DEPARTMENTS.map((d) => (
                <button key={d} onClick={() => setVisibleDepartments((cur) => toggleInArray(cur, d))}>
                  <Pill tone={visibleDepartments.includes(d) ? "amber" : "neutral"}>{d}</Pill>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="flex items-center gap-3 mt-2">
          <button
            onClick={saveVisibility}
            disabled={savingVisibility || (visibility === "department" && visibleDepartments.length === 0)}
            className="rounded-lg px-4 py-2 bg-primary text-primary-fg text-[12.5px] font-semibold disabled:opacity-50"
          >
            {savingVisibility ? "กำลังบันทึก..." : "บันทึกการมองเห็น"}
          </button>
          {visibilitySaved && <span className="text-[11.5px] text-teal">บันทึกแล้ว</span>}
        </div>
      </div>

      {/* Preview */}
      <div>
        <div className="text-[12.5px] font-bold text-ink mb-2 flex items-center gap-1.5">
          <Eye size={15} className="text-teal" /> Preview ก่อนเผยแพร่
        </div>
        <div className="flex gap-2 flex-wrap">
          <a href="/catalog" target="_blank" rel="noreferrer" className="rounded-lg px-3 py-2 border border-gray-200 text-[12px] font-semibold text-ink hover:bg-gray-50">
            Preview Catalog
          </a>
          <a href={`/course/${course.courseId}`} target="_blank" rel="noreferrer" className="rounded-lg px-3 py-2 border border-gray-200 text-[12px] font-semibold text-ink hover:bg-gray-50">
            Preview Course Detail
          </a>
          <a href={`/learning/${course.courseId}`} target="_blank" rel="noreferrer" className="rounded-lg px-3 py-2 border border-gray-200 text-[12px] font-semibold text-ink hover:bg-gray-50">
            Preview บทเรียน & แบบทดสอบ
          </a>
          <a href="/certificates" target="_blank" rel="noreferrer" className="rounded-lg px-3 py-2 border border-gray-200 text-[12px] font-semibold text-ink hover:bg-gray-50">
            Preview Certificate
          </a>
        </div>
      </div>

      {/* Send back for revision */}
      <div className="rounded-xl border border-gray-200 p-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-[12.5px] text-ink">
          <ShieldAlert size={16} className="text-muted" />
          พบปัญหา ต้องการส่งรายวิชานี้กลับไปแก้ไขก่อนเผยแพร่?
        </div>
        <button
          onClick={sendBackForRevision}
          disabled={sendingBack}
          className="rounded-lg px-3 py-2 border border-red text-red text-[12px] font-semibold disabled:opacity-50 flex items-center gap-1.5"
        >
          <RotateCcw size={13} /> {sendingBack ? "กำลังส่ง..." : "ส่งกลับแก้ไข"}
        </button>
      </div>
      {sendBackResult && <div className="text-[11.5px] text-muted">{sendBackResult}</div>}
    </div>
  );
}
